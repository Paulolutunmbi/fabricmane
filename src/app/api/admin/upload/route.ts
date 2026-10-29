import { createHash } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import sharp from "sharp";
import { guardAdminApi } from "@/lib/admin/auth";
import { configureCloudinary } from "../../../../../scripts/lib/cloudinary";
import { CLOUDINARY_FOLDER, DEFAULT_MAX_BYTES } from "../../../../../scripts/lib/config";

const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

/** POST multipart "file" -> uploads to Cloudinary (server-side, signed) and returns the permanent URL and ID. */
export async function POST(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No photo was sent." }, { status: 400 });
  if (!TYPES.has(file.type)) return Response.json({ error: "Please use a JPG, PNG or WebP photo." }, { status: 415 });
  if (file.size > DEFAULT_MAX_BYTES) return Response.json({ error: "That photo is over 10 MB. Please use a smaller one." }, { status: 413 });

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    await sharp(buffer).metadata(); // the bytes must really be an image, whatever the file claims to be
  } catch {
    return Response.json({ error: "That file is not a valid photo." }, { status: 415 });
  }

  const contentHash = createHash("sha256").update(buffer).digest("hex");
  try {
    configureCloudinary();
    // public ID from the file hash (same as the importer): uploading the same photo twice never makes a second copy
    const up = await new Promise<{ secure_url: string; public_id: string; width: number; height: number; format: string; bytes: number }>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          { folder: CLOUDINARY_FOLDER, public_id: contentHash.slice(0, 24), overwrite: false, resource_type: "image", use_filename: false, unique_filename: false },
          (err, res) => (err || !res ? reject(err ?? new Error("upload failed")) : resolve(res)),
        )
        .end(buffer);
    });
    return Response.json({
      url: up.secure_url,
      publicId: up.public_id,
      width: up.width,
      height: up.height,
      format: up.format,
      bytes: up.bytes,
      contentHash,
      name: file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "photo",
    });
  } catch (err) {
    console.error("admin upload failed:", err instanceof Error ? err.message.slice(0, 200) : "error");
    return Response.json({ error: "The photo could not be uploaded. Please try again." }, { status: 502 });
  }
}
