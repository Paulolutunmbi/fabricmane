/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRow, columnLetter, missingHeaders, sheetValues } from "./sheets";
import { GIFT } from "./settings";

const HEADERS = Object.values(GIFT.sheetColumns);

const order = {
  ref: "TEST-0001",
  confirmationEmailSentAt: null as Date | null,
  reminderSentAt: null as Date | null,
  giftTier: "59k" as "59k" | "signature",
  createdAt: new Date("2026-12-10T13:32:00Z"),
  buyerName: "Ada Obi",
  buyerPhone: "+2348012345678",
  buyerEmail: "ada@example.com",
  giftOption: "The Grace" as const,
  quantity: 10,
  unitPrice: 53_100,
  boxSubtotal: 531_000,
  deliveryArea: "abroad" as const,
  state: "United Kingdom",
  deliveryFee: null,
  total: null,
  corporate: true,
  recipientName: "Ngozi Obi",
  recipientPhone: "+447700900123",
  deliveryAddress: "+1 Baker Street, London",
  preferredDeliveryDate: "2026-12-20",
  cardMessage: "=1+1",
  ambassadorCode: "TOLU59",
  paymentStatus: "Awaiting delivery quote",
  fulfilmentStatus: "New",
  notes: "",
};

describe("Sheet rows", () => {
  it("finds columns by header name, in any order, with extra columns left empty", () => {
    const shuffled = ["Extra", ...[...HEADERS].reverse()];
    const row = buildRow(sheetValues(order), shuffled, "Orders");
    const at = (h: string) => row[shuffled.indexOf(h)];
    assert.equal(row.length, 27);
    assert.equal(at("Extra"), "");
    assert.equal(at("Order ref"), "TEST-0001");
    assert.equal(at("Gift tier"), "The ₦59K Gift");
    assert.equal(at("Date and time"), "2026-12-10 14:32");
    assert.equal(at("Delivery area"), "Abroad");
    assert.equal(at("State"), "United Kingdom");
    assert.equal(at("Delivery fee"), "To be confirmed");
    assert.equal(at("Total"), "To be confirmed");
    assert.equal(at("Corporate order (Yes/No)"), "Yes");
    assert.equal(at("Quantity"), 10);
    assert.equal(at("Card message"), "=1+1"); // sent with valueInputOption=RAW: stays text
    assert.equal(at("Delivery address"), "+1 Baker Street, London");
  });

  it("names a missing header", () => {
    const without = HEADERS.filter((h) => h !== "Payment status");
    assert.deepEqual(missingHeaders(without), ["Payment status"]);
    assert.throws(() => buildRow({ ref: "x" }, without, "Orders"), /Missing column header in tab "Orders": Payment status/);
  });

  it('Signature order: the tier name in "Gift tier", right after "Order ref" in the template layout', () => {
    const row = buildRow(sheetValues({ ...order, giftTier: "signature", giftOption: "Signature 2", quantity: 1, unitPrice: 99_000, boxSubtotal: 99_000 }), HEADERS, "Orders");
    assert.deepEqual(row.slice(0, 2), ["TEST-0001", "The Signature Gift"]);
    assert.equal(row[HEADERS.indexOf("Gift option")], "Signature 2");
    assert.equal(row[HEADERS.indexOf("Unit price")], 99_000);
    assert.equal(row.length, 26);
  });

  it("an order saved before the tiers (no giftTier) is written as The ₦59K Gift", () => {
    const old = { ...order, giftTier: undefined as unknown as "59k" };
    assert.equal(sheetValues(old).giftTier, "The ₦59K Gift");
  });

  it('a tab without "Gift tier" is refused by name (the order stays unsent, nothing is misplaced)', () => {
    const old = HEADERS.filter((h) => h !== "Gift tier");
    assert.deepEqual(missingHeaders(old), ["Gift tier"]);
    assert.throws(() => buildRow(sheetValues(order), old, "Orders"), /Missing column header in tab "Orders": Gift tier/);
  });

  it("26 headers in the template order, column letters", () => {
    assert.equal(HEADERS.length, 26);
    assert.deepEqual(HEADERS.slice(0, 3), ["Order ref", "Gift tier", "Date and time"]);
    assert.equal(HEADERS.indexOf("Quantity"), 7); // column H (was G)
    assert.equal(HEADERS.indexOf("Payment status"), 21); // column V (was U)
    assert.equal(columnLetter(HEADERS.indexOf("Quantity")), "H");
    assert.equal(columnLetter(HEADERS.indexOf("Payment status")), "V");
    assert.equal(columnLetter(0), "A");
    assert.equal(columnLetter(25), "Z");
    assert.equal(columnLetter(26), "AA");
  });
});
