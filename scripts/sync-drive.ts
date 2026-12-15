/**
 * Google Drive -> Cloudinary -> MongoDB sync.
 *
 *   npm run sync:dry     # reads Drive, reports what WOULD happen, writes and uploads nothing
 *   npm run sync         # real run (what the GitHub Action does every Tuesday)
 *
 * Env: MONGODB_URI, CLOUDINARY_URL, GOOGLE_SERVICE_ACCOUNT_JSON, DRIVE_ROOT_FOLDER_ID,
 *      NEXT_PUBLIC_SITE_URL + REVALIDATE_SECRET (to refresh the live site after publishing).
 * Optional: DRY_RUN=1 (same as --dry-run), SYNC_DATE=YYYY-MM-DD or --date YYYY-MM-DD (pretend it is that day),
 *           SYNC_WEEK=49 or --week 49 (read the "Week 49" folder whatever today's date is),
 *           SYNC_TRIGGER (schedule | workflow_dispatch).
 *
 * Drive layout:  ROOT / Week 49 / Monday / [Section] / Product name_N119000-5yards / photos
 * Today's date (Lagos time) decides which WEEK folder is read (ISO week numbers: Dec 1 2026 = Week 49). The whole week folder
 * is read, every day folder inside it, so stock can be spread over Monday to Sunday. Names, prices and price bases are parsed with the
 * same rules as the original import (scripts/lib/folderName.ts). Videos are never uploaded.
 *
 * Safety rules (same spirit as the importer):
 *  - Held week, missing folder, empty folder, too few images => the site keeps what it has.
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
import { detectFaces, faceCount } from "./lib/faces";
import { findFlags, holdFabric } from "../src/lib/people";
import { shrinkToLimit } from "./lib/shrink";
import { FOLDER_MIME, collectImages, downloadFile, listChildren, type DriveImage } from "./lib/drive";
import { describePath } from "./lib/folderName";
import { publishBatch, publishCounts, publishMessage } from "./lib/batches";
import { Fabric } from "../src/lib/Fabric";
import { nextFabricId } from "../src/lib/Counter";
import { pricePerYard } from "../src/lib/price";
import { SyncBatch, SyncLog, loadSyncSettings, lagosToday, isoWeek, DAY_NAMES } from "../src/lib/Sync";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const DRY = argv.includes("--dry-run") || process.env.DRY_RUN === "1";
const TRIGGER = process.env.SYNC_TRIGGER || "manual";
const WEEK_OVERRIDE = Number(flag("--week") ?? process.env.SYNC_WEEK);

const DAY_FOLDER = /^(mon(day)?|tue(s|sday)?|wed(nesday)?|thu(r|rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?)$/i;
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

  const counts: Record<string, number> = { found: 0, imported: 0, restocked: 0, alreadyKnown: 0, alreadyOnSite: 0, duplicatesInRun: 0, needsReview: 0, heldPeople: 0, failed: 0, videosSkipped: 0, otherSkipped: 0 };
  const log = async (outcome: string, key: string, reason = "") => {
    console.log(`[sync] ${outcome}${DRY ? " (dry run)" : ""}: ${reason}`);
    if (!DRY) await SyncLog.create({ trigger: TRIGGER, outcome, key, reason, counts });
  };

  try {
    const settings = await loadSyncSettings();
    const date = lagosToday(flag("--date") ?? process.env.SYNC_DATE);
    const { year, week: isoWeekNumber } = isoWeek(date);
    const dayName = DAY_NAMES[date.getUTCDay()];
    // Today's ISO week picks the folder, unless --week N / SYNC_WEEK says otherwise.
    const week = Number.isInteger(WEEK_OVERRIDE) && WEEK_OVERRIDE > 0 ? WEEK_OVERRIDE : isoWeekNumber;
    const weekKey = `${year}-W${week}`;
    console.log(`Lagos date ${date.toISOString().slice(0, 10)} (${dayName}): reading "Week ${week}" = ${weekKey}`);

    if (settings.holdWeeks.includes(weekKey)) return await log("held", weekKey, `Week ${week} is on hold`);

    // ---- find this week's folder in Drive ----
    const weekFolder = (await listChildren(env.DRIVE_ROOT_FOLDER_ID)).find(
      (f) => f.mimeType === FOLDER_MIME && Number(/^week\s*0?(\d+)\b/i.exec(f.name)?.[1]) === week,
    );
    if (!weekFolder) return await log("kept_previous", weekKey, `No "Week ${week}" folder in Drive`);

    // The week number comes from the folder TITLE ("Week 49"), so batches are named after what the owner sees in Drive.
    const folderWeek = Number(/^week\s*0?(\d+)\b/i.exec(weekFolder.name)?.[1]);
    const batchWeekKey = `${year}-W${folderWeek}`;

    // A batch of an OLDER week still waiting for approval must be dealt with first (Publish or Discard in the admin).
    const pending = await SyncBatch.findOne({ status: "staged" }).sort({ createdAt: -1 });
    if (pending && pending.weekKey !== batchWeekKey) {
      return await log("kept_previous", batchWeekKey, `Batch ${pending.key} is still waiting for approval. Publish or discard it first.`);
    }

    const scan = await collectImages(weekFolder.id);
    counts.found = scan.images.length;
    counts.videosSkipped = scan.skippedVideos;
    counts.otherSkipped = scan.skippedOther.length;
    if (scan.skippedOther.length) console.log("Skipped (not a supported image):\n  " + scan.skippedOther.slice(0, 20).join("\n  "));

    // ---- is it worth replacing what is on the site? ----
    const lastBatch = await SyncBatch.findOne({ status: { $in: ["live", "staged"] } }).sort({ createdAt: -1 }).lean();
    if (scan.images.length === 0) return await log("kept_previous", weekKey, `"${weekFolder.name}" has no images yet`);
    if (scan.images.length < settings.minImages) return await log("kept_previous", weekKey, `Only ${scan.images.length} image(s), minimum is ${settings.minImages}`);
    if (lastBatch && settings.minRatio > 0 && scan.images.length < lastBatch.imageCount * settings.minRatio) {
      return await log("kept_previous", weekKey, `${scan.images.length} image(s) is under ${Math.round(settings.minRatio * 100)}% of the last batch (${lastBatch.imageCount})`);
    }
    const fingerprint = createHash("sha1")
      .update(scan.images.map((f) => `${f.pathNames.join("/")}/${f.id}:${f.md5Checksum}`).sort().join("\n"))
      .digest("hex");
    if (lastBatch?.fingerprint === fingerprint) return await log("unchanged", weekKey, "Same Drive files as the last batch");

    // Every push in the same week belongs to that week: "2026-W49.1", then "2026-W49.2"...
    // A push that is still waiting for approval simply receives the new photos (no second batch).
    const version = pending ? pending.version : (await SyncBatch.countDocuments({ weekKey: batchWeekKey })) + 1;
    const batchKey = pending ? pending.key : `${batchWeekKey}.${version}`;

    // ---- process every photo ----
    const batchFabricIds = new Set<string>();
    const seen = new Set<string>();
    const rootPath = weekFolder.name;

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
        const buf = await downloadFile(img.id);
        if (buf.length === 0) throw new Error("empty file");
        const hash = sha256(buf);
        if (seen.has(hash)) {
          counts.duplicatesInRun++;
          return;
        }
        seen.add(hash);

        // The day folder ("Monday") only says WHEN it was posted. It is never part of a name or category.
        const rel = DAY_FOLDER.test(img.pathNames[0] ?? "") ? img.pathNames.slice(1) : img.pathNames;
        const info = describePath(rel);
        // A name AND a clear price (no "156 or 156k?" doubt) are needed to go live; anything else waits in review.
        const unclearPrice = info.flags.some((f) => f === "price-check" || f === "yard-count-missing");
        const named = info.name !== "" && !unclearPrice;
        if (!named) counts.needsReview++;
        const existing = await Fabric.findOne({ "images.contentHash": hash }).select("fabricId decommissionedAt hasPerson personCleared").lean();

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

        const up = await uploadBuffer(buf.length > DEFAULT_MAX_BYTES ? await shrinkToLimit(buf) : buf, hash);
        const image = {
          url: up.secure_url, publicId: up.public_id, width: up.width, height: up.height, format: up.format, bytes: up.bytes,
          originalFilename: img.name, originalPath: `${rootPath}/${where}`, contentHash: hash,
        };
        // People filter: Cloudinary face detection on every new import (a photo that was already in Cloudinary returns no
        // detection on upload, so it is checked with explicit). A photo flagged before, or any photo from a Drive file that
        // was flagged before (the personflags collection, by Drive file ID or photo hash, including people-detect --flag),
        // stays flagged; one the owner cleared (people-detect --restore) is not flagged again by detection.
        const faces = up.existing ? await detectFaces(up.public_id) : faceCount(up);
        const flags = await findFlags({ driveFileId: img.id, contentHash: hash });
        const hasPerson = flags.length > 0 || (!existing?.personCleared && (faces > 0 || Boolean(existing?.hasPerson)));
        if (hasPerson) counts.heldPeople++;
        const fields = {
          name: info.name, price: info.price, priceUnit: info.priceUnit, priceSort: pricePerYard(info.price, info.priceUnit),
          category: info.category, suggestedCategory: info.suggestedCategory, sourceFolder: [rootPath, ...img.pathNames].join("/"),
          status: named ? ("draft" as const) : ("needs_review" as const), newArrival: false,
          batchKey, driveFileId: img.id, driveMd5: img.md5Checksum ?? "",
          hasPerson, personFaces: faces, facesCheckedAt: new Date(),
        };
        if (existing) {
          // Same photo came back after being decommissioned: restock the same record (same FB ID, same URL).
          await Fabric.updateOne({ _id: existing._id }, { $set: { ...fields, images: [image], decommissionedAt: null, imagesPurgedAt: null, deletedAt: null } });
          counts.restocked++;
          if (hasPerson) await holdFabric(existing.fabricId, "detect"); // held: archived, out of the batch
          else batchFabricIds.add(existing.fabricId);
        } else {
          const fabricId = await nextFabricId();
          await Fabric.create({ fabricId, ...fields, images: [image] });
          counts.imported++;
          if (hasPerson) await holdFabric(fabricId, "detect"); // held: archived, out of the batch
          else batchFabricIds.add(fabricId);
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

    if (pending) {
      pending.fabricIds = [...new Set([...pending.fabricIds, ...batchFabricIds])];
      pending.imageCount = scan.images.length;
      pending.fingerprint = fingerprint;
      await pending.save();
    } else {
      await SyncBatch.create({
        key: batchKey, weekKey: batchWeekKey, version, year, week: folderWeek, day: dayName, fingerprint, status: "staged",
        fabricIds: [...batchFabricIds], imageCount: scan.images.length,
      });
    }

    if (settings.requireApproval) {
      await log("staged", batchKey, `${batchFabricIds.size} fabric(s) waiting for approval`);
    } else {
      const r = await publishBatch(batchKey, settings.keepBatches);
      await refreshSite();
      Object.assign(counts, publishCounts(r));
      await log("published", batchKey, publishMessage(r));
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("\nSync aborted:", err instanceof Error ? err.message : err);
  process.exit(1);
});
