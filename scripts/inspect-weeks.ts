/**
 * READ-ONLY. Changes nothing anywhere.
 *   npx tsx scripts/inspect-weeks.ts
 *   npx tsx scripts/inspect-weeks.ts --weeks 38,37,26,21
 * Uses DRIVE_BOOTSTRAP_FOLDER_ID from .env.local. Saves reports/inspect-weeks.txt.
 *
 * Part 1: for each Week, the DIRECT subfolders first (their names, what the parser makes of them, photo and video
 *         counts), then the sub-folders inside them, level by level. Any folder with "edited" in its name is shown
 *         as [IGNORED] and not opened (it holds the logo-branded copies and the edited videos).
 * Part 2: counts per week with Edited ignored, and the 20 weeks that would be imported.
 * Part 3: for photos in folders with no usable name: does the same photo (md5 or file name) exist in a named
 *         folder somewhere else? If yes, name and price can be taken from there.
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

const IMAGE_MIME = /^image\/(jpeg|png|webp|avif)$/i;
const DEFAULT_WEEKS = [48, 47, 45, 44, 43, 38, 37, 36, 35, 34, 33, 32, 31, 30, 27, 26, 23, 22, 21, 20, 19, 17, 16];
const START_WEEK = Number(flag("--start") ?? 48);
const WANTED_WEEKS = Number(flag("--count") ?? 20);

interface Node {
  id: string;
  name: string;
  mime: string;
  md5: string;
}
interface Img {
  week: number;
  path: string[];
  name: string;
  md5: string;
  stem: string;
}

const stemOf = (n: string) =>
  n.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/\s*\(\d+\)\s*$/, "").replace(/\s+/g, " ").trim();
const isEditedPath = (p: string[]) => p.some((x) => /edited/i.test(x));
const fmt = (path: string[]) => {
  const d = describePath(path);
  return `name="${d.name}" | price ${d.price ?? "-"} ${d.priceUnit ?? ""} | cat ${d.category || "-"}${d.flags.length ? " | flags " + d.flags.join(",") : ""}`;
};

async function main(): Promise<void> {
  requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON"]);
  const rootId = (flag("--folder") ?? process.env.DRIVE_BOOTSTRAP_FOLDER_ID ?? "").trim();
  if (!rootId) throw new Error("Set DRIVE_BOOTSTRAP_FOLDER_ID in .env.local (or pass --folder <id>)");
  const show = (flag("--weeks") ?? DEFAULT_WEEKS.join(",")).split(",").map((x) => Number(x.trim())).filter(Boolean);

  const info = await getFileInfo(rootId);
  if (info.mimeType !== FOLDER_MIME) throw new Error(`"${info.name}" is not a folder`);
  console.error(`Reading "${info.name}" (all weeks) ...`);

  const top = await listChildrenOfMany([rootId]);
  const weekIds = new Map<number, string>();
  for (const f of top) {
    const m = /^week\s*(\d+)$/i.exec(f.name.trim());
    if (m && f.mimeType === FOLDER_MIME) weekIds.set(Number(m[1]), f.id);
  }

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
      nodes.set(f.id, { id: f.id, name: f.name, mime: f.mimeType, md5 });
      kids.set(parent, [...(kids.get(parent) ?? []), f.id]);
      if (f.mimeType === FOLDER_MIME) next.push(f.id);
    }
    console.error(`  level ${depth + 1}: ${files.length} item(s)`);
    frontier = next;
  }

  const folderKids = (id: string) =>
    (kids.get(id) ?? [])
      .map((k) => nodes.get(k)!)
      .filter((n) => n.mime === FOLDER_MIME)
      .sort((a, b) => a.name.localeCompare(b.name));

  const memo = new Map<string, { img: number; vid: number }>();
  const count = (id: string): { img: number; vid: number } => {
    const hit = memo.get(id);
    if (hit) return hit;
    let img = 0;
    let vid = 0;
    for (const k of kids.get(id) ?? []) {
      const n = nodes.get(k)!;
      if (n.mime === FOLDER_MIME) {
        const c = count(n.id);
        img += c.img;
        vid += c.vid;
      } else if (IMAGE_MIME.test(n.mime)) img++;
      else if (n.mime.startsWith("video/")) vid++;
    }
    const r = { img, vid };
    memo.set(id, r);
    return r;
  };

  const out: string[] = [];

  // ---------- Part 1: tree, direct subfolders first
  out.push("=== PART 1: FOLDERS PER WEEK (direct subfolders first, then deeper) ===");
  const printFolder = (id: string, path: string[], indent: number) => {
    const n = nodes.get(id)!;
    const c = count(id);
    const pad = "  ".repeat(indent);
    if (isEditedPath(path)) {
      out.push(`${pad}[IGNORED] "${n.name}" - ${c.img} img, ${c.vid} video`);
      return;
    }
    out.push(`${pad}"${n.name}" => ${fmt(path)} - ${c.img} img, ${c.vid} video`);
    for (const sub of folderKids(id)) printFolder(sub.id, [...path, sub.name], indent + 1);
  };
  for (const w of show.filter((x) => weekIds.has(x)).sort((a, b) => b - a)) {
    const wid = weekIds.get(w)!;
    const direct = (kids.get(wid) ?? []).map((k) => nodes.get(k)!).filter((n) => IMAGE_MIME.test(n.mime)).length;
    out.push("", `WEEK ${w}${direct ? `  (${direct} image(s) directly in the week folder)` : ""}`);
    for (const sub of folderKids(wid)) printFolder(sub.id, [sub.name], 1);
  }
  const missing = show.filter((x) => !weekIds.has(x));
  if (missing.length) out.push("", `Weeks asked for but with no folder: ${missing.join(", ")}`);

  // ---------- collect photos
  const imgs: { img: Img; edited: boolean; named: boolean }[] = [];
  const walk = (folderId: string, week: number, path: string[]) => {
    const edited = isEditedPath(path);
    const named = !!describePath(path).name;
    for (const k of kids.get(folderId) ?? []) {
      const n = nodes.get(k)!;
      if (n.mime !== FOLDER_MIME && IMAGE_MIME.test(n.mime)) {
        imgs.push({ img: { week, path, name: n.name, md5: n.md5, stem: stemOf(n.name) }, edited, named });
      }
    }
    for (const sub of folderKids(folderId)) walk(sub.id, week, [...path, sub.name]);
  };
  for (const w of [...weekIds.keys()]) walk(weekIds.get(w)!, w, []);

  // ---------- Part 2: counts and window
  out.push("", "=== PART 2: PHOTOS PER WEEK WITH EDITED IGNORED ===");
  out.push("week | importable (named) | unnamed (not imported) | edited (ignored)");
  const importable = new Map<number, number>();
  for (const w of [...weekIds.keys()].sort((a, b) => b - a)) {
    const mine = imgs.filter((x) => x.img.week === w);
    const imp = mine.filter((x) => !x.edited && x.named).length;
    const un = mine.filter((x) => !x.edited && !x.named).length;
    const ed = mine.filter((x) => x.edited).length;
    importable.set(w, imp);
    if (mine.length > 0 || show.includes(w)) out.push(`${String(w).padStart(4)} | ${String(imp).padStart(6)} | ${String(un).padStart(6)} | ${String(ed).padStart(6)}`);
  }
  const chosen: number[] = [];
  const skipped: string[] = [];
  for (const w of [...weekIds.keys()].filter((x) => x <= START_WEEK).sort((a, b) => b - a)) {
    if (chosen.length >= WANTED_WEEKS) break;
    if ((importable.get(w) ?? 0) > 0) chosen.push(w);
    else skipped.push(String(w));
  }
  out.push(
    "",
    `Window (${WANTED_WEEKS} weeks with at least 1 importable photo, from Week ${START_WEEK} back): ${chosen.map((w) => `${w}(${importable.get(w)})`).join(", ")}`,
    `Skipped empty weeks: ${skipped.join(", ") || "none"}`,
    `Importable photos in the window: ${chosen.reduce((s, w) => s + (importable.get(w) ?? 0), 0)}`,
  );

  // ---------- Part 3: twins for unnamed photos
  const byMd5 = new Map<string, Img[]>();
  const byStem = new Map<string, Img[]>();
  for (const { img, edited, named } of imgs) {
    if (edited || !named) continue;
    if (img.md5) byMd5.set(img.md5, [...(byMd5.get(img.md5) ?? []), img]);
    byStem.set(img.stem, [...(byStem.get(img.stem) ?? []), img]);
  }
  out.push("", "=== PART 3: UNNAMED PHOTOS - is the same photo inside a NAMED folder elsewhere? ===");
  let un = 0;
  let found = 0;
  for (const { img, edited, named } of imgs.filter((x) => !x.edited && !x.named).sort((a, b) => b.img.week - a.img.week)) {
    void edited;
    void named;
    un++;
    const seen = new Set<Img>([...(byMd5.get(img.md5) ?? []), ...(byStem.get(img.stem) ?? [])]);
    const list = [...seen].slice(0, 3);
    if (list.length > 0) found++;
    out.push(
      `Week ${img.week}/${img.path.join("/")}/${img.name}  =>  ${
        list.length ? list.map((o) => `Week ${o.week}/${o.path.join("/")} (${fmt(o.path)})`).join("  ||  ") : "no copy in a named folder"
      }`,
    );
  }
  out.push(`TOTAL: ${un} unnamed photos, ${found} have a copy in a named folder, ${un - found} do not`);

  const text = out.join("\n");
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/inspect-weeks.txt", text + "\n");
  console.log("\n" + text);
  console.error("\nSaved to reports/inspect-weeks.txt (nothing was changed in Drive, Cloudinary or MongoDB).");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
