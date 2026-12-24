/**
 * One-off upload of The Signature Gift photos and videos to Cloudinary, under fabricmane/signature/.
 *   npx tsx scripts/signature-inspect.ts --download     (first: Drive -> assets-local/signature/, git-ignored)
 *   npx tsx scripts/signature-upload.ts [--dry-run]
 *
 * Safe to run again: every file has a fixed public ID and its SHA-256 is saved with it, so an unchanged file is skipped
 * and a changed one replaces itself. Never creates duplicates.
 * EXCEPTION to "videos are never uploaded": only this script, only this campaign. The weekly fabric sync still ignores
 * videos. Nothing here is written to the database, so the catalogue and the rolling cleanup never see these files.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { requireEnv } from "./lib/config";
import { v2 as cloudinary, type UploadApiOptions } from "cloudinary";
import { SIGNATURE_CHOICES, SIGNATURES } from "../src/lib/gift/signature-options";
import { VIDEO_TRANSFORM } from "../src/lib/gift/video";

const ROOT = join("assets-local", "signature");
const DIR = "fabricmane/signature";
const dryRun = process.argv.includes("--dry-run");

/** Public ID -> [Signature number, path inside that Signature's Drive folder]. */
const FILES: Record<string, [number, string]> = {
  "merino-premium-wool-ash-grey": [1, "Merino premium Wool_Ash grey..jpeg"],
  "merino-premium-wool-burgundy": [1, "Merino premium Wool_burgundy.jpeg"],
  "merino-premium-wool-camel": [1, "Merino premium Wool_Camel.jpeg"],
  "merino-premium-wool-charcoal-grey": [1, "Merino premium wool_Charcoal grey.jpeg"],
  "merino-premium-wool-deep-teal-green": [1, "Merino premium Wool_deep teal green.jpeg"],
  "merino-premium-wool-stone-beige": [1, "Merino premium wool_Stone beige.jpeg"],
  "merino-premium-wool-video": [1, "Merino premium wool.mp4"],
  "premium-damask-emerald-on-black": [2, "Emerald on Jet Black/Premium damask_Emerald on Black_close shot.jpg"],
  "premium-damask-ice-mint": [2, "Ice Mint/Premium damask_Ice Mint"],
  "premium-damask-purple-on-black": [2, "Purple on black/Premium Damask_purple on black.jpg"],
  "premium-damask-video": [2, "Emerald on Jet Black/Premium damask_unboxing.mp4"],
  "premium-damask-gold-glazed-purple": [3, "Premium damask_gold glazed purple"],
  "premium-wax-gold-glazed-bright-colours": [4, "Premium Wax_gold glazed bright colours.JPG"],
  "premium-wax-gold-glazed-on-orange": [4, "Premium Wax_gold glazed on orange..jpg"],
  "premium-wax-gold-glazed-on-red": [4, "Premium Wax_gold glazed on red.JPG"],
  "premium-wax-gold-glazed-on-yellow": [4, "Premium Wax_gold glazed on yellow.JPG"],
  "premium-wax-gold-glazed-poker-on-white": [4, "Premium Wax_gold glazed poker on white.JPG"],
  "premium-wax-gold-glazed-red": [4, "Premium Wax_gold glazed red.JPG"],
  "premium-wax-packaging": [4, "Packaging.HEIC"],
  "premium-wax-video": [4, "WhatsApp Video 2026-12-18 at 07.26.40.mp4"],
  "drift-luxe-italian-crepe-cream": [5, "Drift luxe Italian crepe"],
  "drift-luxe-italian-crepe-video": [5, "Drift luxe Italian crepe.mp4"],
};

function localPath([n, file]: [number, string]): string {
  const folder = readdirSync(ROOT).find((d) => d.startsWith(`Signature ${n}_`));
  const p = join(ROOT, folder ?? `Signature ${n}_`, ...file.split("/"));
  if (!existsSync(p)) throw new Error(`Missing ${p}. Run: npx tsx scripts/signature-inspect.ts --download`);
  return p;
}

async function savedHash(publicId: string, resource_type: "image" | "video"): Promise<string | null> {
  try {
    const r = (await cloudinary.api.resource(publicId, { resource_type, context: true })) as { context?: { custom?: { sha256?: string } } };
    return r.context?.custom?.sha256 ?? "unknown";
  } catch (e) {
    if ((e as { error?: { http_code?: number } }).error?.http_code === 404) return null;
    throw e;
  }
}

async function one(name: string, source: [number, string]): Promise<string> {
  const path = localPath(source);
  const publicId = `${DIR}/${name}`;
  const isVideo = path.endsWith(".mp4");
  const sha256 = createHash("sha256").update(readFileSync(path)).digest("hex");
  const before = await savedHash(publicId, isVideo ? "video" : "image");
  if (before === sha256) return `skipped (already there)  ${publicId}`;
  if (dryRun) return `would upload  ${publicId}  <-  ${path}`;
  const options: UploadApiOptions = {
    public_id: publicId, resource_type: isVideo ? "video" : "image", overwrite: true, invalidate: true, unique_filename: false, context: { sha256 },
    ...(isVideo ? { eager: [{ raw_transformation: VIDEO_TRANSFORM, format: "mp4" }], chunk_size: 6_000_000 } : {}),
    ...(/\.heic$/i.test(path) ? { format: "jpg" } : {}), // browsers cannot show HEIC
  };
  await new Promise<void>((resolve, reject) => {
    const done = (err?: unknown) => (err ? reject(err) : resolve());
    if (isVideo) cloudinary.uploader.upload_large(path, options, (err, r) => (r && !("done" in r && r.done === false) ? done(err) : err ? done(err) : undefined));
    else cloudinary.uploader.upload(path, options, (err) => done(err));
  });
  return `uploaded  ${publicId}`;
}

async function main() {
  requireEnv(["CLOUDINARY_URL"]);
  cloudinary.config({ secure: true });
  const wanted = new Set([...SIGNATURE_CHOICES.map((c) => c.photo), ...SIGNATURES.flatMap((s) => [s.video.publicId, ...s.images.map((i) => i.publicId)])]);
  const missing = [...wanted].filter((id) => !FILES[id.slice(DIR.length + 1)]);
  if (missing.length) throw new Error(`No source file listed for: ${missing.join(", ")}`);

  const queue = Object.entries(FILES);
  let failed = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          console.log(await one(...next));
        } catch (e) {
          failed++;
          const err = e as { error?: { message?: string }; message?: string };
          console.error(`FAILED  ${next[0]}: ${err.error?.message ?? err.message ?? "error"}`);
        }
      }
    }),
  );
  if (failed) throw new Error(`${failed} file(s) failed; run the script again.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
