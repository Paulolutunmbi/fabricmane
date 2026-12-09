/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateOrder, christmasWarning, naira, CHRISTMAS_WARNING, ABROAD_DELIVERY_NOTE } from "./pricing";
import { lagosDateTime, lagosToday } from "./dates";
import { bulkUnitPrice, giftOpenAt, NIGERIAN_STATES, OUTSIDE_LAGOS_STATES } from "./settings";

describe("calculateOrder", () => {
  it("1 box in Lagos: 59,000, free delivery", () => {
    const r = calculateOrder({ quantity: 1, deliveryArea: "lagos" });
    assert.deepEqual(r, { unitPrice: 59_000, boxSubtotal: 59_000, deliveryFee: 0, total: 59_000, quoteNeeded: false, corporate: false, bulkApplied: false });
  });

  it("2 boxes outside Lagos: 118,000 + 10,000 = 128,000", () => {
    const r = calculateOrder({ quantity: 2, deliveryArea: "outside-lagos" });
    assert.equal(r.boxSubtotal, 118_000);
    assert.equal(r.deliveryFee, 10_000);
    assert.equal(r.total, 128_000);
  });

  it("9 boxes outside Lagos: 531,000 + 10,000 = 541,000 (no discount below 10)", () => {
    const r = calculateOrder({ quantity: 9, deliveryArea: "outside-lagos" });
    assert.equal(r.unitPrice, 59_000);
    assert.equal(r.boxSubtotal, 531_000);
    assert.equal(r.total, 541_000);
    assert.equal(r.corporate, false);
  });

  it("10 boxes in Lagos: 53,100 each, 531,000, corporate, quote needed, no fee or total", () => {
    const r = calculateOrder({ quantity: 10, deliveryArea: "lagos" });
    assert.deepEqual(r, { unitPrice: 53_100, boxSubtotal: 531_000, deliveryFee: null, total: null, quoteNeeded: true, corporate: true, bulkApplied: true });
  });

  it("10 boxes outside Lagos: quote needed, the 10,000 fee is not added", () => {
    const r = calculateOrder({ quantity: 10, deliveryArea: "outside-lagos" });
    assert.equal(r.quoteNeeded, true);
    assert.equal(r.deliveryFee, null);
    assert.equal(r.total, null);
    assert.equal(r.boxSubtotal, 531_000);
  });

  it("1 box abroad: quote needed, not corporate", () => {
    const r = calculateOrder({ quantity: 1, deliveryArea: "abroad" });
    assert.equal(r.quoteNeeded, true);
    assert.equal(r.corporate, false);
    assert.equal(r.unitPrice, 59_000);
    assert.equal(r.total, null);
  });

  it("bulk price is 53,100 and naira() formats with separators", () => {
    assert.equal(bulkUnitPrice(), 53_100);
    assert.equal(naira(1_234_567), "₦1,234,567");
    assert.equal(naira(59_000), "₦59,000");
  });
});

describe("christmasWarning (Lagos time)", () => {
  const dec21 = new Date("2026-12-21T09:00:00+01:00");
  it("outside Lagos on 21 Dec: warns", () => {
    assert.deepEqual(christmasWarning({ area: "outside-lagos", preferredDate: "2026-12-22", now: dec21 }), { tone: "warn", text: CHRISTMAS_WARNING });
  });
  it("Lagos on 21 Dec with a date before 23 Dec: no warning", () => {
    assert.equal(christmasWarning({ area: "lagos", preferredDate: "2026-12-22", now: dec21 }), null);
  });
  it("Lagos with a preferred date after 23 Dec: warns", () => {
    assert.equal(christmasWarning({ area: "lagos", preferredDate: "2026-12-24", now: dec21 })?.tone, "warn");
  });
  it("outside Lagos on 20 Dec (the cut-off day itself): no warning", () => {
    assert.equal(christmasWarning({ area: "outside-lagos", preferredDate: "2026-12-20", now: new Date("2026-12-20T23:30:00+01:00") }), null);
  });
  it("uses Lagos time, not UTC: 23:30 UTC on 20 Dec is already 21 Dec in Lagos", () => {
    const now = new Date("2026-12-20T23:30:00Z");
    assert.equal(lagosToday(now), "2026-12-21");
    assert.equal(christmasWarning({ area: "outside-lagos", now })?.tone, "warn");
  });
  it("abroad: information note, no cut-off", () => {
    assert.deepEqual(christmasWarning({ area: "abroad", preferredDate: "2026-12-30", now: dec21 }), { tone: "info", text: ABROAD_DELIVERY_NOTE });
  });
});

describe("settings and dates", () => {
  it("36 states + FCT; Lagos left out of the outside-Lagos list", () => {
    assert.equal(NIGERIAN_STATES.length, 37);
    assert.equal(OUTSIDE_LAGOS_STATES.length, 36);
    assert.ok(!OUTSIDE_LAGOS_STATES.includes("Lagos"));
  });
  it("campaign open until 24 Dec 23:59:59 Lagos time", () => {
    assert.equal(giftOpenAt(Date.parse("2026-12-24T23:59:00+01:00")), true);
    assert.equal(giftOpenAt(Date.parse("2026-12-25T00:00:01+01:00")), false);
  });
  it("Sheet date and time in Lagos time", () => {
    assert.equal(lagosDateTime(new Date("2026-12-10T13:32:00Z")), "2026-12-10 14:32");
  });
});
