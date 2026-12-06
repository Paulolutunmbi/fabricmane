import sharp from "sharp";

/**
 * Look-alike check for the history import: the same photo saved again (WhatsApp recompression, re-posted on another
 * day, resized) has a different md5 but the same picture. Two cheap signatures, both from sharp:
 *  - hash: a 256-bit difference hash of the greyscale picture (layout: where it is lighter or darker);
 *  - colour: the average RGB of a 4x4 grid (so the same pattern in another colour is NOT a look-alike).
 * Both must be close for two photos to count as the same photo.
 */
export interface Signature {
  hash: string; // 64 hex characters (256 bits)
  colour: number[]; // 48 numbers: 16 cells x RGB
}

export const MAX_HASH_DISTANCE = 16;
export const MAX_COLOUR_DISTANCE = 22;

const base = (buf: Buffer) => sharp(buf, { failOn: "none" }).rotate().flatten({ background: "#ffffff" });

export async function signatureOf(buf: Buffer): Promise<Signature> {
  const grey = await base(buf).resize(17, 16, { fit: "fill" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const ch = grey.info.channels; // 1 after greyscale, but read it rather than assume
  let hex = "";
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const a = grey.data[(y * 17 + x) * ch];
      const b = grey.data[(y * 17 + x + 1) * ch];
      nibble = (nibble << 1) | (a > b ? 1 : 0);
      if (++bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }

  const small = await base(buf).resize(4, 4, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cch = small.info.channels;
  const colour: number[] = [];
  for (let i = 0; i < 16; i++) for (let c = 0; c < 3; c++) colour.push(small.data[i * cch + c]);
  return { hash: hex, colour };
}

const POPCOUNT = Array.from({ length: 16 }, (_, n) => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1) + ((n >> 3) & 1));

/** Number of differing bits between two hex hashes of the same length. */
export function hashDistance(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let d = 0;
  for (let i = 0; i < a.length; i++) d += POPCOUNT[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return d;
}

/** The LARGEST, over the 16 cells, of the mean absolute RGB difference of that cell (max, so one recoloured area counts). */
export function colourDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let worst = 0;
  for (let i = 0; i < a.length; i += 3) {
    const cell = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    if (cell > worst) worst = cell;
  }
  return worst;
}

export const lookAlike = (a: Signature, b: Signature) =>
  hashDistance(a.hash, b.hash) <= MAX_HASH_DISTANCE && colourDistance(a.colour, b.colour) <= MAX_COLOUR_DISTANCE;
