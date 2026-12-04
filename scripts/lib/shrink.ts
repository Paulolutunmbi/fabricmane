import sharp from "sharp";
import { DEFAULT_MAX_BYTES } from "./config";

/**
 * Shrinks a photo that is over Cloudinary's 10 MB limit so it can still be uploaded: longest side at most 3000 px
 * (then 2400, 2000, 1600 if needed), saved as JPEG with the quality lowered step by step until it is under 9.5 MB.
 * Only the uploaded copy is smaller: the original in Google Drive is never touched, and the duplicate check
 * still uses the hash of the ORIGINAL file.
 */
export async function shrinkToLimit(buf: Buffer): Promise<Buffer> {
  const target = DEFAULT_MAX_BYTES - 500_000;
  const steps: [number, number][] = [[3000, 85], [3000, 75], [2400, 75], [2000, 70], [1600, 65]];
  for (const [edge, quality] of steps) {
    const out = await sharp(buf)
      .rotate() // honour the phone's orientation before the metadata is dropped
      .flatten({ background: "#ffffff" })
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (out.length <= target) return out;
  }
  throw new Error("could not shrink the photo under the 10 MB limit");
}
