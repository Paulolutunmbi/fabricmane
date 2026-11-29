/**
 * TypeScript port of the folder-name parser in parse-fabric-names.js, so the Drive sync reads names, prices and
 * price bases EXACTLY the way the original import did ("Thur_Lace N156k-5 yards", "Sat_Wax_N60k", ...).
 * parse-fabric-names.js is a one-off CLI script and cannot be imported, so the logic is copied here.
 * Keep the two in step if you change the rules.
 */
import { CATEGORY_RULES, categoryOf } from "../../src/lib/taxonomy";
import { suggestCategory } from "./hints";

export interface ParsedFolder {
  generic: boolean;
  fabric: string | null;
  price: number | null;
  priceUnit: string | null;
  priceRaw: string | null;
  priceFrom: boolean;
  flags: string[];
  notes: string[];
}

/** Same default as the original import: a price with no unit means 5 yards. */
const DEFAULT_UNIT = "5yards";

/** Fix a folder by hand. Key = folder name. (The old OVERRIDES stay in parse-fabric-names.js, they were for old folders.) */
const OVERRIDES: Record<string, Partial<Pick<ParsedFolder, "price" | "priceUnit">>> = {};

const WRAPPER = /-\d{8}T\d{6}Z-\d+-\d+$/i; // Google Drive zip ending (harmless for normal Drive folders)
const DAY = /^(?:mon|tues?|wed|thur?s?|fri|sat|sun)(?:[_\s-]+|$)/i; // Mon_, Thur_, "thur ", Fri_ ...
const YARD = "yards?|yrds?|yrads?|yds?";
const PRICE_RE = new RegExp(
  "((?:price\\s+)?(?:starts?|starting)\\s+(?:at|from)\\s+)?" + // 1 "starting at"
    "(?:₦|NGN|N)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k)?(?:\\s*(?:one|only))?" + // 2 number, 3 k
    "\\s*(per|for|/|-)?\\s*(\\d+)?\\s*(" +
    YARD +
    "|sets?|pieces?|pcs?)(?![a-z])", // 4 sep, 5 count, 6 unit
  "gi",
);
const BARE_PRICE = /^(?:₦|NGN|N)?\s*(\d{1,3}(?:,\d{3})+|\d+\s*k|\d{5,})$/i; // "N143,000", "N60k"
const NOISE = /make into video|give\s*away|\bonly\b|no need to state price/i;

const baseName = (raw: string) => raw.replace(WRAPPER, "").replace(/[_\s\u00a0]+$/, "").trim();
const tidy = (s: string) =>
  s.replace(/[\u00a0\u200b]/g, " ").replace(/\s+/g, " ").replace(/^[\s,.\-–_]+|[\s,.\-–_]+$/g, "");

function normalise(raw: string): string {
  let s = raw.replace(WRAPPER, "").replace(/[\u00a0\u200b]/g, " ").trim();
  s = s.replace(DAY, "").replace(/(\w)_s\b/g, "$1's"); // Mon_ removed, Men_s -> Men's
  return s.trim();
}

const isGeneric = (s: string) =>
  !s ||
  /^(?:\d+\s*)?(?:yards?|yrds?|yrads?|yds?)$/i.test(s) || // "5yards", "5 yard", "Yard", "5yrds"
  /^drive[-\s]?download$/i.test(s) ||
  /^edited$/i.test(s) ||
  /^too\s*long\s*\d*$/i.test(s);

const GENERIC: ParsedFolder = { generic: true, fabric: null, price: null, priceUnit: null, priceRaw: null, priceFrom: false, flags: [], notes: [] };

export function parseFolder(raw: string): ParsedFolder {
  let s = normalise(raw);
  if (isGeneric(s)) return { ...GENERIC };

  const out: ParsedFolder = { generic: false, fabric: null, price: null, priceUnit: null, priceRaw: null, priceFrom: false, flags: [], notes: [] };

  for (const m of s.matchAll(PRICE_RE)) {
    const unit = m[6].toLowerCase();
    const isYard = unit.startsWith("y");
    const sep = (m[4] || "").toLowerCase();
    const digits = m[2].replace(/\D/g, "").length;
    if (!isYard && sep !== "per") continue; // "2 Piece" in a name is not a price
    if (!m[3] && digits < 2) continue; // single digit without k is not a price
    const value = parseFloat(m[2].replace(/,/g, "")) * (m[3] ? 1000 : 1);

    if (isYard) {
      const count = m[5] ? Number(m[5]) : null;
      if (count) out.priceUnit = count === 1 ? "yard" : `${count}yards`;
      else if (sep === "per") out.priceUnit = "yard";
      else out.flags.push("yard-count-missing");
    } else out.priceUnit = unit.startsWith("set") ? "set" : "piece";

    out.priceRaw = m[0].trim();
    out.priceFrom = !!m[1];
    if (!m[3] && value < 1000) out.flags.push("price-check"); // "N156-5 yards": 156 or 156k? do not guess
    else out.price = value;
    const at = m.index ?? 0;
    s = s.slice(0, at) + " " + s.slice(at + m[0].length);
    break;
  }

  const segs = s.split("_").map(tidy).filter(Boolean);

  if (out.price == null && !out.priceRaw) {
    // "N143,000" with no unit
    const i = segs.findIndex((x) => BARE_PRICE.test(x));
    if (i >= 0) {
      const b = (segs[i].match(BARE_PRICE) as RegExpMatchArray)[1].replace(/,/g, "");
      out.price = /k$/i.test(b) ? parseFloat(b) * 1000 : Number(b);
      out.priceRaw = segs[i];
      segs.splice(i, 1);
    }
  }

  for (const x of segs.filter((x) => NOISE.test(x))) {
    out.notes.push(x);
    if (/give\s*away|\bonly\b/i.test(x)) out.flags.push("promo");
    if (/no need to state price/i.test(x)) out.flags.push("no-price-stated");
  }
  out.fabric = tidy(segs.filter((x) => !NOISE.test(x)).join(" ")) || null;
  if (!out.fabric) return { ...GENERIC };

  out.flags = [...new Set(out.flags)];
  if (out.price != null && !out.priceUnit && !out.flags.includes("yard-count-missing")) out.priceUnit = DEFAULT_UNIT;
  const ov = OVERRIDES[baseName(raw)];
  if (ov) {
    Object.assign(out, ov);
    if ("price" in ov) out.flags = out.flags.filter((f) => f !== "price-check");
    if ("priceUnit" in ov) out.flags = out.flags.filter((f) => f !== "yard-count-missing");
  }
  return out;
}

export interface FileDescription {
  name: string; // "" when no usable name => the record stays "needs_review"
  price: number | null;
  priceUnit: string | null;
  flags: string[];
  category: string; // slug, "" when unknown
  suggestedCategory: string; // label, "" when unknown
  folder: string; // folder path below the day folder
}

const sameWords = (a: string, b: string) => a.toLowerCase().replace(/[^a-z]/g, "") === b.toLowerCase().replace(/[^a-z]/g, "");

/**
 * Describes one photo from the folders it sits in (below the day folder), nearest folder first:
 *  - name/price/unit come from the deepest folder that is not generic ("Edited", "5yards" are skipped), like the old import;
 *  - the category comes from the nearest folder that holds a known material word (a section folder such as "Lace"
 *    works, and so does a product name containing "lace"); the section folder does not have to exist.
 * A folder that is only a category name ("Lace") is never used as a fabric name: the photo stays unnamed for review.
 */
export function describePath(pathNames: string[]): FileDescription {
  let parsed: ParsedFolder | null = null;
  for (let i = pathNames.length - 1; i >= 0; i--) {
    const p = parseFolder(pathNames[i]);
    if (!p.generic) {
      parsed = p;
      break;
    }
  }
  let name = parsed?.fabric ?? "";
  const flags = [...(parsed?.flags ?? [])];
  if (name && CATEGORY_RULES.some((r) => sameWords(r.label, name) || sameWords(r.slug, name))) {
    name = "";
    flags.push("name-is-category");
  }

  const label = suggestCategory([...pathNames, "photo.jpg"].join("/"));
  const slug = (label && CATEGORY_RULES.find((r) => r.label === label)?.slug) || categoryOf(name) || "";
  return {
    name,
    price: name ? (parsed?.price ?? null) : null,
    priceUnit: name && parsed?.price != null ? (parsed?.priceUnit ?? null) : null,
    flags,
    category: slug,
    suggestedCategory: label,
    folder: pathNames.join("/"),
  };
}
