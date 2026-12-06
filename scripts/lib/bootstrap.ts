/**
 * Shared by the one-off history import (plan-bootstrap.ts, bootstrap-import.ts). Reads the whole "2026" history folder
 * (DRIVE_BOOTSTRAP_FOLDER_ID), describes every photo from ALL the folder levels it sits in, and picks the weeks to import.
 * Read-only: it never writes anywhere.
 *
 * Rules (owner, 1-2 Dec 2026):
 *  - the 20 weeks are the newest 20 weeks that have at least one importable photo, counted back from Week 48;
 *  - folders with "edited" in the name (logo-branded copies and edited videos) are ignored completely;
 *  - videos, HEIC and other non-images are ignored; customer-photo folders are never imported;
 *  - a photo with no usable name is not imported (listed), unless includeUnnamed is on (then it waits as needs_review);
 *  - the same photo (same Drive md5) in two weeks is imported once, from the newest week;
 *  - a look-alike (the same photo saved again: recompressed, resized, re-posted) is also imported once, from the newest
 *    week (scripts/lib/phash.ts). This downloads the photos, so the only write is a signature cache in node_modules/.cache.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DEFAULT_MAX_BYTES } from "./config";
import { FOLDER_MIME, downloadFile, getFileInfo, listChildrenOfMany, type DriveFile } from "./drive";
import { CUSTOMER_WORDS } from "./driveTree";
import { describePath, type FileDescription } from "./folderName";
import { lookAlike, signatureOf, type Signature } from "./phash";

const SIGNATURE_CACHE = "node_modules/.cache/fabricmane-signatures.json";
const SIGNATURE_WORKERS = 6;

function loadSignatureCache(): Map<string, Signature> {
  try {
    return new Map(Object.entries(JSON.parse(readFileSync(SIGNATURE_CACHE, "utf8")) as Record<string, Signature>));
  } catch {
    return new Map();
  }
}

function saveSignatureCache(cache: Map<string, Signature>): void {
  try {
    mkdirSync(dirname(SIGNATURE_CACHE), { recursive: true });
    writeFileSync(SIGNATURE_CACHE, JSON.stringify(Object.fromEntries(cache)));
  } catch {
    // a cache is only a speed-up
  }
}

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const WEEK = /^week\s*0?(\d+)\b/i; // same rule as the weekly sync: "Week 33 (Aug 10-16)" is week 33
const DAY_ONLY = /^(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?$/i;

export interface PlanOptions {
  rootId: string;
  start: number; // newest week to consider (48)
  count: number; // how many weeks to import (20)
  includeUnnamed: boolean;
  skipWeeks?: number[]; // weeks the owner chose to leave out (default: DEFAULT_SKIP_WEEKS)
  lookAlikes?: boolean; // drop look-alike copies of a photo already kept (default: on when the Drive API can download)
}

/** Week 26 only holds 2 usable photos: left out on the owner's word (4 Dec 2026), so an older week takes its place. */
export const DEFAULT_SKIP_WEEKS = [26];

export interface PlanItem {
  week: number;
  id: string; // Drive file id
  name: string; // Drive file name
  md5: string;
  size: number;
  path: string[]; // folders below the week folder
  desc: FileDescription;
  oversize: boolean; // over Cloudinary's 10 MB limit: shrunk before upload (scripts/lib/shrink.ts)
  kind: "ok" | "review"; // review = no name or an unclear price: imported (only with includeUnnamed) as needs_review
  inheritedFrom?: string; // the same photo sits in a named folder elsewhere: its details were used
}

export interface Excluded {
  week: number;
  where: string;
  reason: "unnamed" | "customer" | "promo" | "duplicate" | "too-large";
  of?: string; // duplicates: the kept folder that already holds the same photo ("Week W/path")
  lookAlike?: boolean; // duplicates: the same picture saved again (different file), not an identical file
}

export interface Plan {
  rootName: string;
  chosen: number[]; // newest first
  skippedWeeks: { week: number; reason: string }[];
  noFolder: number[];
  items: PlanItem[]; // import order: OLDEST week first
  excluded: Excluded[];
  ignored: { editedImages: number; editedVideos: number; videos: number; unsupported: string[] };
  folders: { week: number; path: string; photos: number; result: string }[]; // every folder with importable photos
}

interface Node {
  id: string;
  name: string;
  mime: string;
  md5: string;
  size: number;
}

const isEditedPath = (p: string[]) => p.some((x) => /edited/i.test(x));
// Posts that are adverts or model photos, not stock: "Wear Fabrics with a Difference", "Our Model today ... tag ... on instagram".
const PROMO_WORDS = /\b(?:our model|model today|on instagram|we offer|shop with us|wear fabrics|follow us|dm us|personali[sz]ed services)\b/i;
const isPromoPath = (p: string[]) => p.some((x) => PROMO_WORDS.test(x));
const isCustomerPath = (p: string[]) => p.some((x) => !DAY_ONLY.test(x.trim()) && CUSTOMER_WORDS.test(x));

export const describeShort = (d: FileDescription) =>
  `${d.name || "(no name)"} | ${d.price != null ? `N${d.price.toLocaleString("en-US")} ${d.priceUnit ?? ""}`.trim() : "Enquire for Price"} | ${d.category || "no category"}${d.flags.length ? ` | ${d.flags.join(",")}` : ""}`;

/** The Drive calls the plan needs; a test can pass a fake instead of the real Drive. */
export interface DriveApi {
  getFileInfo: (id: string) => Promise<{ id: string; name: string; mimeType: string }>;
  listChildrenOfMany: (ids: string[]) => Promise<DriveFile[]>;
  downloadFile?: (id: string) => Promise<Buffer>; // needed for the look-alike check
}

export async function buildPlan(opts: PlanOptions, drive: DriveApi = { getFileInfo, listChildrenOfMany, downloadFile }): Promise<Plan> {
  const download = drive.downloadFile;
  const useLookAlikes = (opts.lookAlikes ?? true) && download !== undefined;
  const sigCache = useLookAlikes ? loadSignatureCache() : new Map<string, Signature>();
  const kept: { sig: Signature; md5: string; where: string }[] = []; // signatures of every photo kept so far

  const info = await drive.getFileInfo(opts.rootId);
  if (info.mimeType !== FOLDER_MIME) throw new Error(`"${info.name}" is not a folder`);
  console.error(`Reading "${info.name}" ...`);

  const top = await drive.listChildrenOfMany([opts.rootId]);
  const weekIds = new Map<number, string[]>(); // a week number can have more than one folder
  for (const f of top) {
    const m = WEEK.exec(f.name.trim());
    if (m && f.mimeType === FOLDER_MIME) weekIds.set(Number(m[1]), [...(weekIds.get(Number(m[1])) ?? []), f.id]);
  }

  const nodes = new Map<string, Node>();
  const kids = new Map<string, string[]>();
  let frontier = [...weekIds.values()].flat();
  for (let depth = 0; frontier.length > 0 && depth < 7; depth++) {
    const files = await drive.listChildrenOfMany(frontier);
    const wanted = new Set(frontier);
    const next: string[] = [];
    for (const f of files) {
      const parent = f.parents?.find((id) => wanted.has(id)) ?? "";
      if (!parent || nodes.has(f.id)) continue;
      nodes.set(f.id, { id: f.id, name: f.name, mime: f.mimeType, md5: f.md5Checksum ?? "", size: Number(f.size ?? 0) });
      kids.set(parent, [...(kids.get(parent) ?? []), f.id]);
      if (f.mimeType === FOLDER_MIME) next.push(f.id);
    }
    console.error(`  level ${depth + 1}: ${files.length} item(s)`);
    frontier = next;
  }

  // ---- every photo of every week, described ----
  interface Raw {
    week: number;
    node: Node;
    path: string[];
    desc: FileDescription;
    edited: boolean;
    customer: boolean;
    promo: boolean;
  }
  const raws: Raw[] = [];
  const videoRows: { week: number; edited: boolean }[] = [];
  const unsupportedRows: { week: number; text: string }[] = [];
  const walk = (folderId: string, week: number, path: string[]) => {
    const edited = isEditedPath(path);
    const customer = isCustomerPath(path);
    const promo = isPromoPath(path);
    const desc = describePath(path);
    for (const id of kids.get(folderId) ?? []) {
      const n = nodes.get(id) as Node;
      if (n.mime === FOLDER_MIME) continue;
      if (IMAGE_MIMES.has(n.mime)) raws.push({ week, node: n, path, desc, edited, customer, promo });
      else if (n.mime.startsWith("video/")) videoRows.push({ week, edited });
      else if (!/\.ds_store$|^thumbs\.db$|^desktop\.ini$/i.test(n.name)) {
        unsupportedRows.push({ week, text: `Week ${week}/${[...path, n.name].join("/")} (${n.mime})` });
      }
    }
    for (const id of kids.get(folderId) ?? []) {
      const n = nodes.get(id) as Node;
      if (n.mime === FOLDER_MIME) walk(n.id, week, [...path, n.name]);
    }
  };
  for (const [w, ids] of weekIds) for (const id of ids) walk(id, w, []);

  // ---- the same photo already sits in a NAMED folder somewhere else? Then its name and price can be used. ----
  const namedByMd5 = new Map<string, Raw>();
  for (const r of raws) {
    if (r.edited || r.customer || r.promo || !r.desc.name || !r.node.md5) continue;
    const old = namedByMd5.get(r.node.md5);
    if (!old || r.week > old.week) namedByMd5.set(r.node.md5, r);
  }

  const items: PlanItem[] = [];
  const excluded: Excluded[] = [];
  const chosen: number[] = [];
  const skippedWeeks: { week: number; reason: string }[] = [];
  const noFolder: number[] = [];
  const seenMd5 = new Map<string, string>(); // md5 -> where the kept copy is
  const folderRows = new Map<string, { week: number; path: string; photos: number; result: string }>();

  const skip = new Set(opts.skipWeeks ?? DEFAULT_SKIP_WEEKS);
  for (let w = opts.start; w >= 1 && chosen.length < opts.count; w--) {
    if (skip.has(w)) {
      skippedWeeks.push({ week: w, reason: "left out by the owner" });
      continue;
    }
    if (!weekIds.has(w)) {
      noFolder.push(w);
      continue;
    }
    const weekItems: PlanItem[] = [];
    const weekExcluded: Excluded[] = [];
    for (const r of raws.filter((x) => x.week === w && !x.edited)) {
      const where = [...r.path, r.node.name].join("/");
      if (r.customer) {
        weekExcluded.push({ week: w, where, reason: "customer" });
        continue;
      }
      if (r.promo) {
        weekExcluded.push({ week: w, where, reason: "promo" });
        continue;
      }
      let desc = r.desc;
      let inheritedFrom: string | undefined;
      if (!desc.name && r.node.md5) {
        const twin = namedByMd5.get(r.node.md5);
        if (twin && twin.node.id !== r.node.id) {
          desc = twin.desc;
          inheritedFrom = `Week ${twin.week}/${twin.path.join("/")}`;
        }
      }
      const unclear = desc.flags.some((f) => f === "price-check" || f === "yard-count-missing");
      const kind: "ok" | "review" = desc.name && !unclear ? "ok" : "review";
      if (kind === "review" && !desc.name && !opts.includeUnnamed) {
        weekExcluded.push({ week: w, where, reason: "unnamed" });
        continue;
      }
      if (r.node.md5 && seenMd5.has(r.node.md5)) {
        weekExcluded.push({ week: w, where, reason: "duplicate", of: seenMd5.get(r.node.md5) });
        continue;
      }
      weekItems.push({ week: w, id: r.node.id, name: r.node.name, md5: r.node.md5, size: r.node.size, path: r.path, desc, kind, inheritedFrom, oversize: r.node.size > DEFAULT_MAX_BYTES });
    }
    if (useLookAlikes && download && weekItems.length > 0) {
      console.error(`Week ${w}: comparing ${weekItems.length} photo(s) by look ...`);
      const sigs = new Array<Signature | null>(weekItems.length).fill(null);
      let cursor = 0;
      await Promise.all(
        Array.from({ length: SIGNATURE_WORKERS }, async () => {
          while (cursor < weekItems.length) {
            const i = cursor++;
            const it = weekItems[i];
            const key = `${it.id}:${it.md5}`;
            try {
              let sig = sigCache.get(key);
              if (!sig) {
                sig = await signatureOf(await download(it.id));
                sigCache.set(key, sig);
              }
              sigs[i] = sig;
            } catch (err) {
              console.error(`  could not compare Week ${w}/${[...it.path, it.name].join("/")} (kept): ${err instanceof Error ? err.message : String(err)}`);
            }
          }
        }),
      );
      // Compared in folder order, so the first copy inside a week is the one kept.
      const stay: PlanItem[] = [];
      weekItems.forEach((it, i) => {
        const sig = sigs[i];
        const here = `Week ${w}/${it.path.join("/")}`;
        if (!sig) return void stay.push(it);
        const twin = kept.find((k) => lookAlike(k.sig, sig));
        if (twin) {
          const identical = !!it.md5 && it.md5 === twin.md5;
          weekExcluded.push({ week: w, where: [...it.path, it.name].join("/"), reason: "duplicate", of: twin.where, lookAlike: !identical });
          return;
        }
        kept.push({ sig, md5: it.md5, where: here });
        stay.push(it);
      });
      weekItems.splice(0, weekItems.length, ...stay);
    }
    if (weekItems.length === 0) {
      skippedWeeks.push({ week: w, reason: raws.some((x) => x.week === w && !x.edited) ? "no importable photo (all unnamed, customer or duplicate)" : "no photos" });
      continue;
    }
    for (const it of weekItems) if (it.md5) seenMd5.set(it.md5, `Week ${it.week}/${it.path.join("/")}`);
    chosen.push(w);
    items.push(...weekItems);
    excluded.push(...weekExcluded);
    for (const it of weekItems) {
      const key = `${w}|${it.path.join("/")}`;
      const row = folderRows.get(key) ?? { week: w, path: it.path.join("/") || "(loose in week folder)", photos: 0, result: describeShort(it.desc) + (it.inheritedFrom ? ` [copy of ${it.inheritedFrom}]` : "") };
      row.photos++;
      folderRows.set(key, row);
    }
  }

  if (useLookAlikes) saveSignatureCache(sigCache);

  // Ignored files are only counted for the chosen weeks, so the report talks about what is actually in the window.
  const chosenSet = new Set(chosen);
  const ignored = {
    editedImages: raws.filter((r) => r.edited && chosenSet.has(r.week)).length,
    editedVideos: videoRows.filter((v) => v.edited && chosenSet.has(v.week)).length,
    videos: videoRows.filter((v) => !v.edited && chosenSet.has(v.week)).length,
    unsupported: unsupportedRows.filter((u) => chosenSet.has(u.week)).map((u) => u.text),
  };

  return {
    rootName: info.name,
    chosen,
    skippedWeeks,
    noFolder,
    items: items.sort((a, b) => a.week - b.week),
    excluded,
    ignored,
    folders: [...folderRows.values()].sort((a, b) => b.week - a.week || a.path.localeCompare(b.path)),
  };
}
