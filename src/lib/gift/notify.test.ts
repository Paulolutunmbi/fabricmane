/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildNotifyEmail } from "./notify";

const base = {
  ref: "GIFT-0001",
  createdAt: new Date("2026-12-10T13:32:00Z"),
  isTest: false,
  buyerName: "Ada Obi",
  buyerPhone: "+2348012345678",
  giftOption: "The Grace" as const,
  quantity: 2,
  deliveryArea: "outside-lagos" as const,
  state: "Oyo",
  total: 128_000,
  corporate: false,
};

describe("notification email", () => {
  it("lists the order essentials", () => {
    const { subject, text } = buildNotifyEmail(base);
    assert.match(subject, /GIFT-0001/);
    for (const part of ["Order ref: GIFT-0001", "2026-12-10 14:32", "Ada Obi, +2348012345678", "The Grace × 2", "Outside Lagos (Oyo)", "Total: ₦128,000", "Corporate order: No", "Details are in the Google Sheet."]) {
      assert.ok(text.includes(part), part);
    }
  });

  it("quote order: total to be confirmed; test orders are marked", () => {
    const { subject, text } = buildNotifyEmail({ ...base, isTest: true, ref: "TEST-0003", quantity: 10, total: null, corporate: true, deliveryArea: "lagos", state: "Lagos" });
    assert.ok(subject.startsWith("[TEST] "));
    assert.ok(text.includes("Total: To be confirmed (quote needed)"));
    assert.ok(text.includes("Corporate order: Yes"));
  });

  it("never contains the recipient's address or the card message (they are not even accepted)", () => {
    const withExtras = { ...base, deliveryAddress: "12 Secret Close", cardMessage: "Private words" } as typeof base;
    const { subject, text } = buildNotifyEmail(withExtras);
    assert.ok(!`${subject}\n${text}`.includes("Secret Close"));
    assert.ok(!`${subject}\n${text}`.includes("Private words"));
  });
});
