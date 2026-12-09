/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRow, columnLetter, missingHeaders, sheetValues } from "./sheets";
import { GIFT } from "./settings";

const HEADERS = Object.values(GIFT.sheetColumns);

const order = {
  ref: "TEST-0001",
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
    assert.equal(row.length, 24);
    assert.equal(at("Extra"), "");
    assert.equal(at("Order ref"), "TEST-0001");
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

  it("23 headers, column letters", () => {
    assert.equal(HEADERS.length, 23);
    assert.equal(columnLetter(0), "A");
    assert.equal(columnLetter(25), "Z");
    assert.equal(columnLetter(26), "AA");
  });
});
