/**
 * Lagos-time date helpers for the gift campaign. "Today" is always the calendar date in Africa/Lagos, never the
 * server's or the phone's local time zone. Pure; safe in browser and server code.
 */
const LAGOS = "Africa/Lagos";

function parts(now: Date): Record<string, string> {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: LAGOS,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
}

/** Today's date in Lagos as "YYYY-MM-DD". */
export function lagosToday(now: Date = new Date()): string {
  const p = parts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Date and time in Lagos as "YYYY-MM-DD HH:mm" (the Sheet's "Date and time" column). */
export function lagosDateTime(now: Date = new Date()): string {
  const p = parts(now);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-20" -> "20 December" (with the year when `withYear`). */
export function formatDay(iso: string, withYear = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

/** The Sheet's "Date and time" text ("2026-12-10 14:32", Lagos time, UTC+1 all year) as a Date; null if it is not that format. */
export function parseLagosDateTime(text: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(text.trim());
  if (!m || !isIsoDate(m[1])) return null;
  const d = new Date(`${m[1]}T${m[2]}:${m[3]}:00+01:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
