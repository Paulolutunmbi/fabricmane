/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildNotifyEmail, sheetUrl } from "./notify";

const base = {
  ref: "GIFT-0001",
  createdAt: new Date("2026-12-10T13:32:00Z"),
  isTest: false,
  buyerName: "Ada Obi",
  buyerPhone: "+2348012345678",
  giftTier: "59k" as const,
  giftOption: "The Grace" as const,
  quantity: 2,
  deliveryArea: "outside-lagos" as const,
  state: "Oyo",
  total: 128_000,
  corporate: false,
};

describe("notification email", () => {
  it("lists the order essentials", () => {
    const { subject, text } = buildNotifyEmail(base, null);
    assert.match(subject, /GIFT-0001/);
    for (const part of ["Order ref: GIFT-0001", "Gift tier: The ₦59K Gift", "2026-12-10 14:32", "Ada Obi, +2348012345678", "The Grace × 2", "Outside Lagos (Oyo)", "Deliveries from 28th December to 31st January", "Total: ₦128,000", "Corporate order: No", "Details are in the Google Sheet."]) {
      assert.ok(text.includes(part), part);
    }
  });

  it("Signature order: the tier name in the subject and the body", () => {
    const { subject, text } = buildNotifyEmail({ ...base, giftTier: "signature", giftOption: "Signature 2: Premium Damask Ice Mint" }, null);
    assert.match(subject, /New The Signature Gift pre-order GIFT-0001: 2 × Signature 2: Premium Damask Ice Mint/);
    assert.ok(text.includes("Gift tier: The Signature Gift"));
    assert.ok(text.includes("Gift: Signature 2: Premium Damask Ice Mint × 2"));
  });

  it("always ends with the Sheet link when GIFT_SHEET_ID is set", () => {
    const link = sheetUrl(" 1dWD7-KdQ4mZ4sAulQmWgrDyNZLmPUWaOxR8eVaFAO4g ");
    assert.equal(link, "https://docs.google.com/spreadsheets/d/1dWD7-KdQ4mZ4sAulQmWgrDyNZLmPUWaOxR8eVaFAO4g");
    const { text } = buildNotifyEmail(base, link);
    assert.ok(text.endsWith(`Details are in the Google Sheet: ${link}`));
    assert.equal(sheetUrl(""), null);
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
