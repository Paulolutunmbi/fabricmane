import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GIFT_LABEL_A11Y, GIFT_LABEL_PRICES, GIFT_LABEL_TEXT } from "./label";
import { GIFT } from "./settings";

describe("display label (The ₦59K | ₦99K Gift)", () => {
  it("shows both prices with a pipe, and reads 'and' for screen readers", () => {
    assert.deepEqual(GIFT_LABEL_PRICES, ["₦59K", "₦99K"]);
    assert.equal(GIFT_LABEL_TEXT, "The ₦59K | ₦99K Gift");
    assert.equal(GIFT_LABEL_A11Y, "The ₦59K and ₦99K Gift");
  });
  it("leaves every stored name exactly as it was (the Sheet depends on them)", () => {
    assert.equal(GIFT.name, "The ₦59K Gift");
    assert.equal(GIFT.tiers["59k"].name, "The ₦59K Gift");
    assert.equal(GIFT.tiers.signature.name, "The Signature Gift");
  });
});
