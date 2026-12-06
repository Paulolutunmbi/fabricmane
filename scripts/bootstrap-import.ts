/**
 * One-off import of the newest 20 weeks from the 2026 history folder (Step 5). Run it AFTER scripts/reset-catalog.ts.
 *   npx tsx scripts/bootstrap-import.ts --dry-run        counts only, downloads and writes nothing
 *   npx tsx scripts/bootstrap-import.ts                  the real import
 *   npx tsx scripts/bootstrap-import.ts --include-unnamed   unnamed photos come in as needs_review (hidden, visible in the admin)
 * Options: --start 48 --weeks 20 --keep 20 --folder <folderId>. Uses DRIVE_BOOTSTRAP_FOLDER_ID.
 *
 * What it does, oldest week first: one SyncBatch per week ("2026-W40.1") with publishedAt in week order, so the weekly
 * sync's rolling window drops the OLDEST week when a new one is published; named photos are published directly (this is a
 * reviewed one-off); only the newest imported week gets newArrival; Weeks kept is set to 20.
 * Safe to run again after a failure: finished files are skipped. It refuses to start while old catalogue records
 * (without a batch) are still in the database.
 */
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { uploadBuffer } from "./lib/cloudinary-buffer";
import { downloadFile } from "./lib/drive";
import { DEFAULT_MAX_BYTES } from "./lib/config";
import { shrinkToLimit } from "./lib/shrink";
import { buildPlan, describeShort, type PlanItem } from "./lib/bootstrap";
import { Fabric } from "../src/lib/Fabric";
import { nextFabricId } from "../src/lib/Counter";
import { pricePerYard } from "../src/lib/price";
import { SyncBatch, SyncLog, SyncSettings } from "../src/lib/Sync";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const DRY = argv.includes("--dry-run");
const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");
const YEAR = 2026;

async function refreshSite(): Promise<void> {
  const { NEXT_PUBLIC_SITE_URL: site, REVALIDATE_SECRET: secret } = process.env;
  if (!site || !secret || site.includes("localhost")) {
    console.warn("NEXT_PUBLIC_SITE_URL / REVALIDATE_SECRET not set (or localhost): the live site refreshes on its own within a few hours.");
    return;
  }
  const res = await fetch(`${site.replace(/\/$/, "")}/api/revalidate`, { method: "POST", headers: { "x-revalidate-secret": secret } });
  console.log(res.ok ? "Live site refreshed." : `Site refresh failed: ${res.status}`);
}

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI", "GOOGLE_SERVICE_ACCOUNT_JSON"]);
  const rootId = (flag("--folder") ?? process.env.DRIVE_BOOTSTRAP_FOLDER_ID ?? "").trim();
  if (!rootId) throw new Error("Set DRIVE_BOOTSTRAP_FOLDER_ID in .env.local (or pass --folder <id>)");
  const keep = Number(flag("--keep") ?? 20);

  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  if (!DRY) configureCloudinary();
  try {
    const old = await Fabric.countDocuments({ type: { $ne: "customer_photo" }, batchKey: null });
    if (old > 0) throw new Error(`${old} old catalogue record(s) are still in the database. Run scripts/reset-catalog.ts first.`);

    const plan = await buildPlan({ rootId, start: Number(flag("--start") ?? 48), count: Number(flag("--weeks") ?? 20), includeUnnamed: argv.includes("--include-unnamed"), skipWeeks: flag("--skip") ? flag("--skip")!.split(",").map(Number).filter(Boolean) : undefined, lookAlikes: !argv.includes("--no-look-alikes") });
    console.log(`Weeks (newest first): ${plan.chosen.join(", ")}\nPhotos to import: ${plan.items.length}`);
    if (DRY) return console.log("DRY RUN: nothing was downloaded or written.");
    if (plan.items.length === 0) throw new Error("Nothing to import.");

    const newest = Math.max(...plan.chosen);
    const counts = { imported: 0, alreadyKnown: 0, alreadyOnSite: 0, duplicates: 0, failed: 0 };
    const seen = new Set<string>();

    for (const week of [...plan.chosen].sort((a, b) => a - b)) {
      const items = plan.items.filter((i) => i.week === week);
      const weekKey = `${YEAR}-W${week}`;
      const batchKey = `${weekKey}.1`;
      const ids = new Set<string>();
      console.log(`\nWeek ${week}: ${items.length} photo(s) -> batch ${batchKey}`);

      const processItem = async (it: PlanItem): Promise<void> => {
        const where = `Week ${it.week}/${[...it.path, it.name].join("/")}`;
        try {
          const known = await Fabric.findOne({ driveFileId: it.id }).select("fabricId driveMd5 batchKey").lean();
          if (known && known.driveMd5 === it.md5) {
            if (known.batchKey === batchKey) ids.add(known.fabricId);
            counts.alreadyKnown++;
            return;
          }
          const buf = await downloadFile(it.id);
          if (buf.length === 0) throw new Error("empty file");
          const hash = sha256(buf);
          if (seen.has(hash)) {
            counts.duplicates++;
            return;
          }
          seen.add(hash);
          const existing = await Fabric.findOne({ "images.contentHash": hash }).select("fabricId").lean();
          if (existing) {
            counts.alreadyOnSite++;
            console.log(`  already in the database: ${where} -> ${existing.fabricId}`);
            return;
          }
          const up = await uploadBuffer(buf.length > DEFAULT_MAX_BYTES ? await shrinkToLimit(buf) : buf, hash);
          const d = it.desc;
          const fabricId = await nextFabricId();
          await Fabric.create({
            fabricId,
            type: "fabric",
            name: d.name,
            price: d.price,
            priceUnit: d.priceUnit,
            priceSort: pricePerYard(d.price, d.priceUnit),
            category: d.category,
            suggestedCategory: d.suggestedCategory,
            sourceFolder: `${plan.rootName}/Week ${it.week}/${it.path.join("/")}`,
            status: it.kind === "ok" ? "published" : "needs_review",
            newArrival: false,
            batchKey,
            driveFileId: it.id,
            driveMd5: it.md5,
            images: [
              {
                url: up.secure_url, publicId: up.public_id, width: up.width, height: up.height, format: up.format, bytes: up.bytes,
                originalFilename: it.name, originalPath: `${plan.rootName}/${where}`, contentHash: hash,
              },
            ],
          });
          ids.add(fabricId);
          counts.imported++;
          if (counts.imported % 25 === 0) console.log(`  ${counts.imported} imported so far (${describeShort(d)})`);
        } catch (err) {
          counts.failed++;
          console.error(`  FAILED ${where}: ${err instanceof Error ? err.message : String(err)}`);
        }
      };

      let cursor = 0;
      await Promise.all(
        Array.from({ length: 3 }, async () => {
          while (cursor < items.length) await processItem(items[cursor++]);
        }),
      );

      if (ids.size > 0) {
        // publishedAt follows the WEEK number, so the rolling window always drops the oldest week first.
        const publishedAt = new Date(Date.UTC(YEAR, 0, 1) + week * 7 * 86400000);
        await SyncBatch.findOneAndUpdate(
          { key: batchKey },
          {
            $set: { weekKey, version: 1, year: YEAR, week, day: "monday", fingerprint: createHash("sha1").update(items.map((i) => `${i.id}:${i.md5}`).sort().join("\n")).digest("hex"), status: week === newest ? "live" : "archived", imageCount: items.length, publishedAt },
            $addToSet: { fabricIds: { $each: [...ids] } },
          },
          { upsert: true },
        );
      }
    }

    // Only the newest imported week counts as "new this week".
    await Fabric.updateMany({ batchKey: { $ne: null } }, { $set: { newArrival: false } });
    await Fabric.updateMany({ batchKey: `${YEAR}-W${newest}.1`, status: "published" }, { $set: { newArrival: true } });
    await SyncSettings.updateOne({ _id: "main" }, { $set: { keepBatches: keep } }, { upsert: true });

    console.log("\nCounts:", JSON.stringify(counts));
    await SyncLog.create({ trigger: "bootstrap", outcome: counts.failed ? "partial" : "published", key: `${YEAR}-W${newest}.1`, reason: `History import: ${counts.imported} photo(s), weeks ${plan.chosen.join(", ")}`, counts });
    if (counts.failed > 0) {
      console.error(`${counts.failed} file(s) failed. Run the same command again: finished files are skipped.`);
      process.exitCode = 1;
      return;
    }
    await refreshSite();
    console.log("\nImport finished. Next: verify the site, then switch the weekly sync (Step 7).");
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error("\nStopped:", e instanceof Error ? e.message : e);
  process.exit(1);
});
