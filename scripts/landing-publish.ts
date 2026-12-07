/**
 * Publishes Paul's chosen landing photos as the home hero slides (Step 4 of the home-hero task).
 *   npx tsx scripts/landing-publish.ts --pick "DSC_0490,DSC_0615=lace,DSC_1305" --dry-run
 *   npx tsx scripts/landing-publish.ts --pick "DSC_0490,DSC_0615=lace,DSC_1305"
 *   npx tsx scripts/landing-publish.ts --cleanup            (deletes the fabricmane/landing-candidates images)
 *   options: --site https://live-address (for the refresh; default NEXT_PUBLIC_SITE_URL)
 *
 * Only names in reports/landing-candidates.json (written by landing-candidates.ts). Each original is downloaded again by
 * its saved Drive id (no new search), processed exactly like the candidates, and uploaded to fabricmane/looks with
 * public id = first 24 characters of the sha256 of the ORIGINAL file. One Look per pick, order = position in --pick.
 *   "NAME=slug": that category (must be a real category slug); caption = its label, button "Shop <label>".
 *   "NAME":      categorySlug "all", caption "The Fabric Mane", button "Shop fabrics".
 * A Look with the same contentHash is updated, never duplicated. Looks whose sourceFile starts with "drive:" and that
 * are not picked are deleted (Cloudinary image + document). Looks without that prefix are never touched.
 * --dry-run reads (Drive, database, Cloudinary) but writes nothing.
 */
import { createHash } from "node:crypto";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import mongoose from "mongoose";
import { z } from "zod";
import { requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { uploadBuffer } from "./lib/cloudinary-buffer";
import { downloadFile } from "./lib/drive";
import { CANDIDATE_FOLDER, LOOKS_FOLDER, errorText, makePreview, mapPool, readCandidates, withRetry, type Candidate } from "./lib/landing";
import { refreshSite } from "./lib/refreshSite";
import { connectDb } from "../src/lib/db";
import { readCategoryLabels } from "../src/lib/categories";
import { Look, type ILook } from "../src/lib/Look";

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const value = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const DRY = flag("--dry-run");
const CLEANUP = flag("--cleanup");
const SITE = (value("--site") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");

const PickSchema = z
  .string()
  .min(1)
  .transform((s) => s.split(",").map((p) => p.trim()).filter(Boolean))
  .pipe(
    z.array(
      z
        .string()
        .regex(/^[A-Za-z0-9_-]+(=[a-z0-9-]+)?$/, 'each pick is NAME or NAME=category-slug, e.g. "DSC_0615=lace"')
        .transform((p) => {
          const [name, slug] = p.split("=");
          return { name: name.toUpperCase(), slug: slug ?? null };
        }),
    ).min(1),
  );

interface Slide {
  order: number;
  cand: Candidate;
  slug: string; // "all" or a category slug
  caption: string;
  ctaLabel: string;
  hash: string;
  width: number; // size of the uploaded image
  height: number;
  publicId: string;
  imageUrl: string;
}

const hrefOf = (slug: string) => `/fabrics/${slug}`; // same links as getLooks() in src/lib/fabrics.ts gives for these Looks

async function prepare(picks: { name: string; slug: string | null }[], labels: Record<string, string>): Promise<Slide[]> {
  const byName = new Map(readCandidates().map((c) => [c.name.toUpperCase(), c]));
  if (!byName.size) throw new Error("reports/landing-candidates.json is missing or empty: run npm run landing:candidates first");
  const unknown = picks.filter((p) => !byName.has(p.name)).map((p) => p.name);
  if (unknown.length) throw new Error(`Not in the candidate list: ${unknown.join(", ")}`);
  const repeated = picks.map((p) => p.name).filter((n, i, all) => all.indexOf(n) !== i);
  if (repeated.length) throw new Error(`Picked more than once: ${[...new Set(repeated)].join(", ")}`);
  const badSlugs = picks.filter((p) => p.slug !== null && !(p.slug in labels)).map((p) => `${p.name}=${p.slug}`);
  if (badSlugs.length) throw new Error(`Unknown category: ${badSlugs.join(", ")} (categories: ${Object.keys(labels).join(", ")})`);

  return mapPool(picks, 3, (p, i) =>
    withRetry(async () => {
      const cand = byName.get(p.name) as Candidate;
      const original = await downloadFile(cand.driveId);
      const hash = createHash("sha256").update(original).digest("hex");
      const img = await makePreview(original);
      let up: UploadApiResponse | null = null;
      if (!DRY) up = await uploadBuffer(img.preview, hash, 1, LOOKS_FOLDER);
      const label = p.slug ? labels[p.slug] : null;
      return {
        order: i + 1,
        cand,
        slug: p.slug ?? "all",
        caption: label ?? "The Fabric Mane",
        ctaLabel: label ? `Shop ${label.toLowerCase()}` : "Shop fabrics",
        hash,
        width: up?.width ?? img.previewWidth,
        height: up?.height ?? img.previewHeight,
        publicId: up?.public_id ?? `${LOOKS_FOLDER}/${hash.slice(0, 24)}`,
        imageUrl: up?.secure_url ?? "(uploaded on a real run)",
      };
    }),
  );
}

async function publish(slides: Slide[]): Promise<void> {
  const hashes = new Set(slides.map((s) => s.hash));
  if (hashes.size !== slides.length) throw new Error("Two picks are the same file (same sha256): pick each photo once");
  const existing = new Map((await Look.find({ contentHash: { $in: [...hashes] } }).lean()).map((d) => [d.contentHash, d]));
  const stale = await Look.find({ sourceFile: /^drive:/, contentHash: { $nin: [...hashes] } }).lean();
  const untouched = await Look.countDocuments({ sourceFile: { $not: /^drive:/ } });

  console.log(`\n${DRY ? "DRY RUN: would publish" : "Publishing"} ${slides.length} slide(s):`);
  for (const s of slides) {
    const what = existing.has(s.hash) ? "update" : "create";
    console.log(`  ${s.order}. ${s.cand.name}  ${what}  ${s.caption} -> ${hrefOf(s.slug)}  [${s.ctaLabel}]  ${s.width}×${s.height}  ${s.publicId}`);
    if (s.cand.orientation === "PORTRAIT") {
      console.warn(`     WARNING: ${s.cand.name} is portrait (${s.cand.width}×${s.cand.height}); the hero is a wide banner and will crop it.`);
    }
  }
  console.log(`${DRY ? "Would delete" : "Deleting"} ${stale.length} old drive: slide(s)${stale.length ? `: ${stale.map((d) => d.sourceFile).join(", ")}` : ""}`);
  console.log(`Looks without "drive:" (never touched): ${untouched}`);
  if (DRY) return;

  for (const s of slides) {
    const doc: Omit<ILook, "fabricId"> = {
      imageUrl: s.imageUrl, publicId: s.publicId, width: s.width, height: s.height, contentHash: s.hash,
      sourceFile: `drive:${s.cand.fileName}`, categorySlug: s.slug, ctaLabel: s.ctaLabel, caption: s.caption, order: s.order, published: true,
    };
    await Look.updateOne({ contentHash: s.hash }, { $set: doc, $unset: { fabricId: "" } }, { upsert: true });
  }
  for (const d of stale) {
    const r = (await cloudinary.uploader.destroy(d.publicId, { invalidate: true })) as { result?: string };
    await Look.deleteOne({ _id: d._id });
    console.log(`  deleted ${d.sourceFile} (Cloudinary: ${r.result ?? "?"})`);
  }
}

async function cleanup(): Promise<void> {
  if (DRY) {
    const r = (await cloudinary.api.resources({ type: "upload", prefix: `${CANDIDATE_FOLDER}/`, max_results: 500 })) as { resources: unknown[] };
    console.log(`\nDRY RUN: --cleanup would delete ${r.resources.length} image(s) under ${CANDIDATE_FOLDER}`);
    return;
  }
  let deleted = 0;
  for (;;) {
    const r = (await cloudinary.api.delete_resources_by_prefix(`${CANDIDATE_FOLDER}/`)) as { deleted: Record<string, string>; partial?: boolean };
    deleted += Object.values(r.deleted).filter((v) => v === "deleted").length;
    if (!r.partial) break;
  }
  console.log(`\nCleanup: deleted ${deleted} image(s) under ${CANDIDATE_FOLDER}`);
}

async function main(): Promise<void> {
  const pickArg = value("--pick");
  if (!pickArg && !CLEANUP) throw new Error('Usage: npx tsx scripts/landing-publish.ts --pick "DSC_0490,DSC_0615=lace" [--dry-run] [--cleanup]');
  configureCloudinary();

  if (pickArg) {
    const parsed = PickSchema.safeParse(pickArg);
    if (!parsed.success) throw new Error(`Bad --pick: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
    requireEnv(["MONGODB_URI", "LANDING_FOLDER_ID"]);
    await connectDb();
    const labels = await readCategoryLabels();
    const slides = await prepare(parsed.data, labels);
    await publish(slides);

    if (!DRY) {
      try {
        if (!(await refreshSite(SITE))) process.exitCode = 1;
      } catch (e) {
        console.warn(`Site not refreshed (${errorText(e)}): run npx tsx scripts/refresh-site.ts --site <live address>`);
      }
      console.log("\nHome hero slides, in order:");
      const live = await Look.find({ published: true }).sort({ order: 1 }).lean();
      for (const d of live) console.log(`  ${d.order}. ${d.sourceFile || "(no source)"}  "${d.caption}"  ${SITE}${d.fabricId ? `/f/${d.fabricId}` : hrefOf(d.categorySlug ?? "all")}  ${d.imageUrl}`);
    }
  }
  if (CLEANUP) await cleanup();
}

main()
  .catch((e) => {
    console.error(errorText(e));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
