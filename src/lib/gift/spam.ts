/**
 * Spam protection for the gift order form. Server-side only.
 *  - Honeypot: a hidden "website" field. A submission that fills it gets a fake success and nothing is saved.
 *  - Form-start stamp: the page signs the time it was rendered; an order sent less than 3 seconds later is refused.
 *  - Per-IP limit: at most 5 orders an hour and 20 a day, counted in MongoDB by an HMAC of the IP (never the raw IP).
 * Secret: GIFT_SECRET, or ADMIN_SESSION_SECRET when GIFT_SECRET is not set (each use is separated by a label).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { connectDb } from "../db";
import { GiftRateHit } from "./rate-limit";

export const HONEYPOT_FIELD = "website";
export const MIN_FILL_MS = 3_000;
/** A form left open longer than this must be reloaded (stops one stamp being reused for ever). */
const MAX_FORM_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const LIMITS = { hour: 5, day: 20 } as const;

function secret(): string {
  const s = process.env.GIFT_SECRET?.trim() || process.env.ADMIN_SESSION_SECRET?.trim();
  if (!s) throw new Error("GIFT_SECRET (or ADMIN_SESSION_SECRET) is not set");
  return s;
}

function hmac(label: string, value: string): string {
  return createHmac("sha256", secret()).update(`${label}:${value}`).digest("base64url");
}

/** "<ms>.<signature>" for the moment the form was rendered. */
export function signFormStart(nowMs: number = Date.now()): string {
  return `${nowMs}.${hmac("gift-form-start", String(nowMs))}`;
}

export type StampCheck = "ok" | "too-fast" | "invalid" | "expired";

export function checkFormStart(stamp: unknown, nowMs: number = Date.now()): StampCheck {
  if (typeof stamp !== "string") return "invalid";
  const m = stamp.match(/^(\d{13})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return "invalid";
  const expected = Buffer.from(hmac("gift-form-start", m[1]));
  const given = Buffer.from(m[2]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = nowMs - Number(m[1]);
  if (age < MIN_FILL_MS) return "too-fast";
  if (age > MAX_FORM_AGE_MS) return "expired";
  return "ok";
}

/** The client IP as given by the host (Vercel sets x-real-ip and x-forwarded-for). */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || "unknown";
}

/** HMAC of the IP with the server secret. The raw IP is never stored. */
export function hashIp(ip: string): string {
  return hmac("gift-ip", ip).slice(0, 32);
}

/** A random token for the honeypot's fake success (looks like a real one, matches no order). */
export function decoyToken(): string {
  return randomBytes(24).toString("base64url");
}

/** "hour" or "day" when this IP has reached a limit, otherwise null. */
export async function rateLimited(ipHash: string, nowMs: number = Date.now()): Promise<"hour" | "day" | null> {
  await connectDb();
  const [lastHour, lastDay] = await Promise.all([
    GiftRateHit.countDocuments({ key: ipHash, at: { $gt: new Date(nowMs - 60 * 60 * 1000) } }),
    GiftRateHit.countDocuments({ key: ipHash, at: { $gt: new Date(nowMs - 24 * 60 * 60 * 1000) } }),
  ]);
  if (lastHour >= LIMITS.hour) return "hour";
  if (lastDay >= LIMITS.day) return "day";
  return null;
}

/** Counts one placed order for this IP. */
export async function recordOrderHit(ipHash: string): Promise<void> {
  await connectDb();
  await GiftRateHit.create({ key: ipHash, at: new Date() });
}
