/**
 * Holds fabric photos with a person in them off the site, using Cloudinary's built-in face detection.
 *
 *   npx tsx scripts/people-detect.ts --dry-run        # detect only: fills the progress file, changes nothing
 *   npx tsx scripts/people-detect.ts                  # detect, then flag (hasPerson) and unpublish, then write the report
 *   npx tsx scripts/people-detect.ts --report         # only rewrite reports/people-review.html
 *   npx tsx scripts/people-detect.ts --restore FB-000123 FB-000456   # put these back (and never flag them again)
 *   npx tsx scripts/people-detect.ts --restore --all  # put every flagged record back
 *   npx tsx scripts/people-detect.ts --flag FB-000123 FB-000456      # hold photos the detection missed
 * Held = hasPerson, status "archived", batchKey cleared, plus a row in the personflags collection (src/lib/people.ts
 * explains why: the older sync code can then never re-publish it). The Drive sync respects every flag.
 *   Add --site https://the-live-site to refresh the live site afterwards (needs REVALIDATE_SECRET).
 *
 * Scope: type "fabric" records whose image is still in Cloudinary. Customer photos (testimonials), looks and landing
 * images are never touched. Nothing is deleted. Resumable: results go to reports/people-detect-progress.json after every
 * batch, and a rerun skips what is already there. New Drive imports are checked by scripts/sync-drive.ts.
 */
import "./lib/config";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { configureCloudinary } from "./lib/cloudinary";
import { detectFaces } from "./lib/faces";
import { Fabric } from "../src/lib/Fabric";
import { PersonFlag } from "../src/lib/PersonFlag";
import { holdFabric, releaseFabric } from "../src/lib/people";
import { refreshSite } from "./lib/refreshSite";

const REPORTS = path.resolve("reports");
const PROGRESS = path.join(REPORTS, "people-detect-progress.json");
const REVIEW = path.join(REPORTS, "people-review.html");
const BATCH = 40;
const CONCURRENCY = 4;
const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const SITE = args.includes("--site") ? args[args.indexOf("--site") + 1] ?? "" : "";
/** With --site https://the-live-site, the live site drops its cached pages straight away (else on its next refresh). */
const maybeRefresh = async () => { if (SITE) await refreshSite(SITE).catch((e) => console.error("Refresh failed:", e.message)); };

type Progress = Record<string, { publicId: string; faces: number; at: string; error?: string }>;
const readProgress = (): Progress => (fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, "utf8")) : {});
const saveProgress = (p: Progress) => {
  fs.mkdirSync(REPORTS, { recursive: true });
  fs.writeFileSync(PROGRESS, JSON.stringify(p, null, 1));
};

async function detect(): Promise<Progress> {
  configureCloudinary();
  const progress = readProgress();
  const docs = await Fabric.find({ type: "fabric", imagesPurgedAt: null, "images.0": { $exists: true } })
    .select("fabricId images.publicId")
    .sort({ fabricId: -1 })
    .lean();
  const todo = docs.filter((d) => !progress[d.fabricId] || progress[d.fabricId].error || progress[d.fabricId].publicId !== d.images[0].publicId);
  console.log(`${docs.length} fabric records, ${todo.length} to check`);
  for (let b = 0; b < todo.length; b += BATCH) {
    const batch = todo.slice(b, b + BATCH);
    let cursor = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (cursor < batch.length) {
          const d = batch[cursor++];
          const publicId = d.images[0].publicId;
          try {
            progress[d.fabricId] = { publicId, faces: await detectFaces(publicId), at: new Date().toISOString() };
          } catch (err) {
            progress[d.fabricId] = { publicId, faces: 0, at: new Date().toISOString(), error: err instanceof Error ? err.message : String(err) };
          }
        }
      }),
    );
    saveProgress(progress);
    console.log(`  checked ${Math.min(b + BATCH, todo.length)}/${todo.length}`);
  }
  return progress;
}

async function apply(progress: Progress): Promise<number> {
  const ok = Object.entries(progress).filter(([, r]) => !r.error);
  // One bulk write for the detection stamps (records never checked before only).
  await Fabric.bulkWrite(
    ok.map(([fabricId, r]) => ({ updateOne: { filter: { fabricId, facesCheckedAt: null }, update: { $set: { personFaces: r.faces, facesCheckedAt: new Date(r.at) } } } })),
  );
  let flagged = 0;
  for (const [fabricId, r] of ok) {
    if (r.faces < 1) continue;
    if (!(await Fabric.exists({ fabricId, hasPerson: { $ne: true }, personCleared: { $ne: true } }))) continue;
    if (await holdFabric(fabricId, "detect")) flagged++;
  }
  return flagged;
}

/** --flag FB-...: people the detection missed. Held exactly like detected ones (also overrides an earlier --restore). */
async function flagExtra(): Promise<number> {
  const ids = args.filter((x) => /^FB-\d{6}$/.test(x));
  if (!ids.length) throw new Error("Give FB IDs: --flag FB-000123 FB-000456");
  let n = 0;
  for (const id of ids) {
    if (await holdFabric(id, "manual")) {
      n++;
      console.log(`  held ${id}`);
    } else console.log(`  no fabric ${id}`);
  }
  return n;
}

/** Brings every flagged record to the current held state and makes sure each has a flag row (idempotent). */
async function ensureHeld(): Promise<number> {
  const docs = await Fabric.find({ hasPerson: true }).select("fabricId status batchKey").lean();
  const flagged = await PersonFlag.find({ fabricId: { $in: docs.map((d) => d.fabricId) }, clearedAt: null }).select("fabricId").lean();
  const has = new Set(flagged.map((f) => f.fabricId));
  let n = 0;
  for (const d of docs) {
    if (d.status === "archived" && !d.batchKey && has.has(d.fabricId)) continue;
    await holdFabric(d.fabricId, "detect");
    n++;
  }
  return n;
}

async function restore(): Promise<number> {
  const ids = args.filter((x) => /^FB-\d{6}$/.test(x));
  if (!ids.length && !args.includes("--all")) throw new Error("Give FB IDs, or --all");
  const docs = await Fabric.find(ids.length ? { fabricId: { $in: ids }, hasPerson: true } : { hasPerson: true }).select("fabricId").lean();
  for (const d of docs) console.log(`  restored ${d.fabricId} -> ${await releaseFabric(d.fabricId)}`);
  return docs.length;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const thumb = (url: string) => url.replace("/upload/", "/upload/c_fill,w_240,h_300,g_auto,q_auto,f_auto/");
const weekOf = (batchKey?: string | null, folder?: string) => batchKey?.match(/W(\d+)/)?.[1] ?? folder?.match(/Week (\d+)/i)?.[1] ?? "?";

async function writeReport(): Promise<number> {
  const docs = await Fabric.find({ hasPerson: true }).select("fabricId category batchKey personPrevBatchKey sourceFolder personFaces personPrevStatus images.url").sort({ fabricId: -1 }).lean();
  const cells = docs
    .map((d) => `<figure><a href="${esc(d.images[0]?.url ?? "")}" target="_blank"><img loading="lazy" src="${esc(thumb(d.images[0]?.url ?? ""))}" alt=""></a><figcaption><b>${d.fabricId}</b><br>${esc(d.category || "uncategorised")} · Week ${weekOf(d.batchKey ?? d.personPrevBatchKey, d.sourceFolder)}<br>${d.personFaces ?? 0} face(s) · was ${esc(d.personPrevStatus ?? "?")}</figcaption></figure>`)
    .join("\n");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>People review (${docs.length})</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;color:#222}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:16px}figure{margin:0}img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:8px;background:#eee}figcaption{margin-top:6px;line-height:1.4}</style></head>
<body><h1>Fabric photos held back: a person was detected (${docs.length})</h1>
<p>Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. These are hidden from the site, not deleted. To put one back (no person in it):
<code>npx tsx scripts/people-detect.ts --restore FB-000123</code>. Face detection can miss turned-away or cropped faces: tell us any person-photo still on the site.</p>
<main>
${cells}
</main></body></html>`;
  fs.mkdirSync(REPORTS, { recursive: true });
  fs.writeFileSync(REVIEW, html);
  return docs.length;
}

(async () => {
  await mongoose.connect(process.env.MONGODB_URI ?? "");
  try {
    if (args.includes("--restore")) {
      console.log(`Restored ${await restore()} record(s).`);
      await maybeRefresh();
    } else if (args.includes("--flag")) {
      console.log(`Held ${await flagExtra()} record(s).`);
      await maybeRefresh();
    } else if (!args.includes("--report")) {
      const progress = await detect();
      const errors = Object.values(progress).filter((r) => r.error).length;
      const withFaces = Object.values(progress).filter((r) => !r.error && r.faces > 0).length;
      console.log(`Detection: ${withFaces} with faces, ${errors} errors (rerun to retry them).`);
      if (DRY) return console.log("DRY RUN: nothing changed in the database.");
      console.log(`Flagged and unpublished ${await apply(progress)} new record(s).`);
      await maybeRefresh();
    }
    if (!DRY && !args.includes("--restore")) console.log(`Brought ${await ensureHeld()} older flagged record(s) to the held state.`);
    if (!DRY) console.log(`Review sheet: ${REVIEW} (${await writeReport()} flagged in total)`);
  } finally {
    await mongoose.disconnect();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
