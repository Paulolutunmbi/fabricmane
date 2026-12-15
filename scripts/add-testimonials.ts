/**
 * Adds Paul's 4 new testimonial photos (7 Dec 2026) as customer photos CP-0017 to CP-0020.
 *   npx tsx scripts/add-testimonials.ts --dry-run
 *   npx tsx scripts/add-testimonials.ts
 *
 * Each ORIGINAL is downloaded from Drive by the id saved in reports/landing-candidates.json; its sha256 is the
 * contentHash. A photo whose hash is already in images.contentHash is skipped, so the script can run again safely.
 * The uploaded copy is rotated, flattened on white, max 1600 px wide, JPEG q82 (mozjpeg), stored in the catalogue folder
 * fabricmane/fabrics (public id = first 24 characters of the sha256, like every other image there), so
 * scripts/verify-catalogue.ts still finds the Cloudinary and database image counts equal.
 * Each record has exactly the fields of CP-0001 (checked before writing). The CP IDs are written directly: the fabric
 * ID counter is not used. --dry-run reads Drive, the database and Cloudinary but writes nothing.
 */
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import sharp from "sharp";
import { CLOUDINARY_FOLDER, requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { uploadBuffer } from "./lib/cloudinary-buffer";
import { downloadFile } from "./lib/drive";
import { errorText, readCandidates, withRetry } from "./lib/landing";
import { connectDb } from "../src/lib/db";
import { Fabric } from "../src/lib/Fabric";

const DRY = process.argv.includes("--dry-run");

/** In this order (Paul, 7 Dec 2026). Drive ids are checked against reports/landing-candidates.json. */
const PHOTOS = [
  { fabricId: "CP-0017", name: "DSC_2403", driveId: "1wfbszqzqVf-ZdPkVeOmBYgna85QWk-Vk" },
  { fabricId: "CP-0018", name: "DSC_0572", driveId: "1HeQj2gA5xSjOyXFzRmyR5CVxwHxpUosj" },
  // CP-0019 (DSC_1449) removed from the testimonials on 15 Dec 2026 at the owner's request: its record is archived, the
  // Cloudinary image kept. Do not add it back.
  { fabricId: "CP-0020", name: "DSC_2251", driveId: "1DTFg9HtggQaHaR6ZsXFAQrf7609DU6og" },
] as const;

async function main(): Promise<void> {
  requireEnv(["MONGODB_URI", "GOOGLE_SERVICE_ACCOUNT_JSON"]);
  configureCloudinary();
  await connectDb();

  const candidates = new Map(readCandidates().map((c) => [c.name.toUpperCase(), c]));
  for (const p of PHOTOS) {
    const c = candidates.get(p.name);
    if (!c) throw new Error(`${p.name} is not in reports/landing-candidates.json`);
    if (c.driveId !== p.driveId) throw new Error(`${p.name}: Drive id ${p.driveId} does not match the candidate list (${c.driveId})`);
  }

  // The field shape every customer photo has today (CP-0001).
  const template = await Fabric.collection.findOne({ fabricId: "CP-0001", type: "customer_photo" });
  if (!template) throw new Error("CP-0001 not found: cannot copy the customer-photo field shape");
  const templateKeys = Object.keys(template).filter((k) => k !== "_id").sort();
  const templateImageKeys = Object.keys((template.images as Record<string, unknown>[])[0] ?? {}).sort();
  const before = await Fabric.countDocuments({ type: "customer_photo" });
  console.log(`${DRY ? "DRY RUN. " : ""}Customer photos now: ${before}`);
  console.log(`Fields copied from CP-0001: ${templateKeys.join(", ")}`);

  let added = 0;
  let skipped = 0;
  for (const p of PHOTOS) {
    const cand = candidates.get(p.name)!;
    const original = await withRetry(() => downloadFile(p.driveId));
    const hash = createHash("sha256").update(original).digest("hex");
    const same = await Fabric.findOne({ "images.contentHash": hash }).select("fabricId").lean();
    if (same) {
      console.log(`  ${p.fabricId} ${p.name}: already in the database as ${same.fabricId} (same sha256), skipped`);
      skipped++;
      continue;
    }
    const taken = await Fabric.findOne({ fabricId: p.fabricId }).select("fabricId images.originalFilename").lean();
    if (taken) throw new Error(`${p.fabricId} is already used (by ${taken.images[0]?.originalFilename ?? "another photo"}): stopping`);

    const { data, info } = await sharp(original)
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize({ width: 1600, withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const publicId = `${CLOUDINARY_FOLDER}/${hash.slice(0, 24)}`;
    const up = DRY ? null : await uploadBuffer(data, hash, 3, CLOUDINARY_FOLDER);
    if (up && up.public_id !== publicId) throw new Error(`${p.name}: Cloudinary returned ${up.public_id}, expected ${publicId}`);

    const now = new Date();
    const doc = {
      fabricId: p.fabricId,
      name: "",
      description: "",
      category: "",
      suggestedCategory: template.suggestedCategory as string, // "Customers Pic", never shown publicly
      colors: [] as string[],
      price: null,
      currency: "NGN",
      images: [
        {
          url: up?.secure_url ?? "(set on a real run)",
          publicId,
          width: up?.width ?? info.width,
          height: up?.height ?? info.height,
          format: up?.format ?? "jpg",
          bytes: up?.bytes ?? data.length,
          originalFilename: cand.fileName,
          originalPath: `${cand.folder}/${cand.fileName}`,
          contentHash: hash,
        },
      ],
      featured: false,
      newArrival: false,
      status: "published",
      sourceFolder: cand.folder,
      createdAt: now,
      updatedAt: now,
      __v: 0,
      priceUnit: null,
      type: "customer_photo",
    };
    const keys = Object.keys(doc).sort();
    const imageKeys = Object.keys(doc.images[0]).sort();
    if (keys.join() !== templateKeys.join() || imageKeys.join() !== templateImageKeys.join()) {
      throw new Error(`Field shape differs from CP-0001:\n  CP-0001: ${templateKeys.join(", ")} | ${templateImageKeys.join(", ")}\n  new:     ${keys.join(", ")} | ${imageKeys.join(", ")}`);
    }
    await new Fabric(doc).validate().catch((e: unknown) => {
      throw new Error(`${p.fabricId} fails the Fabric schema: ${errorText(e)}`);
    });

    console.log(`  ${p.fabricId} ${p.name}: ${DRY ? "would add" : "adding"}  ${cand.width}×${cand.height} original -> ${doc.images[0].width}×${doc.images[0].height} jpg ${Math.round(doc.images[0].bytes / 1024)} KB  ${publicId}  sha256 ${hash.slice(0, 12)}…`);
    if (!DRY) await Fabric.collection.insertOne(doc); // raw insert: exactly CP-0001's fields, no extra schema defaults
    added++;
  }

  const after = await Fabric.countDocuments({ type: "customer_photo" });
  console.log(`\n${DRY ? "Would add" : "Added"} ${added}, skipped ${skipped}. Customer photos: ${DRY ? `${before} -> ${before + added}` : after}`);
}

main()
  .catch((e) => {
    console.error("Stopped:", errorText(e));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
