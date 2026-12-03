/**
 * READ-ONLY deep check of the folders the first report could not explain. Changes nothing anywhere.
 *   npx tsx scripts/inspect-folders.ts
 *   npx tsx scripts/inspect-folders.ts --weeks 45,44,21,26
 * Uses DRIVE_BOOTSTRAP_FOLDER_ID from .env.local. Saves reports/inspect-folders.txt.
 *
 * For every folder that is "Edited..." or has no usable name, it prints: the full path, images vs videos,
 * what the parser makes of it (name | price | unit | category | flags), the first file names (file names often
 * carry the product name), and for Edited folders how many images are exact copies (same md5) of photos
 * already sitting in the day folders of the same week.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { requireEnv } from "./lib/config";
import { FOLDER_MIME, getFileInfo, listChildrenOfMany } from "./lib/drive";
import { describePath } from "./lib/folderName";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const DEFAULT_WEEKS = [48, 47, 45, 44, 43, 38, 37, 36, 35, 34, 33, 32, 31, 30, 27, 26, 23, 22, 21, 20, 19, 17];
const WEEKDAY_ONLY = /^(?:mon|tues?|wed|thur?s?|fri|sat|sun)[a-z]*$/i;
const IMAGE_MIME = /^image\/(jpeg|png|webp|avif)$/i;

interface Node {
  id: string;
  name: string;
  mime: string;
  parent: string;
  md5: string;
  size: number;
}
interface Bucket {
  week: number;
  path: string[];
  images: Node[];
  videos: number;
  other: number;
}

async function main(): Promise<void> {
  requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON"]);
  const rootId = (flag("--folder") ?? process.env.DRIVE_BOOTSTRAP_FOLDER_ID ?? "").trim();
  if (!rootId) throw new Error("Set DRIVE_BOOTSTRAP_FOLDER_ID in .env.local (or pass --folder <id>)");
  const weeks = (flag("--weeks") ?? DEFAULT_WEEKS.join(",")).split(",").map((x) => Number(x.trim())).filter(Boolean);

  const info = await getFileInfo(rootId);
  if (info.mimeType !== FOLDER_MIME) throw new Error(`"${info.name}" is not a folder`);
  console.error(`Reading "${info.name}" (weeks ${weeks.join(", ")}) ...`);

  // 1) find the wanted Week folders
  const top = await listChildrenOfMany([rootId]);
  const weekIds = new Map<number, string>();
  for (const f of top) {
    const m = /^week\s*(\d+)$/i.exec(f.name.trim());
    if (m && f.mimeType === FOLDER_MIME && weeks.includes(Number(m[1]))) weekIds.set(Number(m[1]), f.id);
  }

  // 2) read everything below them, level by level
  const nodes = new Map<string, Node>();
  const kids = new Map<string, string[]>();
  let frontier = [...weekIds.values()];
  for (let depth = 0; frontier.length > 0 && depth < 7; depth++) {
    const files = await listChildrenOfMany(frontier);
    const wanted = new Set(frontier);
    const next: string[] = [];
    for (const f of files) {
      const parent = f.parents?.find((id) => wanted.has(id)) ?? "";
      if (!parent || nodes.has(f.id)) continue;
      const md5 = (f as { md5Checksum?: string }).md5Checksum ?? "";
      nodes.set(f.id, { id: f.id, name: f.name, mime: f.mimeType, parent, md5, size: Number(f.size ?? 0) });
      kids.set(parent, [...(kids.get(parent) ?? []), f.id]);
      if (f.mimeType === FOLDER_MIME) next.push(f.id);
    }
    console.error(`  level ${depth + 1}: ${files.length} item(s)`);
    frontier = next;
  }

  // 3) collect every folder that directly holds files
  const buckets: Bucket[] = [];
  const walk = (folderId: string, week: number, path: string[]) => {
    const b: Bucket = { week, path, images: [], videos: 0, other: 0 };
    for (const id of kids.get(folderId) ?? []) {
      const n = nodes.get(id)!;
      if (n.mime === FOLDER_MIME) continue;
      if (IMAGE_MIME.test(n.mime)) b.images.push(n);
      else if (n.mime.startsWith("video/")) b.videos++;
      else b.other++;
    }
    if (b.images.length + b.videos + b.other > 0) buckets.push(b);
    for (const id of kids.get(folderId) ?? []) {
      const n = nodes.get(id)!;
      if (n.mime === FOLDER_MIME) walk(n.id, week, [...path, n.name]);
    }
  };
  for (const w of [...weekIds.keys()].sort((a, b) => b - a)) walk(weekIds.get(w)!, w, []);

  // 4) report
  const out: string[] = [];
  const isEdited = (b: Bucket) => b.path.some((p) => /edited/i.test(p));
  const describe = (b: Bucket) => describePath(b.path);

  out.push("=== EDITED FOLDERS: images or only videos? Copies of the day-folder photos? ===");
  let edImgs = 0;
  let edVids = 0;
  let edCopies = 0;
  let edNoMd5 = 0;
  for (const w of [...weekIds.keys()].sort((a, b) => b - a)) {
    const wb = buckets.filter((b) => b.week === w);
    const normal = new Set(wb.filter((b) => !isEdited(b)).flatMap((b) => b.images.map((i) => i.md5)).filter(Boolean));
    const ed = wb.filter(isEdited);
    if (ed.length === 0) continue;
    const imgs = ed.reduce((s, b) => s + b.images.length, 0);
    const vids = ed.reduce((s, b) => s + b.videos, 0);
    const copies = ed.reduce((s, b) => s + b.images.filter((i) => i.md5 && normal.has(i.md5)).length, 0);
    const noMd5 = ed.reduce((s, b) => s + b.images.filter((i) => !i.md5).length, 0);
    edImgs += imgs;
    edVids += vids;
    edCopies += copies;
    edNoMd5 += noMd5;
    out.push(`Week ${w}: ${imgs} image(s), ${vids} video(s); ${copies} image(s) are exact copies of day-folder photos${noMd5 ? `; ${noMd5} without md5` : ""}`);
  }
  out.push(`TOTAL Edited: ${edImgs} images, ${edVids} videos, ${edCopies} exact copies of other photos, ${edNoMd5} without md5`);

  out.push("", "=== FOLDERS TO LOOK AT (Edited, or no usable name, or weekday-only name) ===");
  let shown = 0;
  for (const b of buckets) {
    const d = describe(b);
    const odd = isEdited(b) || !d.name || WEEKDAY_ONLY.test(d.name);
    if (!odd) continue;
    shown++;
    out.push(
      "",
      `Week ${b.week}/${b.path.join("/")}  [${b.images.length} img, ${b.videos} video, ${b.other} other]`,
      `  parser: name="${d.name}" | price=${d.price ?? "-"} | unit=${d.priceUnit ?? "-"} | category=${d.category || "-"} | flags=${d.flags.join(",") || "-"}`,
      `  files: ${b.images.slice(0, 6).map((i) => i.name).join(" ; ") || "(no images)"}${b.images.length > 6 ? " ; ..." : ""}`,
    );
  }
  out.push("", `${shown} folder(s) listed.`);

  out.push("", "=== SIBLING CONTEXT: every folder of the weeks that have an unnamed folder (path, images) ===");
  const withUnnamed = new Set(buckets.filter((b) => !isEdited(b) && !describe(b).name).map((b) => b.week));
  for (const b of buckets) {
    if (!withUnnamed.has(b.week) || isEdited(b)) continue;
    out.push(`  Week ${b.week}/${b.path.join("/")}  [${b.images.length}] => "${describe(b).name}"`);
  }

  const text = out.join("\n");
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/inspect-folders.txt", text + "\n");
  console.log("\n" + text);
  console.error("\nSaved to reports/inspect-folders.txt (nothing was changed in Drive, Cloudinary or MongoDB).");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
