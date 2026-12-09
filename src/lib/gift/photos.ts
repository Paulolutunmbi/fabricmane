/**
 * Cloudinary URL of a gift photo from its public ID (settings `photo`). Server-side only: the cloud name comes from
 * CLOUDINARY_CLOUD_NAME, or from CLOUDINARY_URL (cloudinary://KEY:SECRET@CLOUD). Null when there is no photo yet or
 * no cloud name, so the page shows the placeholder block. The site's image loader adds the size and format.
 */
function cloudName(): string | null {
  const direct = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  if (direct) return direct;
  const m = (process.env.CLOUDINARY_URL ?? "").match(/@([^/?#]+)/);
  return m ? m[1] : null;
}

export function giftPhotoUrl(publicId: string | null): string | null {
  if (!publicId) return null;
  const cloud = cloudName();
  if (!cloud) return null;
  const path = publicId.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
  return `https://res.cloudinary.com/${cloud}/image/upload/${path}`;
}
