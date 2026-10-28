/**
 * Creates the home-page "Looks" (AI-generated style previews) from a folder of images plus a JSON mapping.
 *
 *   npm run looks:dry                      # checks everything, uploads and writes NOTHING (default)
 *   npm run looks:apply                    # uploads to Cloudinary and creates the looks
 *   npm run looks:dry -- --map other.json  # use another mapping file (default scripts/looks.json)
 *
 * Mapping: { "folder": "public/logos/Ai-images", "looks": [ { "file": "x.jpg", "fabricId": "FB-000001" },
 *             { "file": "y.jpg", "category": "lace", "label": "Shop lace" }, ... ] }
 * The order of the "looks" array is the slide order. A look links to one fabric (/f/<fabricId>) or, when there is no
 * exact fabric, to a category page (/fabrics/<category>) with a button. Each fabricId must exist, be published and be
 * type "fabric", and each category must be a real category slug with published fabrics, otherwise the script aborts
 * before touching anything. Re-running is safe: a file already imported (same content hash)
 * is skipped, and Cloudinary public IDs come from the file hash so no second copy is ever uploaded.
 */
import fs from "node:fs";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { Fabric } from "../src/lib/Fabric";
import { Look } from "../src/lib/Look";
import { categoryLabel, isCategorySlug } from "../src/lib/taxonomy";
import { createHash } from "node:crypto";

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const mapArg = argv.indexOf("--map");
const mapPath = path.resolve(process.cwd(), mapArg >= 0 ? argv[mapArg + 1] : "scripts/looks.json");
const LOOKS_FOLDER = "fabricmane/looks";
const MAX_BYTES = 10 * 1024 * 1024;
const FABRIC_ID = /^FB-\d{6}$/;

interface Mapping {
  folder: string;
  looks: { file: string; fabricId?: string; category?: string; label?: string }[];
}

async function main(): Promise<void> {
  const map = JSON.parse(fs.readFileSync(mapPath, "utf8")) as Mapping;
  if (!map.folder || !Array.isArray(map.looks) || !map.looks.length) throw new Error("Mapping needs a folder and a non-empty looks array");
  const folder = path.resolve(process.cwd(), map.folder);

  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });

  const plan = [];
  for (const [i, m] of map.looks.entries()) {
    const abs = path.join(folder, m.file);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
    if (!!m.fabricId === !!m.category) throw new Error(`${m.file}: set exactly one of fabricId or category`);
    const bytes = fs.statSync(abs).size;
    if (bytes > MAX_BYTES) throw new Error(`${m.file} is ${(bytes / 1048576).toFixed(1)} MB; Cloudinary free plans reject over 10 MB`);
    let caption: string;
    let link: string;
    let ctaLabel: string | undefined;
    if (m.fabricId) {
      if (!FABRIC_ID.test(m.fabricId)) throw new Error(`Bad fabric ID "${m.fabricId}" for ${m.file}`);
      const f = await Fabric.findOne({ fabricId: m.fabricId }).select("name type status").lean();
      if (!f) throw new Error(`${m.fabricId} (for ${m.file}) does not exist`);
      if (f.type !== "fabric" || f.status !== "published") throw new Error(`${m.fabricId} is not a published fabric (type=${f.type}, status=${f.status})`);
      caption = f.name;
      link = `/f/${m.fabricId}`;
    } else {
      const slug = m.category as string;
      if (!isCategorySlug(slug)) throw new Error(`${m.file}: "${slug}" is not a category slug`);
      const n = await Fabric.countDocuments({ type: "fabric", status: "published", category: slug });
      if (!n) throw new Error(`Category "${slug}" has no published fabrics`);
      caption = categoryLabel(slug);
      link = `/fabrics/${slug}`;
      ctaLabel = m.label || `Shop ${caption.toLowerCase()}`;
    }
    const hash = createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
    const existing = await Look.findOne({ contentHash: hash }).select("fabricId").lean();
    plan.push({ ...m, abs, bytes, hash, order: i + 1, caption, link, ctaLabel, existing: !!existing });
  }

  console.log(`Mapping: ${path.relative(process.cwd(), mapPath)}   Cloudinary folder: ${LOOKS_FOLDER}\n`);
  for (const p of plan) {
    console.log(
      `${p.order}. ${p.file} (${(p.bytes / 1024).toFixed(0)} KB) -> ${p.fabricId ?? `category ${p.category}`}  caption: "${p.caption}"  link: ${p.link}${p.ctaLabel ? `  button: "${p.ctaLabel}"` : ""}  ${p.existing ? "[already imported, will UPDATE link/caption/button/order, no upload]" : "[new]"}`,
    );
  }

  if (!apply) {
    console.log("\nDRY RUN: nothing was uploaded or written. Re-run with --apply to upload and create the looks.");
    await mongoose.disconnect();
    return;
  }

  configureCloudinary();
  for (const p of plan) {
    if (p.existing) {
      // already imported: refresh what it links to, its caption, button and slide order (no new upload)
      const set = { caption: p.caption, order: p.order };
      const target = p.fabricId
        ? { $set: { ...set, fabricId: p.fabricId }, $unset: { categorySlug: "", ctaLabel: "" } }
        : { $set: { ...set, categorySlug: p.category, ctaLabel: p.ctaLabel }, $unset: { fabricId: "" } };
      await Look.updateOne({ contentHash: p.hash }, target);
      console.log(`Updated look ${p.order}: ${p.file}`);
      continue;
    }
    const up = await cloudinary.uploader.upload(p.abs, {
      folder: LOOKS_FOLDER,
      public_id: p.hash.slice(0, 24),
      overwrite: false,
      resource_type: "image",
      use_filename: false,
      unique_filename: false,
    });
    await Look.create({
      imageUrl: up.secure_url,
      publicId: up.public_id,
      width: up.width,
      height: up.height,
      contentHash: p.hash,
      sourceFile: p.file,
      fabricId: p.fabricId,
      categorySlug: p.category,
      ctaLabel: p.ctaLabel,
      caption: p.caption,
      order: p.order,
      published: true,
    });
    console.log(`Created look ${p.order}: ${up.secure_url}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("\nAborted:", err instanceof Error ? err.message : "error");
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
