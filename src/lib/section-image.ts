/**
 * The picture that represents a fabric section (home "Browse by fabric" tiles). Pure functions, no database, so they
 * are unit tested (section-image.test.ts) and give the same answer on the server every time.
 *
 * Rule: one of the section's eligible fabrics (published, no person in the photo, has an image: the caller passes only
 * those). The pick depends only on the Africa/Lagos date and the section slug, so it is stable all day, changes at
 * midnight Lagos time, and never repeats yesterday's pick when the section has 2 or more eligible fabrics. No
 * Math.random: server and browser can never disagree.
 */

/** "2026-12-15" in Africa/Lagos (UTC+1 all year, no daylight saving). */
export function lagosDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The day before a "YYYY-MM-DD" date. */
export function previousDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Seconds until the next midnight in Lagos (at least 60), for the cache lifetime. */
export function secondsToLagosMidnight(now: Date): number {
  const lagos = new Date(now.getTime() + 3600_000); // Lagos wall clock, read through the UTC getters
  const secs = 86_400 - (lagos.getUTCHours() * 3600 + lagos.getUTCMinutes() * 60 + lagos.getUTCSeconds());
  return Math.max(60, secs);
}

/** FNV-1a 32-bit: a small, stable string hash. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Days since 1970-01-01 for a "YYYY-MM-DD" date. */
function dayNumber(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * The fabric ID to show for `slug` on `day`, or null when the section has no eligible fabric (the section is then
 * hidden). The section's fabrics are put in a fixed shuffled order (hash of slug + ID) and each day moves one step
 * along it: consecutive days are always different when there are 2 or more, and every fabric gets its turn.
 */
export function pickSectionImage(ids: readonly string[], slug: string, day: string): string | null {
  const unique = [...new Set(ids)];
  if (!unique.length) return null;
  const order = unique.sort((a, b) => hash(`${slug}|${a}`) - hash(`${slug}|${b}`) || (a < b ? -1 : 1));
  const start = hash(slug) % order.length;
  return order[(start + dayNumber(day)) % order.length];
}
