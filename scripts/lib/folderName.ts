/**
 * TypeScript port of the folder-name parser in parse-fabric-names.js, so the Drive sync reads names, prices and
 * price bases EXACTLY the way the original import did ("Thur_Lace N156k-5 yards", "Sat_Wax_N60k", ...).
 * parse-fabric-names.js is a one-off CLI script and cannot be imported, so the logic is copied here.
 * Keep the two in step if you change the rules.
 *
 * Changes of 2 Dec 2026 (history import): full weekday names (Monday, Sundays) count as day folders, "Edited ..."
 * folders are generic, "please remove ... logo" notes are dropped from names, "N9.99k/Yard" means per yard, a trailing
 * "from" is removed from names, and describePath() now gathers name, price, unit and category from ALL the folder
 * levels (folder, sub-folder, sub-sub-folder), not only from the deepest named one.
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
  /** true when the unit was written in the folder name ("5yards"); false for the 5-yard default or an unknown unit. */
  unitExplicit: boolean;
  flags: string[];
  notes: string[];
}

/** Same default as the original import: a price with no unit means 5 yards. */
const DEFAULT_UNIT = "5yards";

/** Fix a folder by hand. Key = folder name. (The old OVERRIDES stay in parse-fabric-names.js, they were for old folders.) */
const OVERRIDES: Record<string, Partial<Pick<ParsedFolder, "price" | "priceUnit">>> = {
  // Owner confirmed 2 Dec 2026: "99/5yards" means N99,000 for 5 yards.
  "Fri_ Timeless Embroidered Lace 99/5yards": { price: 99000, priceUnit: "5yards" },
  // Owner confirmed 4 Dec 2026: "N156/5 yards" means N156,000 for 5 yards.
  "Thur_Etherelle Bloom Lace N156/5 yards": { price: 156000, priceUnit: "5yards" },
};

const WRAPPER = /-\d{8}T\d{6}Z-\d+-\d+$/i; // Google Drive zip ending (harmless for normal Drive folders)
// Mon_, Thur_, "thur ", Fri_ ... and the full names Monday, Tuesday, Sundays ...
const DAY = /^(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?(?:[_\s-]+|$)/i;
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
// "please remove VLISCO logo" is a note to the photo editor, not part of the name.
const NOISE = /make into video|give\s*away|\bonly\b|no need to state price|please\s+remove/i;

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
  /^edited\b/i.test(s) || // "Edited", "Edited images_videos"
  /^too\s*long\s*\d*$/i.test(s);

const GENERIC: ParsedFolder = {
  generic: true, fabric: null, price: null, priceUnit: null, priceRaw: null, priceFrom: false, unitExplicit: false, flags: [], notes: [],
};

export function parseFolder(raw: string): ParsedFolder {
  let s = normalise(raw);
  if (isGeneric(s)) {
    // "5yards" alone still tells the unit of a price written in a folder above it.
    const m = /^(\d+)\s*(?:yards?|yrds?|yrads?|yds?)$/i.exec(s);
    if (!m) return { ...GENERIC, flags: [], notes: [] };
    return { ...GENERIC, flags: [], notes: [], priceUnit: Number(m[1]) === 1 ? "yard" : `${Number(m[1])}yards`, unitExplicit: true };
  }

  const out: ParsedFolder = { generic: false, fabric: null, price: null, priceUnit: null, priceRaw: null, priceFrom: false, unitExplicit: false, flags: [], notes: [] };

  for (const m of s.matchAll(PRICE_RE)) {
    const unit = m[6].toLowerCase();
    const isYard = unit.startsWith("y");
    const sep = (m[4] || "").toLowerCase();
    const digits = m[2].replace(/\D/g, "").length;
    if (!isYard && sep !== "per") continue; // "2 Piece" in a name is not a price
    if (!m[3] && digits < 2) continue; // single digit without k is not a price
    const value = Math.round(parseFloat(m[2].replace(/,/g, "")) * (m[3] ? 1000 : 1));

    if (isYard) {
      const count = m[5] ? Number(m[5]) : null;
      if (count) {
        out.priceUnit = count === 1 ? "yard" : `${count}yards`;
        out.unitExplicit = true;
      } else if (sep === "per" || sep === "/") {
        out.priceUnit = "yard"; // "per yard", "N9.99k/Yard"
        out.unitExplicit = true;
      } else out.flags.push("yard-count-missing");
    } else {
      out.priceUnit = unit.startsWith("set") ? "set" : "piece";
      out.unitExplicit = true;
    }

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
  // "Blue Cashmere wool from N9.99k/Yard" leaves a dangling "from" once the price is cut out.
  out.fabric = tidy(segs.filter((x) => !NOISE.test(x)).join(" ")).replace(/\s+(?:starting|starts?|from)$/i, "") || null;
  if (!out.fabric) {
    // A folder with only a price ("Thur_150k/5yds") has no name, but its price may still help a name found elsewhere.
    return { ...out, generic: true, fabric: null, flags: [...new Set(out.flags)] };
  }

  out.flags = [...new Set(out.flags)];
  if (out.price != null && !out.priceUnit && !out.flags.includes("yard-count-missing")) out.priceUnit = DEFAULT_UNIT;
  const ov = OVERRIDES[baseName(raw)];
  if (ov) {
    Object.assign(out, ov);
    if ("price" in ov) out.flags = out.flags.filter((f) => f !== "price-check");
    if ("priceUnit" in ov) {
      out.flags = out.flags.filter((f) => f !== "yard-count-missing");
      out.unitExplicit = true;
    }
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
 * Describes one photo from the folders it sits in (below the week folder), outermost first. It reads EVERY level:
 *  - the NAME comes from the deepest folder that is not generic ("Edited", "5yards", "Fri_" are skipped);
 *  - the PRICE comes from that same folder; when it has none, from the nearest other level that has one;
 *  - the UNIT is the one written next to the price; failing that the nearest level that states one ("5yards"); failing
 *    that the 5-yard default;
 *  - the CATEGORY comes from the nearest folder that holds a known material word (a section folder such as "Lace"
 *    works, and so does a product name containing "lace"); the section folder does not have to exist.
 * A folder that is only a category name ("Lace") is never used as a fabric name: the photo stays unnamed for review.
 */
export function describePath(pathNames: string[]): FileDescription {
  const parsed = pathNames.map(parseFolder);
  const deepestFirst = [...parsed].reverse();
  const main = deepestFirst.find((p) => !p.generic) ?? null;

  let name = main?.fabric ?? "";
  const flags = [...(main?.flags ?? [])];
  if (name && CATEGORY_RULES.some((r) => sameWords(r.label, name) || sameWords(r.slug, name))) {
    name = "";
    flags.push("name-is-category");
  }

  let price: number | null = null;
  let priceUnit: string | null = null;
  if (name && main) {
    const src = main.price != null ? main : deepestFirst.find((p) => p.price != null);
    if (src && src.price != null) {
      price = src.price;
      const written = src.unitExplicit ? src.priceUnit : (deepestFirst.find((p) => p.unitExplicit && p.priceUnit)?.priceUnit ?? null);
      priceUnit = written ?? src.priceUnit ?? DEFAULT_UNIT;
      if (written) flags.splice(0, flags.length, ...flags.filter((f) => f !== "yard-count-missing"));
      for (const f of src.flags) if (!flags.includes(f) && f !== "yard-count-missing") flags.push(f);
    }
  }

  const label = suggestCategory([...pathNames, "photo.jpg"].join("/"));
  const slug = (label && CATEGORY_RULES.find((r) => r.label === label)?.slug) || categoryOf(name) || "";
  return {
    name,
    price,
    priceUnit,
    flags,
    category: slug,
    suggestedCategory: label,
    folder: pathNames.join("/"),
  };
}
