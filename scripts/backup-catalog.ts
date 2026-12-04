/**
 * Saves a JSON copy of the catalogue collections BEFORE the reset. Read-only for the database.
 *   npx tsx scripts/backup-catalog.ts
 * Writes backups/<timestamp>/<collection>.json (the folder is outside git: add /backups/ to .gitignore).
 * Atlas free clusters have no automatic backups and Cloudinary deletions cannot be undone, so run this first.
 * (The photos themselves are not copied: the originals stay in Google Drive.)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { Fabric } from "../src/lib/Fabric";
import { Look } from "../src/lib/Look";
import { Counter } from "../src/lib/Counter";
import { SyncBatch, SyncLog, SyncSettings } from "../src/lib/Sync";
import { AdminLog, PendingChange, SiteContent, Category } from "../src/lib/admin/models";

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = path.resolve("backups", stamp);
    mkdirSync(dir, { recursive: true });
    const models = [Fabric, Look, Counter, SyncBatch, SyncLog, SyncSettings, AdminLog, PendingChange, SiteContent, Category];
    const counts: Record<string, number> = {};
    for (const m of models) {
      const docs = await (m as unknown as { find: () => { lean: () => Promise<unknown[]> } }).find().lean();
      writeFileSync(path.join(dir, `${m.collection.name}.json`), JSON.stringify(docs, null, 1));
      counts[m.collection.name] = docs.length;
      console.log(`  ${m.collection.name}: ${docs.length} document(s)`);
    }
    writeFileSync(path.join(dir, "_done.json"), JSON.stringify({ at: new Date().toISOString(), counts }, null, 1));
    console.log(`\nBackup saved in ${dir}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
