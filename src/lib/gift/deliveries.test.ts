import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateOrder } from "./pricing";
import { assignmentError, fieldErrors, orderSchema } from "./validation";
import { deliveryRows, sheetValues } from "./sheets";
import { GIFT, TIER_LIST } from "./settings";
import { SIGNATURE_CHOICES } from "./signature-options";

const NOW = new Date("2026-12-11T10:00:00Z");
const addr = (area: "lagos" | "outside-lagos" | "abroad", extra = {}) => ({
  recipientName: "Jane Doe", recipientPhone: "08012345678", deliveryAddress: "12 Example Street, Somewhere", deliveryArea: area,
  state: area === "outside-lagos" ? "Oyo" : "", country: area === "abroad" ? "United Kingdom" : "", preferredDeliveryDate: "2026-12-30", ...extra,
});
const base = (tier: "59k" | "signature", quantity: number, a1: ReturnType<typeof addr>, others: ReturnType<typeof addr>[] = [], boxAddress?: number[]) => ({
  buyerName: "Test Buyer", buyerPhone: "08012345678", buyerEmail: "t@example.com", giftTier: tier,
  giftOption: TIER_LIST.find((t) => t.id === tier)!.options[0].name, quantity, ...a1, otherAddresses: others, boxAddress,
  gifts: tier === "signature" ? Array.from({ length: quantity }, () => SIGNATURE_CHOICES[0].id) : undefined,
});
const parse = (v: object) => orderSchema(NOW).safeParse(v);
const fee = (tier: "59k" | "signature", quantity: number, areas: ("lagos" | "outside-lagos" | "abroad")[]) =>
  calculateOrder({ quantity, deliveryArea: areas[0], tier, deliveries: areas.map((area) => ({ area })) });

describe("delivery fees per address", () => {
  for (const tier of ["59k", "signature"] as const) {
    it(`${tier}: same address for all boxes (one address)`, () => assert.equal(fee(tier, 3, ["outside-lagos"]).deliveryFee, 10_000));
    it(`${tier}: two Lagos addresses are free`, () => assert.deepEqual([fee(tier, 2, ["lagos", "lagos"]).deliveryFee, fee(tier, 2, ["lagos", "lagos"]).total], [0, GIFT.tiers[tier].boxPrice * 2]));
    it(`${tier}: Lagos plus Abuja is 10,000`, () => assert.equal(fee(tier, 2, ["lagos", "outside-lagos"]).deliveryFee, 10_000));
    it(`${tier}: two addresses outside Lagos are 20,000`, () => assert.equal(fee(tier, 3, ["outside-lagos", "outside-lagos"]).deliveryFee, 20_000));
    it(`${tier}: any address abroad makes the fee to be confirmed`, () => {
      const p = fee(tier, 2, ["lagos", "abroad"]);
      assert.deepEqual([p.deliveryFee, p.total, p.quoteNeeded], [null, null, true]);
    });
    it(`${tier}: 10+ boxes stay a manual quote`, () => {
      const p = fee(tier, 10, ["lagos"]);
      assert.deepEqual([p.corporate, p.quoteNeeded, p.deliveryFee], [true, true, null]);
    });
  }
});

describe("box-to-address validation", () => {
  it("no grouping = all boxes to address 1, and it is filled in", () => {
    const r = parse(base("59k", 3, addr("lagos")));
    assert.ok(r.success);
    assert.deepEqual(r.data.boxAddress, [1, 1, 1]);
  });
  it("two Lagos addresses are accepted, in order of first use", () => {
    const r = parse(base("signature", 3, addr("lagos"), [addr("lagos")], [1, 2, 1]));
    assert.ok(r.success);
    assert.equal(r.data.otherAddresses.length, 1);
    assert.equal(r.data.otherAddresses[0].state, "Lagos");
  });
  it("bad groupings are refused", () => {
    assert.match(assignmentError(3, 10, [1, 2], 1) ?? "", /each box/); // wrong length
    assert.match(assignmentError(3, 10, [1, 1, 1], 1) ?? "", /at least one box/); // empty address 2
    assert.match(assignmentError(3, 10, [1, 3, 1], 1) ?? "", /one of your addresses/); // box points to address 3
    assert.match(assignmentError(2, 10, [1, 2], 2) ?? "", /more addresses than boxes/);
    assert.match(assignmentError(2, 10, [2, 1], 1) ?? "", /order the boxes use/);
    assert.match(assignmentError(2, 10, undefined, 1) ?? "", /each box/); // extra address, no grouping
    assert.match(assignmentError(10, 10, [1, 1, 1, 1, 1, 1, 1, 1, 1, 2], 1) ?? "", /one address/); // bulk
    assert.equal(assignmentError(2, 10, [1, 2], 1), null);
  });
  it("a bad grouping comes back as a field error on boxAddress", () => {
    const r = parse(base("59k", 3, addr("lagos"), [addr("lagos")], [1, 1, 1]));
    assert.ok(!r.success);
    assert.ok(fieldErrors(r.error).boxAddress);
  });
  it("an invalid extra address reports its own field", () => {
    const r = parse(base("59k", 2, addr("lagos"), [addr("outside-lagos", { state: "" })], [1, 2]));
    assert.ok(!r.success);
    assert.ok((fieldErrors(r.error) as Record<string, string>)["otherAddresses.0.state"]);
  });
  it("totals sent by the browser are ignored", () => {
    const r = parse({ ...base("59k", 2, addr("lagos")), total: 1, deliveryFee: 0, unitPrice: 1 });
    assert.ok(r.success);
    assert.ok(!("total" in r.data) && !("unitPrice" in r.data));
  });
});

describe("Sheet rows for deliveries", () => {
  const d = (n: number, boxes: number, area: "lagos" | "outside-lagos", fee: number) => ({
    number: n, boxes, recipientName: `R${n}`, recipientPhone: "+2348000000000", deliveryAddress: `Addr ${n}`, deliveryArea: area, state: area === "lagos" ? "Lagos" : "Oyo",
    preferredDeliveryDate: "2026-12-30", deliveryFee: fee, cardMessage: "Hi",
  });
  const order = { ref: "GIFT-0009", quantity: 3, recipientName: "R1", recipientPhone: "+2348000000000", deliveryAddress: "Addr 1", deliveryArea: "lagos" as const, state: "Lagos", preferredDeliveryDate: "2026-12-30", deliveryFee: 10_000 as number | null, cardMessage: "Hi" };
  const headers = Object.values(GIFT.deliveryColumns);
  it("a single-address order writes one Deliveries row", () => assert.equal(deliveryRows(order, headers).length, 1));
  it("a multi-address order writes one row per address", () => {
    const rows = deliveryRows({ ...order, deliveries: [d(1, 2, "lagos", 0), d(2, 1, "outside-lagos", 10_000)] }, headers);
    assert.deepEqual(rows.map((r) => [r[0], r[1], r[2], r[8]]), [["GIFT-0009", 1, 2, 0], ["GIFT-0009", 2, 1, 10_000]]);
  });
  it("the Orders row says Multiple addresses (N), see Deliveries tab", () => {
    const o = { ...order, deliveries: [d(1, 2, "lagos", 0), d(2, 1, "outside-lagos", 10_000)] };
    const full = { ...o, giftTier: "59k" as const, createdAt: NOW, buyerName: "B", buyerPhone: "1", buyerEmail: "b@e.com", giftOption: "The Grace" as const, unitPrice: 59_000, boxSubtotal: 177_000, total: 187_000, corporate: false, ambassadorCode: "", paymentStatus: "Awaiting payment", fulfilmentStatus: "New", notes: "", confirmationEmailSentAt: null, reminderSentAt: null };
    assert.equal(sheetValues(full).deliveryAddress, "Multiple addresses (2), see Deliveries tab");
  });
});
