/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { giftCounterId, giftRef, giftTestMode } from "./GiftOrder";
import { sheetTarget } from "./sheets";

describe("order references", () => {
  it("real orders get GIFT- from the giftOrder counter", () => {
    assert.equal(giftRef(false, 1), "GIFT-0001");
    assert.equal(giftCounterId(false), "giftOrder");
  });

  it("test orders get TEST- from their own counter, never a GIFT- number", () => {
    assert.equal(giftRef(true, 2), "TEST-0002");
    assert.equal(giftCounterId(true), "giftOrderTest");
    assert.notEqual(giftCounterId(true), giftCounterId(false));
  });
});

describe("test mode and Sheet tabs", () => {
  const saved = { mode: process.env.GIFT_TEST_MODE, id: process.env.GIFT_SHEET_ID, tab: process.env.GIFT_SHEET_TAB, testTab: process.env.GIFT_SHEET_TAB_TEST };
  afterEach(() => {
    for (const [k, v] of [["GIFT_TEST_MODE", saved.mode], ["GIFT_SHEET_ID", saved.id], ["GIFT_SHEET_TAB", saved.tab], ["GIFT_SHEET_TAB_TEST", saved.testTab]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("test mode is on only for exactly GIFT_TEST_MODE=1", () => {
    process.env.GIFT_TEST_MODE = "1";
    assert.equal(giftTestMode(), true);
    process.env.GIFT_TEST_MODE = "true";
    assert.equal(giftTestMode(), false);
    delete process.env.GIFT_TEST_MODE;
    assert.equal(giftTestMode(), false);
  });

  it("real orders go to Orders and test orders to Test orders", () => {
    process.env.GIFT_SHEET_ID = "sheet-id";
    delete process.env.GIFT_SHEET_TAB;
    delete process.env.GIFT_SHEET_TAB_TEST;
    assert.deepEqual(sheetTarget(), { id: "sheet-id", tab: "Orders" });
    assert.deepEqual(sheetTarget(true), { id: "sheet-id", tab: "Test orders" });
  });

  it("no Sheet when GIFT_SHEET_ID is empty", () => {
    process.env.GIFT_SHEET_ID = "";
    assert.equal(sheetTarget(true), null);
  });
});
