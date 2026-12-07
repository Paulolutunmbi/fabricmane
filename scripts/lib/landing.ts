/**
 * Shared by scripts/landing-candidates.ts and scripts/landing-publish.ts (home hero photos from the Drive folder in
 * LANDING_FOLDER_ID, "Festive 2025 with The FabricMane"). One place for the wanted list, the name match, the image
 * processing and the candidate list file, so the two scripts can never disagree.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

/** The 41 photos Paul listed (7 Dec 2026). */
export const WANTED_NAMES = [
  "DSC_0490", "DSC_0572", "DSC_0615", "DSC_0634", "DSC_0668", "DSC_0696", "DSC_0722", "DSC_0759", "DSC_0798", "DSC_0826",
  "DSC_0965", "DSC_0972", "DSC_1158", "DSC_1194", "DSC_1305", "DSC_1360", "DSC_1459", "DSC_1449", "DSC_1629", "DSC_1669",
  "DSC_1722", "DSC_1760", "DSC_1833", "DSC_1909", "DSC_1931", "DSC_1979", "DSC_2037", "DSC_2109", "DSC_2134", "DSC_2221",
  "DSC_2251", "DSC_2276", "DSC_2306", "DSC_2330", "DSC_2354", "DSC_2403", "DSC_2436", "DSC_2457", "DSC_2476", "DSC_2575",
  "DSC_1592",
] as const;

export const CANDIDATE_FOLDER = "fabricmane/landing-candidates";
export const LOOKS_FOLDER = "fabricmane/looks";
/** Machine-readable candidate list written by landing-candidates.ts; landing-publish.ts reads the Drive ids from it. */
export const CANDIDATES_JSON = path.resolve(process.cwd(), "reports", "landing-candidates.json");

export type Orientation = "LANDSCAPE" | "PORTRAIT";

export interface Candidate {
  name: string; // wanted name, also the Cloudinary public id inside CANDIDATE_FOLDER (e.g. "DSC_0490")
  fileName: string; // the Drive file name (e.g. "DSC_0490.JPG")
  driveId: string;
  folder: string; // Drive folder path, from the landing folder down
  bytes: number;
  width: number; // orientation-aware size of the ORIGINAL
  height: number;
  orientation: Orientation;
  publicId: string; // full Cloudinary public id
  url: string; // full-size Cloudinary URL of the preview
}

/**
 * The wanted name a Drive file stands for, or null. Case-insensitive; the extension and any suffix such as " (1)",
 * "-edited" or "_copy" are ignored, but the next character may not be a digit (so DSC_04901 is not DSC_0490).
 */
export function wantedNameOf(fileName: string): string | null {
  const base = fileName.replace(/\.[^.]+$/, "").trim().toLowerCase();
  for (const w of WANTED_NAMES) {
    const lw = w.toLowerCase();
    if (base.startsWith(lw) && !/\d/.test(base.charAt(lw.length))) return w;
  }
  return null;
}

/** Orientation-aware size of the original, and the web preview (max 2400 px wide, white background, JPEG). */
export async function makePreview(original: Buffer): Promise<{ preview: Buffer; width: number; height: number; previewWidth: number; previewHeight: number }> {
  const meta = await sharp(original).metadata();
  if (!meta.width || !meta.height) throw new Error("sharp could not read the image size");
  const swap = (meta.orientation ?? 1) >= 5;
  const { data, info } = await sharp(original)
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize({ width: 2400, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return {
    preview: data,
    width: swap ? meta.height : meta.width,
    height: swap ? meta.width : meta.height,
    previewWidth: info.width,
    previewHeight: info.height,
  };
}

export const orientationOf = (width: number, height: number): Orientation => (width >= height ? "LANDSCAPE" : "PORTRAIT");

export function readCandidates(): Candidate[] {
  try {
    return JSON.parse(readFileSync(CANDIDATES_JSON, "utf8")) as Candidate[];
  } catch {
    return [];
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs fn up to `attempts` times, waiting 1 s, 2 s ... between tries. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (i < attempts - 1) await sleep(1000 * 2 ** i);
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** Maps items with at most `limit` running at once; results keep the input order. */
export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const errorText = (e: unknown): string =>
  e instanceof Error ? e.message : typeof e === "object" && e !== null && "message" in e ? String((e as { message: unknown }).message) : String(e);
