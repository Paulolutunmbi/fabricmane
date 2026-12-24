/**
 * The hold / reminder / release rules in one place (pure functions, no database, easy to test).
 * The numbers live in settings.ts (holdHours, reminderAfterHours, expireAfterHours, maxBoxes).
 *
 * A box counts against the limit when its order is Paid, or is "Awaiting payment" and not yet expired. Expired,
 * cancelled, refunded and quote-pending (corporate or abroad) orders do not count: that is how a box is released.
 */
import { GIFT } from "./settings";

const HOUR = 3_600_000;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const isPaid = (status: string) => same(status, GIFT.paymentStatus.paid);
export const isAwaitingPayment = (status: string) => same(status, GIFT.paymentStatus.awaitingPayment);
export const isExpiredStatus = (status: string) => same(status, GIFT.paymentStatus.expired);

export const ageHours = (createdAt: Date, now: Date) => (now.getTime() - createdAt.getTime()) / HOUR;

/** The "pay by" time: placed at + holdHours. */
export const payByTime = (createdAt: Date) => new Date(createdAt.getTime() + GIFT.holdHours * HOUR);

export interface HeldRow {
  quantity: number;
  paymentStatus: string;
  createdAt: Date;
}

/** Does this order's quantity count against maxBoxes right now? */
export function countsTowardsLimit(row: HeldRow, now: Date): boolean {
  if (isPaid(row.paymentStatus)) return true;
  return isAwaitingPayment(row.paymentStatus) && ageHours(row.createdAt, now) < GIFT.expireAfterHours;
}

/**
 * Does this order keep its fabric off the shelf? As above, and a quote order (10+ boxes or abroad) holds its fabric for
 * the same time: with one or a few pieces of each, it could otherwise be sold to someone else while we work out the fee.
 */
export function holdsStock(row: HeldRow, now: Date): boolean {
  if (countsTowardsLimit(row, now)) return true;
  const quoting = same(row.paymentStatus, GIFT.paymentStatus.awaitingQuote) || same(row.paymentStatus, GIFT.paymentStatus.quoteSent);
  return quoting && ageHours(row.createdAt, now) < GIFT.expireAfterHours;
}

export function boxesHeld(rows: HeldRow[], now: Date): number {
  return rows.reduce((sum, r) => (countsTowardsLimit(r, now) && Number.isFinite(r.quantity) && r.quantity > 0 ? sum + r.quantity : sum), 0);
}

export const boxesLeftFrom = (held: number) => Math.max(0, GIFT.maxBoxes - held);

export type DueAction = "expire" | "remind" | null;

/** What the hourly job should do with an unpaid order. A Paid (or any non-"Awaiting payment") order gets nothing. */
export function dueAction(order: { paymentStatus: string; createdAt: Date; reminderSentAt?: Date | null }, now: Date): DueAction {
  if (!isAwaitingPayment(order.paymentStatus)) return null;
  const age = ageHours(order.createdAt, now);
  if (age >= GIFT.expireAfterHours) return "expire";
  if (age >= GIFT.reminderAfterHours && !order.reminderSentAt) return "remind";
  return null;
}
