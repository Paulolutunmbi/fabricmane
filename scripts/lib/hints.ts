import path from "node:path";
import { categoryLabel, categoryOf } from "../../src/lib/taxonomy";

export function folderOf(relPath: string): string {
  const dir = path.posix.dirname(relPath);
  return dir === "." ? "" : dir;
}

/** Google Drive zip ending, posting-day prefix ("Fri_", "Thur "), and prices/units are never part of a category. */
const DRIVE_SUFFIX = /-\d{8}T\d{6}Z-\d+-\d+$/i;
const DAY_PREFIX = /^(?:mon|tues?|wed|thur?s?|fri|sat|sun)(?:[_\s-]+|$)/i;

function cleanSegment(segment: string): string {
  return segment
    .replace(DRIVE_SUFFIX, "")
    .replace(DAY_PREFIX, "")
    .replace(/[_\s]+/g, " ")
    .trim();
}

/**
 * Best-guess category label from the nearest folder whose name contains a known material/type word
 * (see src/lib/taxonomy.ts). Weekday prefixes, prices and units are stripped first and can never become
 * a category. Folders with no material word ("Fri_", "Edited", "5yards") are skipped and we walk up the
 * path. Returns "" when nothing matches. It is only a suggestion; the real category is `category`.
 */
export function suggestCategory(relPath: string): string {
  const segments = folderOf(relPath).split("/").filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i--) {
    const slug = categoryOf(cleanSegment(segments[i]));
    if (slug) return categoryLabel(slug);
  }
  return "";
}
