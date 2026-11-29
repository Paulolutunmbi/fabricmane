/**
 * Google Drive -> Cloudinary -> MongoDB sync.
 *
 *   npm run sync:dry     # reads Drive, reports what WOULD happen, writes and uploads nothing
 *   npm run sync         # real run (what the GitHub Action does every morning)
 *
 * Env: MONGODB_URI, CLOUDINARY_*, GOOGLE_SERVICE_ACCOUNT_JSON, DRIVE_ROOT_FOLDER_ID,
 *      NEXT_PUBLIC_SITE_URL + REVALIDATE_SECRET (to refresh the live site after publishing).
 * Optional: DRY_RUN=1 (same as --dry-run), SYNC_DATE=YYYY-MM-DD or --date YYYY-MM-DD (pretend it is that day),
 *           SYNC_TRIGGER (schedule | workflow_dispatch).
 *
 * Drive layout:  ROOT / Week 52 / Monday / [Section] / Product name_N119000-5yards / photos
 * Today (Lagos time) decides which week and day folder is read. Names, prices and price bases are parsed with the
 * same rules as the original import (scripts/lib/folderName.ts). Videos are never uploaded.
 *
 * Safety rules (same spirit as the importer):
 *  - Held week/day, missing folder, empty folder, too few images => the site keeps what it has.
 *  - New fabrics start as "draft" (or "needs_review" with no name). With requireApproval ON they wait for the owner;
 *    with it OFF they are published straight away. Nothing already on the site is renamed, repriced or removed
 *    except by the batch decommissioning described in scripts/lib/batches.ts.
 *  - A photo already in the database (matched by SHA-256, as in the importer) is never uploaded twice.
 */
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { DEFAULT_MAX_BYTES, requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { uploadBuffer } from "./lib/cloudinary-buffer";
import { FOLDER_MIME, collectImages, downloadFile, listChildren, type DriveImage } from "./lib/drive";
import { describePath } from "./lib/folderName";
import { publishBatch } from "./lib/batches";
import { Fabric } from "../src/lib/Fabric";
import { nextFabricId } from "../src/lib/Counter";
import { pricePerYard } from "../src/lib/price";
import { SyncBatch, SyncLog, loadSyncSettings } from "../src/lib/Sync";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const DRY = argv.includes("--dry-run") || process.env.DRY_RUN === "1";
const TRIGGER = process.env.SYNC_TRIGGER || "manual";
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// ---------- dates (Africa/Lagos) ----------
function today(): Date {
  const override = flag("--date") ?? process.env.SYNC_DATE;
  if (override) return new Date(`${override}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

function isoWeek(d0: Date): { year: number; week: number } {
  const d = new Date(d0);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { year: d.getUTCFullYear(), week: Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7) };
}

const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

async function refreshSite(): Promise<void> {
  const { NEXT_PUBLIC_SITE_URL: site, REVALIDATE_SECRET: secret } = process.env;
  if (!site || !secret || site.includes("localhost")) {
    console.warn("NEXT_PUBLIC_SITE_URL / REVALIDATE_SECRET not set (or localhost): the live site refreshes on its own within a few hours.");
    return;
  }
  const res = await fetch(`${site.replace(/\/$/, "")}/api/revalidate`, { method: "POST", headers: { "x-revalidate-secret": secret } });
  if (!res.ok) console.warn(`Site refresh failed: ${res.status}`);
}

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI", "DRIVE_ROOT_FOLDER_ID"]);
  mongoose.set("autoIndex", false); // never create/alter indexes from a script
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  if (!DRY) configureCloudinary();

  const counts: Record<string, number> = { found: 0, imported: 0, restocked: 0, alreadyKnown: 0, alreadyOnSite: 0, duplicatesInRun: 0, needsReview: 0, failed: 0, videosSkipped: 0, otherSkipped: 0 };
  const log = async (outcome: string, key: string, reason = "") => {
    console.log(`[sync] ${outcome}${DRY ? " (dry run)" : ""}: ${reason}`);
    if (!DRY) await SyncLog.create({ trigger: TRIGGER, outcome, key, reason, counts });
  };

  try {
    const settings = await loadSyncSettings();
    const date = today();
    const { year, week } = isoWeek(date);
    const dayName = DAYS[date.getUTCDay()];
    const weekKey = `${year}-W${week}`;
    const dayKey = `${weekKey}-${dayName.slice(0, 3)}`;
    console.log(`Lagos date ${date.toISOString().slice(0, 10)} = ${dayKey}`);

    if (settings.holdWeeks.includes(weekKey) || settings.holdDays.includes(dayKey)) return await log("held", dayKey, "Hold is on for this week/day");

    // ---- find today's folder in Drive ----
    const weekFolder = (await listChildren(env.DRIVE_ROOT_FOLDER_ID)).find(
      (f) => f.mimeType === FOLDER_MIME && Number(/^week\s*0?(\d+)\b/i.exec(f.name)?.[1]) === week,
    );
    if (!weekFolder) return await log("kept_previous", dayKey, `No "Week ${week}" folder in Drive`);
    const dayFolder = (await listChildren(weekFolder.id)).find((f) => f.mimeType === FOLDER_MIME && f.name.toLowerCase().startsWith(dayName.slice(0, 3)));
    if (!dayFolder) return await log("kept_previous", dayKey, `No ${dayName} folder in "${weekFolder.name}"`);

    const scan = await collectImages(dayFolder.id);
    counts.found = scan.images.length;
    counts.videosSkipped = scan.skippedVideos;
    counts.otherSkipped = scan.skippedOther.length;
    if (scan.skippedOther.length) console.log("Skipped (not a supported image):\n  " + scan.skippedOther.slice(0, 20).join("\n  "));

    // ---- is it worth replacing what is on the site? ----
    const lastBatch = await SyncBatch.findOne({ status: { $in: ["live", "staged"] } }).sort({ createdAt: -1 }).lean();
    if (scan.images.length === 0) return await log("kept_previous", dayKey, `${dayName} folder has no images`);
    if (scan.images.length < settings.minImages) return await log("kept_previous", dayKey, `Only ${scan.images.length} image(s), minimum is ${settings.minImages}`);
    if (lastBatch && settings.minRatio > 0 && scan.images.length < lastBatch.imageCount * settings.minRatio) {
      return await log("kept_previous", dayKey, `${scan.images.length} image(s) is under ${Math.round(settings.minRatio * 100)}% of the last batch (${lastBatch.imageCount})`);
    }
    const fingerprint = createHash("sha1")
      .update(scan.images.map((f) => `${f.pathNames.join("/")}/${f.id}:${f.md5Checksum}`).sort().join("\n"))
      .digest("hex");
    if (lastBatch?.fingerprint === fingerprint) return await log("unchanged", dayKey, "Same Drive files as the last batch");

    // a second sync on the same day gets its own batch ("-2")
    const sameDay = await SyncBatch.countDocuments({ key: new RegExp(`^${dayKey}(-\\d+)?$`) });
    const batchKey = sameDay ? `${dayKey}-${sameDay + 1}` : dayKey;

    // ---- process every photo ----
    const batchFabricIds = new Set<string>();
    const seen = new Set<string>();
    const rootPath = `${weekFolder.name}/${dayFolder.name}`;

    async function processFile(img: DriveImage): Promise<void> {
      const where = [...img.pathNames, img.name].join("/");
      try {
        // Already brought in by an earlier (maybe interrupted) run and unchanged in Drive: nothing to download.
        const known = await Fabric.findOne({ driveFileId: img.id }).sort({ createdAt: -1 }).select("fabricId driveMd5 batchKey").lean();
        if (known && known.driveMd5 === img.md5Checksum) {
          if (known.batchKey === batchKey) batchFabricIds.add(known.fabricId);
          counts.alreadyKnown++;
          return;
        }
        if (Number(img.size) > DEFAULT_MAX_BYTES) throw new Error("over the 10 MB Cloudinary limit");
        const buf = await downloadFile(img.id);
        if (buf.length === 0) throw new Error("empty file");
        const hash = sha256(buf);
        if (seen.has(hash)) {
          counts.duplicatesInRun++;
          return;
        }
        seen.add(hash);

        const info = describePath(img.pathNames);
        // A name AND a clear price (no "156 or 156k?" doubt) are needed to go live; anything else waits in review.
        const unclearPrice = info.flags.some((f) => f === "price-check" || f === "yard-count-missing");
        const named = info.name !== "" && !unclearPrice;
        if (!named) counts.needsReview++;
        const existing = await Fabric.findOne({ "images.contentHash": hash }).select("fabricId decommissionedAt").lean();

        if (existing && !existing.decommissionedAt) {
          counts.alreadyOnSite++; // already in the database (old import, manual upload...): never touched
          console.log(`  on site already: ${where} -> ${existing.fabricId}`);
          return;
        }
        if (DRY) {
          counts[existing ? "restocked" : "imported"]++;
          console.log(`  would ${existing ? "restock" : "import"}: ${where} -> ${named ? info.name : "(no name)"} | ${info.price ?? "Enquire for Price"}${info.priceUnit ? " " + info.priceUnit : ""} | ${info.category || "uncategorised"}${info.flags.length ? " [" + info.flags.join(",") + "]" : ""}`);
          return;
        }

        const up = await uploadBuffer(buf, hash);
        const image = {
          url: up.secure_url, publicId: up.public_id, width: up.width, height: up.height, format: up.format, bytes: up.bytes,
          originalFilename: img.name, originalPath: `${rootPath}/${where}`, contentHash: hash,
        };
        const fields = {
          name: info.name, price: info.price, priceUnit: info.priceUnit, priceSort: pricePerYard(info.price, info.priceUnit),
          category: info.category, suggestedCategory: info.suggestedCategory, sourceFolder: `${rootPath}/${info.folder}`,
          status: named ? ("draft" as const) : ("needs_review" as const), newArrival: false,
          batchKey, driveFileId: img.id, driveMd5: img.md5Checksum ?? "",
        };
        if (existing) {
          // Same photo came back after being decommissioned: restock the same record (same FB ID, same URL).
          await Fabric.updateOne({ _id: existing._id }, { $set: { ...fields, images: [image], decommissionedAt: null, imagesPurgedAt: null, deletedAt: null } });
          counts.restocked++;
          batchFabricIds.add(existing.fabricId);
        } else {
          const fabricId = await nextFabricId();
          await Fabric.create({ fabricId, ...fields, images: [image] });
          counts.imported++;
          batchFabricIds.add(fabricId);
        }
      } catch (err) {
        counts.failed++;
        console.error(`  FAILED ${where}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    let cursor = 0;
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (cursor < scan.images.length) await processFile(scan.images[cursor++]);
      }),
    );

    console.log("Counts:", JSON.stringify(counts));
    if (DRY) return console.log("DRY RUN: nothing was uploaded or written.");

    if (counts.failed > 0) {
      await log("partial", batchKey, `${counts.failed} file(s) failed. Fix the cause and run again: finished files are skipped.`);
      process.exitCode = 1; // make the GitHub Action fail so you get an email
      return;
    }
    if (batchFabricIds.size === 0) return await log("nothing_new", batchKey, "Every photo was already on the site");

    await SyncBatch.create({
      key: batchKey, year, week, day: dayName, fingerprint, status: "staged",
      fabricIds: [...batchFabricIds], imageCount: scan.images.length,
    });

    if (settings.requireApproval) {
      await log("staged", batchKey, `${batchFabricIds.size} fabric(s) waiting for approval`);
    } else {
      const r = await publishBatch(batchKey, settings.keepBatches);
      await refreshSite();
      await log("published", batchKey, `${r.published} fabric(s) live, ${r.purged} old batch(es) decommissioned`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("\nSync aborted:", err instanceof Error ? err.message : err);
  process.exit(1);
});
