/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fieldErrors, normalisePhone, orderSchema, type OrderFormInput } from "./validation";

const NOW = new Date("2026-12-10T10:00:00+01:00");

function valid(over: Partial<OrderFormInput> = {}): OrderFormInput {
  return {
    buyerName: "Ada Obi",
    buyerPhone: "0801 234 5678",
    buyerEmail: "ada@example.com",
    giftOption: "The Grace",
    quantity: 1,
    recipientName: "Ngozi Obi",
    recipientPhone: "+234 802 345 6789",
    deliveryAddress: "12 Allen Avenue, Ikeja, Lagos",
    deliveryArea: "lagos",
    preferredDeliveryDate: "2026-12-20",
    cardMessage: "Merry Christmas, Mum!",
    ambassadorCode: "tolu59",
    ...over,
  };
}

function errors(input: unknown) {
  const r = orderSchema(NOW).safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
}

describe("normalisePhone", () => {
  const ok: [string, string][] = [
    ["0801 234 5678", "+2348012345678"],
    ["08012345678", "+2348012345678"],
    ["0701-234-5678", "+2347012345678"],
    ["0812 345 6789", "+2348123456789"],
    ["0903 456 7890", "+2349034567890"],
    ["0913 456 7890", "+2349134567890"],
    ["+234 801 234 5678", "+2348012345678"],
    ["+2348012345678", "+2348012345678"],
    ["2348012345678", "+2348012345678"],
    ["234 801-234-5678", "+2348012345678"],
    ["+44 7700 900123", "+447700900123"],
    ["+1 202-555-0143", "+12025550143"],
  ];
  for (const [input, out] of ok) it(`accepts ${input}`, () => assert.equal(normalisePhone(input), out));

  const bad = ["0801234567", "080123456789", "0601 234 5678", "+234 1 234 5678", "447700900123", "+12345", "+1234567890123456", "0801.234.5678", "phone", ""];
  for (const input of bad) it(`rejects "${input}"`, () => assert.equal(normalisePhone(input), null));
});

describe("orderSchema", () => {
  it("accepts a valid Lagos order and normalises it", () => {
    const r = orderSchema(NOW).parse(valid());
    assert.equal(r.buyerPhone, "+2348012345678");
    assert.equal(r.state, "Lagos");
    assert.equal(r.country, "");
    assert.equal(r.ambassadorCode, "TOLU59");
  });

  it("rejects quantity 0 and 101, and non-whole numbers", () => {
    assert.ok(errors(valid({ quantity: 0 })).quantity);
    assert.ok(errors(valid({ quantity: 101 })).quantity);
    assert.ok(errors(valid({ quantity: 1.5 })).quantity);
    assert.equal(errors(valid({ quantity: 100 })).quantity, undefined);
  });

  it("card message: 250 characters pass, 251 fail; emoji count as one", () => {
    assert.equal(errors(valid({ cardMessage: "a".repeat(250) })).cardMessage, undefined);
    assert.ok(errors(valid({ cardMessage: "a".repeat(251) })).cardMessage);
    assert.equal(errors(valid({ cardMessage: "🎁".repeat(250) })).cardMessage, undefined);
  });

  it("card message: trimmed, control characters removed, line breaks kept", () => {
    const r = orderSchema(NOW).parse(valid({ cardMessage: "  Hi\u0007 Mum\r\nLove\u0000 you  " }));
    assert.equal(r.cardMessage, "Hi Mum\nLove you");
  });

  it("outside Lagos needs a state from the list (not Lagos)", () => {
    assert.ok(errors(valid({ deliveryArea: "outside-lagos" })).state);
    assert.ok(errors(valid({ deliveryArea: "outside-lagos", state: "Lagos" })).state);
    const r = orderSchema(NOW).parse(valid({ deliveryArea: "outside-lagos", state: "Oyo" }));
    assert.equal(r.state, "Oyo");
  });

  it("abroad needs a country, stored in state", () => {
    assert.ok(errors(valid({ deliveryArea: "abroad" })).country);
    const r = orderSchema(NOW).parse(valid({ deliveryArea: "abroad", country: "United Kingdom", buyerPhone: "+44 7700 900123" }));
    assert.equal(r.state, "United Kingdom");
    assert.equal(r.country, "United Kingdom");
  });

  it("date: not in the past (Lagos time), not after 31 Dec 2026, must be a real date", () => {
    assert.ok(errors(valid({ preferredDeliveryDate: "2026-12-09" })).preferredDeliveryDate);
    assert.equal(errors(valid({ preferredDeliveryDate: "2026-12-10" })).preferredDeliveryDate, undefined);
    assert.ok(errors(valid({ preferredDeliveryDate: "2027-01-01" })).preferredDeliveryDate);
    assert.ok(errors(valid({ preferredDeliveryDate: "2026-02-30" })).preferredDeliveryDate);
    assert.ok(errors(valid({ preferredDeliveryDate: "" })).preferredDeliveryDate);
  });

  it("gift option must be one of the 4 names exactly", () => {
    assert.ok(errors(valid({ giftOption: "The grace" as never })).giftOption);
    assert.ok(errors(valid({ giftOption: "The Queen" as never })).giftOption);
  });

  it("ambassador code: letters and numbers only, up to 20", () => {
    assert.ok(errors(valid({ ambassadorCode: "TOLU-59" })).ambassadorCode);
    assert.ok(errors(valid({ ambassadorCode: "A".repeat(21) })).ambassadorCode);
    assert.equal(errors(valid({ ambassadorCode: "" })).ambassadorCode, undefined);
  });

  it("bad phone, short address and names give field errors; all errors are reported together", () => {
    const e = errors(valid({ buyerPhone: "12345", deliveryAddress: "short", recipientName: "A", deliveryArea: "outside-lagos" }));
    assert.ok(e.buyerPhone && e.deliveryAddress && e.recipientName && e.state);
  });
});
