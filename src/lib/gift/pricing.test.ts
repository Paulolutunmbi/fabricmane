/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateOrder, christmasWarning, naira, CHRISTMAS_WARNING, ABROAD_DELIVERY_NOTE } from "./pricing";
import { lagosDateTime, lagosToday } from "./dates";
import { bulkUnitPrice, DEFAULT_GIFT_PRICES, GIFT, giftOpenAt, NIGERIAN_STATES, OUTSIDE_LAGOS_STATES } from "./settings";

describe("calculateOrder: The ₦59K Gift", () => {
  it("1 box in Lagos: 59,000, free delivery", () => {
    const r = calculateOrder({ quantity: 1, deliveryArea: "lagos", tier: "59k" });
    assert.deepEqual(r, { unitPrice: 59_000, boxSubtotal: 59_000, deliveryFee: 0, total: 59_000, quoteNeeded: false, corporate: false, bulkApplied: false, deliveryFees: [0] });
  });

  it("2 boxes outside Lagos: 118,000 + 10,000 = 128,000", () => {
    const r = calculateOrder({ quantity: 2, deliveryArea: "outside-lagos", tier: "59k" });
    assert.equal(r.boxSubtotal, 118_000);
    assert.equal(r.deliveryFee, 10_000);
    assert.equal(r.total, 128_000);
  });

  it("9 boxes outside Lagos: 531,000 + 10,000 = 541,000 (no discount below 10)", () => {
    const r = calculateOrder({ quantity: 9, deliveryArea: "outside-lagos", tier: "59k" });
    assert.equal(r.unitPrice, 59_000);
    assert.equal(r.boxSubtotal, 531_000);
    assert.equal(r.total, 541_000);
    assert.equal(r.corporate, false);
  });

  it("10 boxes in Lagos: 53,100 each, 531,000, corporate, quote needed, no fee or total", () => {
    const r = calculateOrder({ quantity: 10, deliveryArea: "lagos", tier: "59k" });
    assert.deepEqual(r, { unitPrice: 53_100, boxSubtotal: 531_000, deliveryFee: null, total: null, quoteNeeded: true, corporate: true, bulkApplied: true, deliveryFees: [null] });
  });

  it("10 boxes outside Lagos: quote needed, the 10,000 fee is not added", () => {
    const r = calculateOrder({ quantity: 10, deliveryArea: "outside-lagos", tier: "59k" });
    assert.equal(r.quoteNeeded, true);
    assert.equal(r.deliveryFee, null);
    assert.equal(r.total, null);
    assert.equal(r.boxSubtotal, 531_000);
  });

  it("1 box abroad: quote needed, not corporate", () => {
    const r = calculateOrder({ quantity: 1, deliveryArea: "abroad", tier: "59k" });
    assert.equal(r.quoteNeeded, true);
    assert.equal(r.corporate, false);
    assert.equal(r.unitPrice, 59_000);
    assert.equal(r.total, null);
  });

  it("bulk price is 53,100 and naira() formats with separators", () => {
    assert.equal(bulkUnitPrice({ boxPrice: 59_000, bulkDiscountPercent: 10 }), 53_100);
    assert.equal(naira(1_234_567), "₦1,234,567");
    assert.equal(naira(59_000), "₦59,000");
  });
});

describe("calculateOrder: The Signature Gift", () => {
  const sig = (quantity: number, deliveryArea: "lagos" | "outside-lagos" | "abroad") => calculateOrder({ quantity, deliveryArea, tier: "signature" });

  it("settings: 99,000 per box, 89,100 for 10 or more", () => {
    assert.equal(GIFT.tiers.signature.boxPrice, 99_000);
    assert.equal(bulkUnitPrice({ boxPrice: GIFT.tiers.signature.boxPrice, bulkDiscountPercent: DEFAULT_GIFT_PRICES.bulkDiscountPercent }), 89_100);
  });

  it("1 box in Lagos: 99,000, free delivery", () => {
    assert.deepEqual(sig(1, "lagos"), { unitPrice: 99_000, boxSubtotal: 99_000, deliveryFee: 0, total: 99_000, quoteNeeded: false, corporate: false, bulkApplied: false, deliveryFees: [0] });
  });

  it("3 boxes outside Lagos: 297,000 + 10,000 flat = 307,000 (the same fee as The ₦59K Gift)", () => {
    const r = sig(3, "outside-lagos");
    assert.equal(r.boxSubtotal, 297_000);
    assert.equal(r.deliveryFee, 10_000);
    assert.equal(r.total, 307_000);
  });

  it("9 boxes: still 99,000 each (bulk starts at 10)", () => {
    const r = sig(9, "lagos");
    assert.equal(r.unitPrice, 99_000);
    assert.equal(r.boxSubtotal, 891_000);
    assert.equal(r.corporate, false);
  });

  it("10 boxes: 89,100 each = 891,000, corporate, delivery quoted (no fee, no total) in Lagos and outside", () => {
    for (const area of ["lagos", "outside-lagos"] as const) {
      assert.deepEqual(sig(10, area), { unitPrice: 89_100, boxSubtotal: 891_000, deliveryFee: null, total: null, quoteNeeded: true, corporate: true, bulkApplied: true, deliveryFees: [null] });
    }
  });

  it("1 box abroad: 99,000, delivery quoted, not corporate", () => {
    const r = sig(1, "abroad");
    assert.equal(r.unitPrice, 99_000);
    assert.equal(r.quoteNeeded, true);
    assert.equal(r.deliveryFee, null);
    assert.equal(r.total, null);
    assert.equal(r.corporate, false);
  });

  it("follows the owner's admin prices for both tiers (fee 15,000; 15% off from 5 boxes)", () => {
    const owner = { outsideLagosFee: 15_000, bulkMinBoxes: 5, bulkDiscountPercent: 15 };
    const s = calculateOrder({ quantity: 5, deliveryArea: "outside-lagos", tier: "signature" }, owner);
    assert.equal(s.unitPrice, 84_150);
    assert.equal(s.quoteNeeded, true);
    const k = calculateOrder({ quantity: 2, deliveryArea: "outside-lagos", tier: "59k" }, owner);
    assert.equal(k.deliveryFee, 15_000);
    assert.equal(k.total, 133_000);
  });
});

describe("delivery fee rules: the same for both tiers", () => {
  // [quantity, area, fee, quote]: free in Lagos, 10,000 flat per address outside Lagos, quoted for 10+ or abroad.
  const cases: [number, "lagos" | "outside-lagos" | "abroad", number | null, boolean][] = [
    [1, "lagos", 0, false],
    [9, "lagos", 0, false],
    [1, "outside-lagos", 10_000, false],
    [9, "outside-lagos", 10_000, false], // flat per address, not per box
    [10, "lagos", null, true],
    [10, "outside-lagos", null, true],
    [1, "abroad", null, true],
    [12, "abroad", null, true],
  ];
  for (const tier of ["59k", "signature"] as const) {
    for (const [quantity, area, fee, quote] of cases) {
      it(`${tier}: ${quantity} box(es) ${area} -> ${fee === null ? "quote" : `fee ${fee}`}`, () => {
        const r = calculateOrder({ quantity, deliveryArea: area, tier });
        assert.equal(r.deliveryFee, fee);
        assert.equal(r.quoteNeeded, quote);
        assert.equal(r.total, fee === null ? null : r.boxSubtotal + fee);
        assert.equal(r.unitPrice, quantity >= 10 ? (tier === "59k" ? 53_100 : 89_100) : GIFT.tiers[tier].boxPrice);
      });
    }
  }
});

describe("christmasWarning: only when the ORDER is placed after the cut-off (Lagos time)", () => {
  const dec10 = new Date("2026-12-10T10:00:00+01:00");
  const dec21 = new Date("2026-12-21T09:00:00+01:00");
  const dec24 = new Date("2026-12-24T09:00:00+01:00");
  const warn = { tone: "warn", text: CHRISTMAS_WARNING };
  const on23 = "2026-12-23"; // the delivery date asked for in every case below: it must never change the result

  it("order placed 21 Dec, delivery 23 Dec, OUTSIDE Lagos (cut-off 20 Dec): warns", () => {
    assert.deepEqual(christmasWarning({ area: "outside-lagos", preferredDate: on23, now: dec21 }), warn);
  });
  it("order placed 21 Dec, delivery 23 Dec, LAGOS (cut-off 23 Dec): no warning", () => {
    assert.equal(christmasWarning({ area: "lagos", preferredDate: on23, now: dec21 }), null);
  });
  it("order placed 10 Dec, delivery 23 Dec, OUTSIDE Lagos: no warning (a date after the 20 Dec cut-off is fine)", () => {
    assert.equal(christmasWarning({ area: "outside-lagos", preferredDate: on23, now: dec10 }), null);
  });
  it("order placed 10 Dec, delivery 23 Dec, LAGOS: no warning", () => {
    assert.equal(christmasWarning({ area: "lagos", preferredDate: on23, now: dec10 }), null);
  });
  it("order placed 24 Dec, LAGOS: warns", () => {
    assert.deepEqual(christmasWarning({ area: "lagos", now: dec24 }), warn);
  });
  it("cut-off days themselves are still in time: 20 Dec 23:30 outside Lagos, 23 Dec 23:30 in Lagos", () => {
    assert.equal(christmasWarning({ area: "outside-lagos", now: new Date("2026-12-20T23:30:00+01:00") }), null);
    assert.equal(christmasWarning({ area: "lagos", now: new Date("2026-12-23T23:30:00+01:00") }), null);
  });
  it("the first minute after the cut-off day warns: 21 Dec 00:00 outside Lagos, 24 Dec 00:00 in Lagos", () => {
    assert.deepEqual(christmasWarning({ area: "outside-lagos", now: new Date("2026-12-21T00:00:00+01:00") }), warn);
    assert.deepEqual(christmasWarning({ area: "lagos", now: new Date("2026-12-24T00:00:00+01:00") }), warn);
  });
  it("delivery dates after the cut-off on an order placed in time never warn (24, 28, 31 Dec)", () => {
    for (const d of ["2026-12-24", "2026-12-28", "2026-12-31"]) {
      assert.equal(christmasWarning({ area: "outside-lagos", preferredDate: d, now: dec10 }), null, d);
      assert.equal(christmasWarning({ area: "lagos", preferredDate: d, now: dec10 }), null, d);
    }
  });
  it("a delivery date on or before the cut-off does not hide the warning on a late order", () => {
    assert.deepEqual(christmasWarning({ area: "outside-lagos", preferredDate: "2026-12-21", now: dec21 }), warn);
  });
  it("no area chosen yet: nothing", () => {
    assert.equal(christmasWarning({ area: "", now: dec24 }), null);
  });
  it("uses Lagos time, not UTC: 23:30 UTC on 20 Dec is already 21 Dec in Lagos", () => {
    const now = new Date("2026-12-20T23:30:00Z");
    assert.equal(lagosToday(now), "2026-12-21");
    assert.equal(christmasWarning({ area: "outside-lagos", now })?.tone, "warn");
  });
  it("abroad: information note, no cut-off", () => {
    assert.deepEqual(christmasWarning({ area: "abroad", now: dec21 }), { tone: "info", text: ABROAD_DELIVERY_NOTE });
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
