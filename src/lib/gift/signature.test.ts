/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customerGiftText, giftOptionText, unitsFromText } from "./gift-text";
import { isTestBuyer } from "./GiftOrder";
import { GIFT } from "./settings";
import { SIGNATURE_CHOICES, SIGNATURES } from "./signature-options";
import { stockError, stockFrom } from "./stock-rules";

const ASH = "merino-premium-wool-ash-grey";
const MINT = "premium-damask-ice-mint";
const NOW = new Date("2026-12-24T18:00:00+01:00");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const row = (giftOption: string, quantity = 1, paymentStatus = "Awaiting payment", h = 1) => ({ giftTier: "signature" as const, giftOption, quantity, paymentStatus, createdAt: ago(h) });
const k59 = (quantity: number) => ({ ...row("The Grace", quantity), giftTier: "59k" as const });
const mint = "Signature 2: Premium Damask Ice Mint";

describe("Signature config", () => {
  it("17 types, unique ids and names, no name begins another, Signature number never in a customer name", () => {
    assert.equal(SIGNATURE_CHOICES.length, 17);
    assert.deepEqual(SIGNATURES.map((s) => s.types.length), [6, 3, 1, 6, 1]);
    assert.equal(new Set(SIGNATURE_CHOICES.map((c) => c.id)).size, 17);
    for (const a of SIGNATURE_CHOICES) {
      assert.ok(!/signature|_|\.|close/i.test(a.name), a.name);
      for (const b of SIGNATURE_CHOICES) assert.ok(a === b || !b.label.startsWith(a.label), `${a.label} / ${b.label}`);
    }
  });
  it("Signature 3 reuses the video of Signature 2", () => assert.equal(SIGNATURES[2].video.publicId, SIGNATURES[1].video.publicId));
});

describe("saved text", () => {
  it("same, mixed, and mixed over several addresses; customers never see the Signature number", () => {
    assert.equal(giftOptionText([ASH, ASH]), "Signature 1: Merino Premium Wool Ash Grey");
    const mixed = giftOptionText([ASH, MINT, ASH]);
    assert.equal(mixed, `Signature 1: Merino Premium Wool Ash Grey × 2; ${mint} × 1`);
    assert.equal(customerGiftText(mixed), "Merino Premium Wool Ash Grey × 2; Premium Damask Ice Mint × 1");
    assert.equal(giftOptionText([ASH, MINT], [1, 2]), `Address 1: Signature 1: Merino Premium Wool Ash Grey × 1; Address 2: ${mint} × 1`);
  });
  it("reads back into boxes per type, for every type and layout", () => {
    for (const c of SIGNATURE_CHOICES) assert.deepEqual(unitsFromText(c.label, 3), { [c.id]: 3 });
    assert.deepEqual(unitsFromText(giftOptionText([ASH, MINT, ASH]), 3), { [ASH]: 2, [MINT]: 1 });
    assert.deepEqual(unitsFromText(giftOptionText([ASH, MINT, ASH], [1, 1, 2]), 3), { [ASH]: 2, [MINT]: 1 });
    assert.deepEqual(unitsFromText("The Grace", 2), {});
  });
});

describe("stock", () => {
  it("full stock: 43 Signature boxes (30, 3, 1, 6, 3) and the ₦59K limit, separately", () => {
    assert.deepEqual(stockFrom([], NOW).tiers, { "59k": GIFT.maxBoxes, signature: 43 });
    assert.deepEqual(SIGNATURES.map((s) => s.types.reduce((n, x) => n + x.stock, 0)), [30, 3, 1, 6, 3]);
  });
  it("unpaid orders hold for 48 hours, paid for good, expired and cancelled not at all", () => {
    const left = (status: string, h: number) => stockFrom([row(mint, 1, status, h)], NOW).types[MINT];
    assert.deepEqual([left("Awaiting payment", 47), left("Awaiting payment", 49), left("Paid", 400), left("Expired", 1), left("Cancelled", 1)], [0, 1, 0, 1, 1]);
  });
  it("a quote order holds its fabric while it is being quoted", () => {
    assert.equal(stockFrom([row(mint, 1, GIFT.paymentStatus.awaitingQuote, 2)], NOW).types[MINT], 0);
    assert.equal(stockFrom([row(mint, 1, GIFT.paymentStatus.awaitingQuote, 60)], NOW).types[MINT], 1);
  });
  it("the two gifts never use each other's stock", () => {
    const only59 = stockFrom([k59(70)], NOW);
    assert.deepEqual([only59.tiers["59k"], only59.tiers.signature], [GIFT.maxBoxes - 70, 43]);
    const onlySig = stockFrom([row("Signature 1: Merino Premium Wool Ash Grey", 5)], NOW);
    assert.deepEqual([onlySig.tiers["59k"], onlySig.tiers.signature, onlySig.types[ASH]], [GIFT.maxBoxes, 38, 0]);
    assert.equal(stockFrom([k59(GIFT.maxBoxes)], NOW).tiers.signature, 43, "₦59K sold out: Signature still on sale");
  });
  it("an old Signature order with no known type still uses up the Signature total", () => {
    const s = stockFrom([row("Signature 1", 2)], NOW);
    assert.deepEqual([s.tiers.signature, s.types[ASH], s.tiers["59k"]], [41, 5, GIFT.maxBoxes]);
  });
  it("refuses a sold-out type, too many of one type, and too many boxes", () => {
    const sig = (gifts: string[]) => ({ giftTier: "signature" as const, quantity: gifts.length, gifts });
    const s = stockFrom([row(mint)], NOW);
    assert.equal(stockError(sig([MINT]), s)?.message, "Premium Damask Ice Mint is sold out. Please choose another.");
    assert.equal(stockError(sig(Array(6).fill(ASH)), s)?.field, "gifts");
    assert.equal(stockError(sig(Array(5).fill(ASH)), s), null);
    const s2 = stockFrom([k59(GIFT.maxBoxes - 1)], NOW);
    assert.equal(stockError({ giftTier: "59k", quantity: 2, gifts: [] }, s2)?.message, "Only 1 left.");
    assert.equal(stockError({ giftTier: "59k", quantity: 1, gifts: [] }, stockFrom([k59(GIFT.maxBoxes)], NOW))?.field, "form");
  });
  it("only the exact test name marks a test order", () => {
    assert.ok(isTestBuyer(" test - do not process "));
    assert.ok(!isTestBuyer("Test Buyer"));
  });
});
