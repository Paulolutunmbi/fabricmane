import { FOLDER_MIME } from "./drive";
import { describePath } from "./folderName";

/** Read-only analysis of a Drive tree (used by scripts/inspect-drive.ts). Pure: no network, so it can be tested. */
export interface TreeNode {
  id: string;
  name: string;
  mimeType: string;
  parent: string;
  size: number;
  kids: string[];
}

const IMAGE_OK = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]); // what the importer accepts
const HEIC = new Set(["image/heic", "image/heif"]);
const JUNK = /\.DS_Store$|^Thumbs\.db$|^desktop\.ini$/i;
const WEEK = /^week\s*0?(\d+)\b/i;
const DAY_FOLDER = /^(mon(day)?|tue(s|sday)?|wed(nesday)?|thu(r|rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?)$/i;
/** Folder names that probably hold customer pictures (testimonials), not stock. The report lists every folder that matches. */
export const CUSTOMER_WORDS = /customer|testimonial|review|feedback|client|buyer|received|delivery|unboxing|\bwearing\b/i;

interface Img {
  node: TreeNode;
  path: string[]; // folder names below the week folder
}
interface WeekStats {
  number: number;
  folderName: string;
  images: Img[];
  usable: Img[]; // images not inside a customer-looking folder
  videos: number;
  heic: string[];
  junk: number;
  other: string[];
  bytes: number;
}

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(0)} MB`;
const isCustomerPath = (path: string[]) => path.some((seg) => !DAY_FOLDER.test(seg) && CUSTOMER_WORDS.test(seg));

export function analyseTree(nodes: Map<string, TreeNode>, rootId: string, opts: { start: number; wanted: number; treeWeek?: number }): string[] {
  const out: string[] = [];
  const p = (s = "") => out.push(s);
  const root = nodes.get(rootId);
  if (!root) throw new Error("Root folder missing from the tree");
  const kids = (n: TreeNode) => n.kids.map((id) => nodes.get(id) as TreeNode).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  // ---- weeks ----
  const weekFolders = new Map<number, TreeNode[]>();
  const notWeeks: TreeNode[] = [];
  for (const k of kids(root)) {
    const n = Number(WEEK.exec(k.name)?.[1]);
    if (k.mimeType === FOLDER_MIME && n > 0) weekFolders.set(n, [...(weekFolders.get(n) ?? []), k]);
    else notWeeks.push(k);
  }

  const stats = new Map<number, WeekStats>();
  for (const [number, folders] of weekFolders) {
    const st: WeekStats = { number, folderName: folders.map((f) => f.name).join(" + "), images: [], usable: [], videos: 0, heic: [], junk: 0, other: [], bytes: 0 };
    const visit = (n: TreeNode, path: string[]) => {
      for (const k of kids(n)) {
        if (k.mimeType === FOLDER_MIME) visit(k, [...path, k.name]);
        else if (IMAGE_OK.has(k.mimeType)) {
          st.images.push({ node: k, path });
          if (!isCustomerPath(path)) {
            st.usable.push({ node: k, path });
            st.bytes += k.size;
          }
        } else if (k.mimeType.startsWith("video/")) st.videos++;
        else if (HEIC.has(k.mimeType)) st.heic.push([...path, k.name].join("/"));
        else if (JUNK.test(k.name)) st.junk++;
        else st.other.push(`${[...path, k.name].join("/")} (${k.mimeType})`);
      }
    };
    for (const f of folders) visit(f, []);
    stats.set(number, st);
  }

  const numbers = [...stats.keys()].sort((a, b) => b - a);
  p(`FOLDER: "${root.name}"  id=${root.id}`);
  p(`Week folders found: ${numbers.length}${numbers.length ? ` (Week ${numbers[numbers.length - 1]} to Week ${numbers[0]})` : ""}`);
  const dupes = [...weekFolders].filter(([, f]) => f.length > 1).map(([n]) => n);
  if (dupes.length) p(`!! More than one folder for week number(s): ${dupes.join(", ")}`);
  if (notWeeks.length) {
    p(`Other items in the root (not Week folders): ${notWeeks.map((k) => `${k.name}${k.mimeType === FOLDER_MIME ? "/" : ""}`).join(", ")}`);
  }

  // ---- per week table ----
  p("\n=== PER WEEK (newest first) ===");
  p("week | photos (usable) | videos ignored | HEIC | other | usable size");
  for (const n of numbers) {
    const s = stats.get(n) as WeekStats;
    p(`${String(n).padStart(4)} | ${String(s.images.length).padStart(4)} (${s.usable.length}) | ${s.videos} | ${s.heic.length} | ${s.other.length + s.junk} | ${mb(s.bytes)}`);
  }

  // ---- which 20 weeks ----
  const chosen: number[] = [];
  const skipped: string[] = [];
  const noFolder: number[] = [];
  for (let w = opts.start; w >= 1 && chosen.length < opts.wanted; w--) {
    const s = stats.get(w);
    if (!s) noFolder.push(w);
    else if (s.usable.length === 0) skipped.push(`${w} (no usable photos)`);
    else chosen.push(w);
  }
  const chosenStats = chosen.map((w) => stats.get(w) as WeekStats);
  const totalPhotos = chosenStats.reduce((a, s) => a + s.usable.length, 0);
  const totalBytes = chosenStats.reduce((a, s) => a + s.bytes, 0);
  p(`\n=== PREVIEW: the ${opts.wanted} weeks that would be imported (starting at Week ${opts.start}, going back) ===`);
  p(`Chosen (${chosen.length}): ${chosen.map((w) => `${w}(${stats.get(w)?.usable.length})`).join(", ") || "none"}`);
  p(`Skipped on the way (empty weeks): ${skipped.join(", ") || "none"}`);
  if (noFolder.length) p(`Week numbers with no folder at all: ${noFolder.length > 12 ? `${noFolder[0]} down to ${noFolder[noFolder.length - 1]} (${noFolder.length} numbers)` : noFolder.join(", ")}`);
  if (chosen.length < opts.wanted) p(`!! Only ${chosen.length} usable weeks exist before Week ${opts.start + 1}.`);
  p(`Photos in the chosen weeks: ${totalPhotos}   Total size: ${mb(totalBytes)}`);

  // ---- names, prices, sections (what the parser makes of the folder names) ----
  type Group = { week: number; path: string[]; photos: number };
  const groups = new Map<string, Group>();
  for (const s of chosenStats) {
    for (const img of s.usable) {
      const key = `${s.number}|${img.path.join("/")}`;
      const g = groups.get(key) ?? { week: s.number, path: img.path, photos: 0 };
      g.photos++;
      groups.set(key, g);
    }
  }
  const unnamed: string[] = [];
  const unclear: string[] = [];
  const noPrice: string[] = [];
  const categories = new Map<string, number>();
  let withPrice = 0;
  let unnamedPhotos = 0;
  for (const g of groups.values()) {
    const rel = DAY_FOLDER.test(g.path[0] ?? "") ? g.path.slice(1) : g.path;
    const d = describePath(rel);
    const label = `Week ${g.week}/${g.path.join("/") || "(loose in week folder)"} [${g.photos} photo(s)]`;
    if (d.name === "") {
      unnamed.push(label);
      unnamedPhotos += g.photos;
      continue;
    }
    categories.set(d.category || "(no section found)", (categories.get(d.category || "(no section found)") ?? 0) + g.photos);
    if (d.flags.includes("price-check") || d.flags.includes("yard-count-missing")) unclear.push(`${label} => ${d.name}  flags=${d.flags.join(",")}`);
    else if (d.price == null) noPrice.push(`${label} => ${d.name}`);
    else withPrice++;
  }
  p("\n=== WHAT THE FOLDER NAMES GIVE (chosen weeks only) ===");
  p(`Folders holding photos: ${groups.size}`);
  p(`  named + clear price : ${withPrice}`);
  p(`  named, no price     : ${noPrice.length}  (would show Enquire for Price)`);
  p(`  unclear price       : ${unclear.length}  (would need review)`);
  p(`  NO usable name      : ${unnamed.length} folders = ${unnamedPhotos} photos (would be skipped and listed)`);
  p("Photos per section: " + ([...categories].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}=${n}`).join(", ") || "none"));

  const list = (title: string, items: string[], max: number) => {
    if (!items.length) return;
    p(`\n--- ${title} (${items.length}${items.length > max ? `, first ${max}` : ""}) ---`);
    for (const x of items.slice(0, max)) p("  " + x);
  };
  list("Folders with NO usable name", unnamed, 30);
  list("Folders with an UNCLEAR price", unclear, 20);
  list("Named folders with NO price", noPrice, 15);

  // ---- customer-looking folders (all weeks) ----
  const customer = new Map<string, number>();
  for (const s of stats.values()) {
    for (const img of s.images) {
      if (isCustomerPath(img.path)) customer.set(`Week ${s.number}/${img.path.join("/")}`, (customer.get(`Week ${s.number}/${img.path.join("/")}`) ?? 0) + 1);
    }
  }
  p(`\n=== FOLDERS THAT LOOK LIKE CUSTOMER PHOTOS (excluded from the counts above): ${customer.size} ===`);
  for (const [k, n] of [...customer].slice(0, 40)) p(`  ${k}  [${n} photo(s)]`);
  if (customer.size === 0) p("  none found by name. Tell me how customer photos are marked in this Drive.");

  // ---- unsupported / ignored files (all weeks) ----
  const heic = [...stats.values()].flatMap((s) => s.heic.map((h) => `Week ${s.number}/${h}`));
  const other = [...stats.values()].flatMap((s) => s.other.map((o) => `Week ${s.number}/${o}`));
  list("HEIC photos (NOT importable yet)", heic, 20);
  list("Other ignored files", other, 20);
  const videos = [...stats.values()].reduce((a, s) => a + s.videos, 0);
  p(`\nVideos ignored in total: ${videos}`);

  // ---- tree sample ----
  const treeWeek = opts.treeWeek ?? chosen[0];
  const tw = treeWeek ? weekFolders.get(treeWeek)?.[0] : undefined;
  if (tw) {
    p(`\n=== FOLDER TREE OF WEEK ${treeWeek} (photo counts per folder) ===`);
    const count = (n: TreeNode): number => n.kids.reduce((a, id) => {
      const k = nodes.get(id) as TreeNode;
      return a + (k.mimeType === FOLDER_MIME ? count(k) : IMAGE_OK.has(k.mimeType) ? 1 : 0);
    }, 0);
    const show = (n: TreeNode, depth: number) => {
      const folders = kids(n).filter((k) => k.mimeType === FOLDER_MIME);
      for (const f of folders.slice(0, 12)) {
        p(`${"  ".repeat(depth)}${f.name}/  [${count(f)}]`);
        if (depth < 3) show(f, depth + 1);
      }
      if (folders.length > 12) p(`${"  ".repeat(depth)}... +${folders.length - 12} more folders`);
    };
    show(tw, 1);
  }
  return out;
}
