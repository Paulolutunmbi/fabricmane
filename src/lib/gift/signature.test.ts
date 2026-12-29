/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customerGiftText, giftOptionText, unitsFromText } from "./gift-text";
import { isTestBuyer } from "./GiftOrder";
import { hasPhotoSize } from "./photo-sizes";
import { GIFT } from "./settings";
import { GIFT_CHOICES, GIFT_FAMILIES, GIFTS_59K, SIGNATURE_CHOICES, SIGNATURES } from "./signature-options";
import { allSoldOut, emptyTierText, stockError, stockFrom, tierSoldOut } from "./stock-rules";

const ASH = "merino-premium-wool-ash-grey";
const MINT = "premium-damask-ice-mint";
const NOW = new Date("2026-12-24T18:00:00+01:00");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const row = (giftOption: string, quantity = 1, paymentStatus = "Awaiting payment", h = 1) => ({ giftTier: "signature" as const, giftOption, quantity, paymentStatus, createdAt: ago(h) });
const k59 = (giftOption: string, quantity = 1, paymentStatus = "Awaiting payment", h = 1) => ({ ...row(giftOption, quantity, paymentStatus, h), giftTier: "59k" as const });
const ALL_59K = GIFTS_59K.flatMap((g) => g.types.map((t) => k59(t.name, t.stock)));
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
  it("Signature 3 reuses the video of Signature 2", () => assert.equal(SIGNATURES[2].videos[0].publicId, SIGNATURES[1].videos[0].publicId));
  it("Premium Damask's cover picture is Ice Mint", () => assert.equal(SIGNATURES[1].types[0].id, MINT));
});

describe("The ₦59K Gift config", () => {
  it("colours, quantities and names as approved", () => {
    assert.deepEqual(GIFTS_59K.flatMap((g) => g.types.map((t) => [t.name, t.stock])), [
      ["The Matriarch: Black", 5], ["The Matriarch: Blush Pink", 5], ["The Matriarch: Butter Yellow", 5], ["The Matriarch: Pearl Silver", 5],
      ["The Grace: White", 5], ["The New Dawn: Cream", 10], ["The New Dawn: White", 10],
    ]);
  });
  it("every card of the page is a gift with colours or a gift without a limit", () => {
    for (const o of GIFT.tiers["59k"].options) assert.ok(GIFT_CHOICES.some((c) => c.tier === "59k" && (c.slug === o.slug || (c.id === o.slug && c.stock === null))), o.slug);
    assert.deepEqual(GIFTS_59K.map((g) => g.name), GIFTS_59K.map((g) => GIFT.tiers["59k"].options.find((o) => o.slug === g.slug)?.name));
  });
  it("every photo has its size, so its border fits it", () => {
    for (const f of GIFT_FAMILIES) for (const id of [...f.types.map((t) => t.photo), ...f.images.map((i) => i.publicId)]) assert.ok(hasPhotoSize(id), id);
  });
  it("ids are unique over both gifts, and no saved text is part of another", () => {
    assert.equal(new Set(GIFT_CHOICES.map((c) => c.id)).size, GIFT_CHOICES.length);
    assert.equal(new Set(GIFT_FAMILIES.map((f) => f.slug)).size, GIFT_FAMILIES.length);
    for (const a of GIFT_CHOICES) for (const b of GIFT_CHOICES) assert.ok(a === b || !b.label.toLowerCase().includes(a.label.toLowerCase()), `${a.label} / ${b.label}`);
  });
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
    for (const c of GIFT_CHOICES) assert.deepEqual(unitsFromText(c.label, 3), { [c.id]: 3 });
    const mixed59 = giftOptionText(["matriarch-black", "celebrant", "matriarch-black"], [1, 1, 2]);
    assert.equal(mixed59, "Address 1: The Celebrant × 1; Address 1: The Matriarch: Black × 1; Address 2: The Matriarch: Black × 1");
    assert.deepEqual(unitsFromText(mixed59, 3), { celebrant: 1, "matriarch-black": 2 });
    assert.deepEqual(unitsFromText(giftOptionText([ASH, MINT, ASH]), 3), { [ASH]: 2, [MINT]: 1 });
    assert.deepEqual(unitsFromText(giftOptionText([ASH, MINT, ASH], [1, 1, 2]), 3), { [ASH]: 2, [MINT]: 1 });
    assert.deepEqual(unitsFromText("The Grace", 2), {});
  });
});

describe("stock", () => {
  it("full stock: 43 Signature boxes (30, 3, 1, 6, 3) and 45 ₦59K boxes, separately", () => {
    assert.deepEqual(stockFrom([], NOW).tiers, { "59k": 45, signature: 43 });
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
    const only59 = stockFrom([k59("The Matriarch: Black", 2)], NOW);
    assert.deepEqual([only59.tiers["59k"], only59.types["matriarch-black"], only59.types["matriarch-pearl-silver"], only59.tiers.signature], [43, 3, 5, 43]);
    const onlySig = stockFrom([row("Signature 1: Merino Premium Wool Ash Grey", 5)], NOW);
    assert.deepEqual([onlySig.tiers["59k"], onlySig.tiers.signature, onlySig.types[ASH]], [45, 38, 0]);
    assert.equal(stockFrom(ALL_59K, NOW).tiers.signature, 43, "₦59K sold out: Signature still on sale");
  });
  it("an old Signature order with no known type still uses up the Signature total", () => {
    const s = stockFrom([row("Signature 1", 2)], NOW);
    assert.deepEqual([s.tiers.signature, s.types[ASH], s.tiers["59k"]], [41, 5, 45]);
  });
  it("₦59K: The Celebrant and orders from before the colours use no stock", () => {
    assert.equal(stockFrom([k59("The Celebrant", 60), k59("The Grace", 1), k59("The Celebrant", 2, "Paid", 400)], NOW).tiers["59k"], 45);
  });
  it("₦59K: held for 48 hours, then back on sale; paid for good; quotes hold too", () => {
    const left = (status: string, h: number) => stockFrom([k59("The Grace: White", 2, status, h)], NOW).types["grace-white"];
    assert.deepEqual([left("Awaiting payment", 47), left("Awaiting payment", 49), left("Paid", 400), left("Expired", 1), left(GIFT.paymentStatus.awaitingQuote, 2)], [3, 5, 3, 5, 3]);
  });
  it("₦59K: each colour is refused at zero, The Celebrant never", () => {
    const order = (gifts: string[]) => ({ giftTier: "59k" as const, quantity: gifts.length, gifts });
    const s = stockFrom([k59("The Grace: White", 4), k59("The Matriarch: Black", 5)], NOW);
    assert.equal(stockError(order(["matriarch-black"]), s)?.message, "The Matriarch: Black is sold out. Please choose another.");
    assert.equal(stockError(order(["grace-white", "grace-white"]), s)?.message, "Only 1 left of The Grace: White. Please choose another for the other box.");
    assert.equal(stockError(order(["grace-white", "matriarch-blush-pink"]), s), null);
    const none = stockFrom(ALL_59K, NOW);
    assert.equal(none.tiers["59k"], 0);
    assert.equal(stockError(order(Array(60).fill("celebrant")), none), null);
    assert.equal(stockError(order(["celebrant", "grace-white"]), none)?.field, "gifts");
    assert.deepEqual([tierSoldOut(none, "59k"), allSoldOut(none), emptyTierText("59k"), emptyTierText("signature")], [false, false, "Only The Celebrant left", "Sold out"]);
  });
  it("refuses a sold-out type, too many of one type, and too many boxes", () => {
    const sig = (gifts: string[]) => ({ giftTier: "signature" as const, quantity: gifts.length, gifts });
    const s = stockFrom([row(mint)], NOW);
    assert.equal(stockError(sig([MINT]), s)?.message, "Premium Damask Ice Mint is sold out. Please choose another.");
    assert.equal(stockError(sig(Array(6).fill(ASH)), s)?.field, "gifts");
    assert.equal(stockError(sig(Array(5).fill(ASH)), s), null);
    const none = stockFrom(SIGNATURE_CHOICES.map((c) => row(c.label, c.stock)), NOW);
    assert.equal(stockError(sig([MINT]), none)?.field, "form");
  });
  it("only the exact test name marks a test order", () => {
    assert.ok(isTestBuyer(" test - do not process "));
    assert.ok(!isTestBuyer("Test Buyer"));
  });
});
