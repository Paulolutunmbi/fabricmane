/**
 * Publishes a STAGED sync batch from the command line, exactly like the admin Publish button.
 *   npx tsx scripts/publish-batch.ts 2026-W49.1
 *   npx tsx scripts/publish-batch.ts 2026-W49.1 --site https://www.fabricmane.com
 * Its named fabrics go live as the new arrivals, then weeks beyond "Weeks kept" are retired (archived, images deleted
 * from Cloudinary). Writes one SyncLog row (trigger "claude-code") and refreshes the live site (POST /api/revalidate,
 * like scripts/refresh-site.ts; --site overrides NEXT_PUBLIC_SITE_URL). Refuses a batch that is not staged.
 */
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { publishBatch, publishCounts, publishMessage } from "./lib/batches";
import { SyncBatch, SyncLog, loadSyncSettings } from "../src/lib/Sync";

const argv = process.argv.slice(2);
const key = argv.find((a) => !a.startsWith("--") && argv[argv.indexOf(a) - 1] !== "--site") ?? "";
const siteFlag = argv.indexOf("--site");

async function refreshSite(): Promise<void> {
  const site = (siteFlag >= 0 ? argv[siteFlag + 1] : process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");
  const secret = process.env.REVALIDATE_SECRET;
  if (!site || !secret || site.includes("localhost")) {
    console.warn("No live address (or REVALIDATE_SECRET): run scripts/refresh-site.ts --site <live address> to refresh the site.");
    return;
  }
  const res = await fetch(`${site}/api/revalidate`, { method: "POST", headers: { "x-revalidate-secret": secret } });
  console.log(res.ok ? `Refreshed ${site}` : `Refresh failed: ${res.status} ${res.statusText}`);
}

async function main(): Promise<void> {
  if (!/^\d{4}-W\d{1,2}\.\d+$/.test(key)) throw new Error("Usage: npx tsx scripts/publish-batch.ts <batchKey>, e.g. 2026-W49.1");
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  try {
    const batch = await SyncBatch.findOne({ key }).select("status").lean();
    if (!batch) throw new Error(`No sync batch "${key}"`);
    if (batch.status !== "staged") throw new Error(`Batch "${key}" is ${batch.status}: only a staged batch can be published`);
    configureCloudinary();
    const { keepBatches } = await loadSyncSettings();
    const r = await publishBatch(key, keepBatches);
    const msg = publishMessage(r);
    await SyncLog.create({ trigger: "claude-code", outcome: "published", key, reason: msg, counts: publishCounts(r) });
    console.log(msg);
    await refreshSite();
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error("Stopped:", e instanceof Error ? e.message : e);
  process.exit(1);
});
