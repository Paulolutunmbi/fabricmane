import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boxesHeld, boxesLeftFrom, dueAction, payByTime } from "./lifecycle";
import { GIFT } from "./settings";

const T0 = new Date("2026-12-10T10:00:00Z");
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);
const order = (paymentStatus: string, extra: { reminderSentAt?: Date | null } = {}) => ({ paymentStatus, createdAt: T0, ...extra });

describe("settings", () => {
  it("holds 24h, reminds at 24h, expires at 48h, 100 boxes", () => {
    assert.equal(GIFT.holdHours, 24);
    assert.equal(GIFT.reminderAfterHours, 24);
    assert.equal(GIFT.expireAfterHours, 48);
    assert.equal(GIFT.maxBoxes, 100);
  });
  it("pay-by time is 24h after the order", () => assert.equal(payByTime(T0).getTime(), at(24).getTime()));
});

describe("dueAction", () => {
  it("nothing before 24h", () => assert.equal(dueAction(order("Awaiting payment"), at(23.9)), null));
  it("reminder at 24h", () => assert.equal(dueAction(order("Awaiting payment"), at(24)), "remind"));
  it("no second reminder", () => assert.equal(dueAction(order("Awaiting payment", { reminderSentAt: at(24) }), at(30)), null));
  it("expiry at 48h", () => assert.equal(dueAction(order("Awaiting payment", { reminderSentAt: at(24) }), at(48)), "expire"));
  it("expiry wins when no reminder was ever sent", () => assert.equal(dueAction(order("Awaiting payment"), at(60)), "expire"));
  it("a Paid order is never reminded or expired", () => {
    for (const h of [0, 24, 48, 500]) assert.equal(dueAction(order("Paid"), at(h)), null);
  });
  it("quote, expired, cancelled orders are left alone", () => {
    for (const s of ["Awaiting delivery quote", "Quote sent", "Expired", "Cancelled"]) assert.equal(dueAction(order(s), at(100)), null);
  });
});

describe("boxes held and left", () => {
  const rows = (h: number) => boxesHeld(
    [
      { quantity: 3, paymentStatus: "Paid", createdAt: T0 },
      { quantity: 2, paymentStatus: "Awaiting payment", createdAt: T0 },
      { quantity: 4, paymentStatus: "Expired", createdAt: T0 },
      { quantity: 12, paymentStatus: "Awaiting delivery quote", createdAt: T0 },
      { quantity: 5, paymentStatus: " paid ", createdAt: T0 },
    ],
    at(h),
  );
  it("Paid and fresh unpaid count; expired and quote orders do not", () => assert.equal(rows(1), 10));
  it("an unpaid order stops counting at 48h (box released)", () => {
    assert.equal(rows(47.9), 10);
    assert.equal(rows(48), 8);
    assert.equal(boxesLeftFrom(rows(48)), 92);
  });
  it("never negative", () => assert.equal(boxesLeftFrom(500), 0));
});
