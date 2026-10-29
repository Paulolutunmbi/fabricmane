// Regenerates the admin PWA icons from the brand logo (red logo on white). Run: node scripts/make-admin-icons.mjs
import sharp from "sharp";

const src = "public/logos/logo/icon-1024.png";
const out = "public/admin-icons";
const white = { r: 255, g: 255, b: 255, alpha: 1 };

for (const [name, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
]) {
  await sharp(src).resize(size, size, { fit: "contain", background: white }).flatten({ background: white }).png().toFile(`${out}/${name}`);
}

// maskable: the logo sits inside the central 60% so no OS mask can crop it
const inner = await sharp(src).resize(307, 307, { fit: "contain", background: white }).flatten({ background: white }).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 3, background: white } })
  .composite([{ input: inner, gravity: "centre" }])
  .png()
  .toFile(`${out}/maskable-512.png`);
console.log("icons written to", out);
