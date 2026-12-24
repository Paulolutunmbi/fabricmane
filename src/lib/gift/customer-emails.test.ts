import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bankIsPlaceholder, buildCustomerEmail, whatsappLink, type EmailOrder } from "./customer-emails";
import { GIFT } from "./settings";

const order: EmailOrder = {
  ref: "GIFT-0007", isTest: false, buyerName: "Ada Obi", buyerEmail: "ada@example.com", giftTier: "signature", giftOption: "Signature 1: Merino Premium Wool Ash Grey",
  quantity: 2, total: 208_000, quoteNeeded: false, createdAt: new Date("2026-12-10T13:32:00Z"), preferredDeliveryDate: "2026-12-18", deliveryArea: "outside-lagos",
};

describe("customer emails", () => {
  it("received: summary, bank details, Lagos deadline, WhatsApp button", () => {
    const m = buildCustomerEmail("received", order);
    for (const part of ["GIFT-0007", "The Signature Gift: Merino Premium Wool Ash Grey", "208,000", "pre-order", GIFT.promo.delivery, GIFT.bank.accountNumber, GIFT.bank.bankName, "2026-12-11 14:32 (Lagos time)"]) assert.ok(m.text.includes(part), part);
    assert.ok(m.html.includes(whatsappLink("GIFT-0007")) && m.html.includes("Payment%20receipt%20for%20GIFT-0007"));
  });
  it("a quote order says the delivery fee is to be confirmed and shows no bank details", () => {
    const m = buildCustomerEmail("received", { ...order, total: null, quoteNeeded: true });
    assert.ok(m.text.includes("Delivery fee to be confirmed"));
    assert.ok(!m.text.includes(GIFT.bank.accountNumber));
  });
  it("confirmation: thanks, delivery date, no old cut-off, no button", () => {
    const m = buildCustomerEmail("confirmation", order);
    assert.ok(m.text.includes("18 December 2026") && !m.text.includes("before Christmas") && !m.text.includes("Signature 1:"));
    assert.ok(!m.html.includes("wa.me"));
  });
  it("reminder: deadline, bank details, release warning", () => {
    const m = buildCustomerEmail("reminder", order);
    assert.ok(m.text.includes("released after the deadline") && m.text.includes(GIFT.bank.accountNumber) && m.html.includes("wa.me"));
  });
  it("never includes the card message, address or other phone numbers (the builder is not even given them)", () => {
    const leaky = { ...order, cardMessage: "SECRET CARD", deliveryAddress: "12 Secret Street", recipientPhone: "+2348098765432", buyerPhone: "+2348012345678" };
    for (const kind of ["received", "confirmation", "reminder"] as const) {
      const m = buildCustomerEmail(kind, leaky);
      for (const bad of ["SECRET CARD", "Secret Street", "8098765432", "8012345678"]) assert.ok(!m.text.includes(bad) && !m.html.includes(bad), `${kind}: ${bad}`);
    }
  });
  it("test orders are marked in the subject; HTML in names is escaped", () => {
    const m = buildCustomerEmail("received", { ...order, isTest: true, buyerName: "<b>Ada</b>" });
    assert.ok(m.subject.startsWith("[TEST] "));
    assert.ok(!m.html.includes("<b>Ada"));
  });
  it("bank placeholder detection", () => {
    assert.equal(bankIsPlaceholder(GIFT.bank), false);
    assert.equal(bankIsPlaceholder({ bankName: "TODO", accountName: "x", accountNumber: "0000" }), true);
  });
});
