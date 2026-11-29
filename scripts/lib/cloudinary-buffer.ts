import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { CLOUDINARY_FOLDER } from "./config";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Same as uploadImage() in cloudinary.ts, but for an image already in memory (downloaded from Drive).
 * Same folder and same hash-derived public ID, so a photo can never be stored twice.
 */
export async function uploadBuffer(buf: Buffer, hash: string, attempts = 3): Promise<UploadApiResponse> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await new Promise<UploadApiResponse>((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            { folder: CLOUDINARY_FOLDER, public_id: hash.slice(0, 24), overwrite: false, resource_type: "image", use_filename: false, unique_filename: false },
            (err, res) => (err || !res ? reject(err ?? new Error("empty Cloudinary response")) : resolve(res)),
          )
          .end(buf);
      });
    } catch (err) {
      last = err;
      if (i < attempts - 1) await sleep(1000 * 2 ** i);
    }
  }
  throw last instanceof Error ? last : new Error(JSON.stringify(last));
}
