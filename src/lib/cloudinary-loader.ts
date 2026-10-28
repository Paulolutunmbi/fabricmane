/**
 * next/image loader: asks Cloudinary for a resized, auto-format, auto-quality copy of the image.
 * Cloudinary URLs look like https://res.cloudinary.com/<cloud>/image/upload/v123/<folder>/<id>.jpg;
 * we insert the transformation right after "/upload/". Local files (logos in /public) pass through.
 */
export default function cloudinaryLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  const marker = "/image/upload/";
  const i = src.indexOf(marker);
  // Local files (logos in /public): the width goes in the query string, which static files ignore. next/image
  // warns when a loader's URL does not include the requested width.
  if (!src.startsWith("https://res.cloudinary.com/") || i === -1) return `${src}${src.includes("?") ? "&" : "?"}w=${width}`;
  const q = quality ? `q_${quality}` : "q_auto";
  const transform = `f_auto,${q},c_limit,w_${width}`;
  return src.slice(0, i + marker.length) + transform + "/" + src.slice(i + marker.length);
}
