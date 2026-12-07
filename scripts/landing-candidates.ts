/**
 * Landing-page photo candidates (Step 2 of the home-hero task).
 *   npm run landing:candidates
 *
 * Reads the Drive folder LANDING_FOLDER_ID ("Festive 2025 with The FabricMane") at every depth (up to 10 levels,
 * following shortcuts), finds the 41 wanted photos (WANTED_NAMES in scripts/lib/landing.ts), and downloads ONLY those.
 * Each one gets a web preview (max 2400 px wide) uploaded to Cloudinary "fabricmane/landing-candidates/<name>"
 * (overwrite off, so a second run skips photos already there). Writes a contact sheet:
 *   reports/landing-candidates.html  (open it in a browser)
 *   reports/landing-candidates.md    (the same as a table)
 *   reports/landing-candidates.json  (read by scripts/landing-publish.ts)
 * Touches no database and no Look.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { uploadBuffer } from "./lib/cloudinary-buffer";
import { FOLDER_MIME, SHORTCUT_MIME, downloadFile, getFileInfo, listChildrenOfMany } from "./lib/drive";
import {
  CANDIDATES_JSON, CANDIDATE_FOLDER, WANTED_NAMES, errorText, makePreview, mapPool, orientationOf, readCandidates, wantedNameOf, withRetry,
  type Candidate,
} from "./lib/landing";

const MAX_DEPTH = 10;
const REPORT_DIR = path.resolve(process.cwd(), "reports");

interface FoundImage {
  id: string;
  name: string;
  size: number;
  folder: string;
  viaShortcut: boolean;
}

/** Every image below the root, listed level by level (one batched listing per level). Nothing is downloaded. */
async function walk(rootId: string, rootName: string): Promise<{ images: FoundImage[]; folders: number; deeper: number; shortcuts: number }> {
  const pathOf = new Map<string, string>([[rootId, rootName]]);
  const seenFolders = new Set<string>([rootId]);
  const images = new Map<string, FoundImage>(); // by Drive id: a file reached twice (directly and by a shortcut) counts once
  const imageShortcuts: { targetId: string; folder: string; name: string }[] = [];
  let frontier = [rootId];
  let folders = 0;
  let shortcuts = 0;

  for (let depth = 1; depth <= MAX_DEPTH && frontier.length > 0; depth++) {
    folders += frontier.length;
    const current = new Set(frontier);
    const next: string[] = [];
    const items = await listChildrenOfMany(frontier);
    for (const f of items) {
      const parent = f.parents?.find((p) => current.has(p));
      if (!parent) continue;
      const folder = pathOf.get(parent) ?? "";
      let id = f.id;
      let mime = f.mimeType;
      if (mime === SHORTCUT_MIME) {
        if (!f.shortcutDetails?.targetId) continue;
        shortcuts++;
        id = f.shortcutDetails.targetId;
        mime = f.shortcutDetails.targetMimeType ?? "";
        if (mime.startsWith("image/")) {
          imageShortcuts.push({ targetId: id, folder, name: f.name });
          continue;
        }
      }
      if (mime === FOLDER_MIME) {
        if (seenFolders.has(id)) continue;
        seenFolders.add(id);
        pathOf.set(id, `${folder}/${f.name}`);
        next.push(id);
      } else if (mime.startsWith("image/") && !images.has(id)) {
        images.set(id, { id, name: f.name, size: Number(f.size ?? 0), folder, viaShortcut: false });
      }
    }
    console.error(`  level ${depth}: ${current.size} folder(s), ${items.length} item(s)`);
    frontier = next;
  }

  // Shortcuts to single images: read the real file (name and size) so the match and "largest file" use the original.
  await mapPool(imageShortcuts, 4, async (s) => {
    if (images.has(s.targetId)) return;
    const info = await getFileInfo(s.targetId);
    images.set(s.targetId, { id: s.targetId, name: info.name || s.name, size: Number(info.size ?? 0), folder: s.folder, viaShortcut: true });
  });
  return { images: [...images.values()], folders, deeper: frontier.length, shortcuts };
}

const esc = (s: string | number) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const thumbUrl = (url: string) => url.replace("/upload/", "/upload/c_fill,w_480,h_300,q_auto,f_auto/");

function writeReports(list: Candidate[], notFound: string[], dupes: { name: string; kept: FoundImage; others: FoundImage[] }[]): string {
  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(CANDIDATES_JSON, JSON.stringify(list, null, 2) + "\n");

  const landscape = list.filter((c) => c.orientation === "LANDSCAPE").length;
  const portrait = list.length - landscape;
  const dupeText = dupes.map((d) => `${d.name}: kept ${d.kept.folder}/${d.kept.name} (${d.kept.size} bytes); not used: ${d.others.map((o) => `${o.folder}/${o.name} (${o.size} bytes)`).join("; ")}`);

  const cards = list
    .map(
      (c) => `<article class="card">
  <a href="${esc(c.url)}" target="_blank" rel="noopener"><img src="${esc(thumbUrl(c.url))}" width="480" height="300" loading="lazy" alt="${esc(c.name)}"></a>
  <div class="body">
    <h2>${esc(c.name)} <span class="badge ${c.orientation === "LANDSCAPE" ? "land" : "port"}">${c.orientation}</span></h2>
    <dl>
      <dt>File</dt><dd>${esc(c.fileName)}</dd>
      <dt>Size</dt><dd>${c.width} × ${c.height} px</dd>
      <dt>Drive id</dt><dd><code>${esc(c.driveId)}</code></dd>
      <dt>Folder</dt><dd>${esc(c.folder)}</dd>
    </dl>
    <a class="full" href="${esc(c.url)}" target="_blank" rel="noopener">Open full image</a>
  </div>
</article>`,
    )
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Landing-page photo candidates</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1a1a1a; background: #fff; }
  header { padding: 20px 16px 8px; max-width: 1400px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 1.4rem; }
  header p { margin: 4px 0; color: #444; }
  .grid { display: grid; gap: 16px; padding: 16px; max-width: 1400px; margin: 0 auto; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
  .card { border: 1px solid #e5e5e5; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; }
  .card img { display: block; width: 100%; height: auto; aspect-ratio: 480 / 300; object-fit: cover; background: #f3f3f3; }
  .body { padding: 10px 12px 12px; }
  h2 { margin: 0 0 6px; font-size: 1.05rem; display: flex; gap: 8px; align-items: center; }
  .badge { font-size: .7rem; letter-spacing: .04em; padding: 2px 6px; border-radius: 4px; font-weight: 600; }
  .land { background: #E32F2D; color: #fff; }
  .port { border: 1px solid #E32F2D; color: #E32F2D; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; margin: 0 0 8px; font-size: .82rem; }
  dt { color: #666; } dd { margin: 0; word-break: break-all; }
  a { color: #E32F2D; } a:focus-visible { outline: 2px solid #E32F2D; outline-offset: 2px; }
  .full { font-size: .85rem; font-weight: 600; }
</style>
</head>
<body>
<header>
  <h1>Landing-page photo candidates</h1>
  <p>Found ${list.length} of ${WANTED_NAMES.length} &middot; ${landscape} landscape, ${portrait} portrait (landscape first). The home hero is a wide banner: portrait photos will be cropped.</p>
  <p>Not found: ${notFound.length ? esc(notFound.join(", ")) : "none"}</p>
  ${dupeText.length ? `<p>Found more than once (largest file used): ${dupeText.map(esc).join("<br>")}</p>` : ""}
  <p>Reply with your picks in slide order, optionally with a category after =, e.g. <code>DSC_0490, DSC_0615=lace, DSC_1305</code></p>
</header>
<main class="grid">
${cards}
</main>
</body>
</html>
`;
  const htmlPath = path.join(REPORT_DIR, "landing-candidates.html");
  writeFileSync(htmlPath, html);

  const md = [
    "# Landing-page photo candidates",
    "",
    `Found ${list.length} of ${WANTED_NAMES.length}: ${landscape} landscape, ${portrait} portrait. Not found: ${notFound.length ? notFound.join(", ") : "none"}.`,
    ...(dupeText.length ? ["", "Found more than once (largest file used):", ...dupeText.map((t) => `- ${t}`)] : []),
    "",
    "| Name | Orientation | Size | Drive id | Folder | Full URL |",
    "|---|---|---|---|---|---|",
    ...list.map((c) => `| ${c.name} | ${c.orientation} | ${c.width}×${c.height} | ${c.driveId} | ${c.folder.replace(/\|/g, "\\|")} | ${c.url} |`),
    "",
  ].join("\n");
  writeFileSync(path.join(REPORT_DIR, "landing-candidates.md"), md);
  return htmlPath;
}

async function existsInCloudinary(publicId: string): Promise<boolean> {
  try {
    await cloudinary.api.resource(publicId);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const { LANDING_FOLDER_ID } = requireEnv(["LANDING_FOLDER_ID"]);
  configureCloudinary();
  const root = await getFileInfo(LANDING_FOLDER_ID);
  if (root.mimeType !== FOLDER_MIME) throw new Error(`"${root.name}" is not a folder`);
  console.error(`Reading "${root.name}" ...`);

  const { images, folders, deeper, shortcuts } = await walk(LANDING_FOLDER_ID, root.name);
  if (deeper > 0) console.warn(`WARNING: ${deeper} folder(s) sit deeper than ${MAX_DEPTH} levels and were not read.`);

  const byName = new Map<string, FoundImage[]>();
  let others = 0;
  for (const img of images) {
    const w = wantedNameOf(img.name);
    if (w) byName.set(w, [...(byName.get(w) ?? []), img]);
    else others++;
  }
  const notFound = WANTED_NAMES.filter((n) => !byName.has(n));
  const dupes: { name: string; kept: FoundImage; others: FoundImage[] }[] = [];
  const chosen: { name: string; img: FoundImage }[] = [];
  for (const name of WANTED_NAMES) {
    const found = (byName.get(name) ?? []).sort((a, b) => b.size - a.size);
    if (!found.length) continue;
    chosen.push({ name, img: found[0] });
    if (found.length > 1) dupes.push({ name, kept: found[0], others: found.slice(1) });
  }

  console.log(`\nFolders scanned: ${folders}${shortcuts ? ` (shortcuts followed: ${shortcuts})` : ""}`);
  console.log(`Image files seen: ${images.length}`);
  console.log(`Wanted names found: ${chosen.length} of ${WANTED_NAMES.length}`);
  console.log(`Wanted names not found: ${notFound.length ? notFound.join(", ") : "none"}`);
  console.log(`Found more than once: ${dupes.length ? "" : "none"}`);
  for (const d of dupes) {
    console.log(`  ${d.name}: kept ${d.kept.folder}/${d.kept.name} (${d.kept.size} bytes)`);
    for (const o of d.others) console.log(`    not used: ${o.folder}/${o.name} (${o.size} bytes)`);
  }
  console.log(`Other images (not on the list, not downloaded): ${others}\n`);

  const previous = new Map(readCandidates().map((c) => [c.name, c]));
  const failed: string[] = [];
  const results = await mapPool(chosen, 3, async ({ name, img }) => {
    const publicId = `${CANDIDATE_FOLDER}/${name}`;
    const prev = previous.get(name);
    if (prev && prev.driveId === img.id && (await existsInCloudinary(publicId))) {
      console.log(`  ${name}: already on Cloudinary, skipped`);
      return prev;
    }
    try {
      return await withRetry(async () => {
        const original = await downloadFile(img.id);
        const p = await makePreview(original);
        const res = await uploadBuffer(p.preview, name, 1, CANDIDATE_FOLDER);
        console.log(`  ${name}: ${p.width}×${p.height} uploaded${res.existing ? " (was already there)" : ""}`);
        const c: Candidate = {
          name, fileName: img.name, driveId: img.id, folder: img.folder, bytes: img.size || original.length,
          width: p.width, height: p.height, orientation: orientationOf(p.width, p.height), publicId: res.public_id, url: res.secure_url,
        };
        return c;
      });
    } catch (e) {
      failed.push(`${name}: ${errorText(e)}`);
      console.error(`  ${name}: FAILED ${errorText(e)}`);
      return null;
    }
  });

  const list = results
    .filter((c): c is Candidate => c !== null)
    .sort((a, b) => (a.orientation === b.orientation ? a.name.localeCompare(b.name) : a.orientation === "LANDSCAPE" ? -1 : 1));
  const htmlPath = writeReports(list, notFound, dupes);
  const landscape = list.filter((c) => c.orientation === "LANDSCAPE").length;
  console.log(`\nReady: ${list.length} of ${WANTED_NAMES.length} (${landscape} landscape, ${list.length - landscape} portrait)`);
  if (failed.length) {
    console.log(`Failed after 3 tries (run again to retry): ${failed.join(" | ")}`);
    process.exitCode = 1;
  }
  console.log(`Contact sheet: ${htmlPath}`);
}

main().catch((e) => {
  console.error(errorText(e));
  process.exit(1);
});
