/**
 * What is left to sell. Pure (tested); the reading of orders is in stock.ts.
 * The two gifts have SEPARATE stock and never touch each other's:
 * Every colour or type has its own `stock` (signature-options.ts), minus the boxes of exactly that one. A tier's number
 * is the sum of its colours. The Celebrant has no limit: it is never sold out and is in no number.
 */
import { unitsFromText } from "./gift-text";
import { holdsStock } from "./lifecycle";
import { GIFT, GIFT_TIER_IDS, type GiftTierId } from "./settings";
import { GIFT_CHOICES, giftChoice, NO_COLOUR_GIFTS } from "./signature-options";

export interface StockRow {
  quantity: number;
  paymentStatus: string;
  createdAt: Date;
  /** Orders from before the tiers have none: ₦59K. */
  giftTier?: GiftTierId;
  giftOption: string;
}

export interface Stock {
  /** Boxes left in each tier, counted separately. */
  tiers: Record<GiftTierId, number>;
  /** Boxes left of every colour and type that has a limit, by id. */
  types: Record<string, number>;
}

export function stockFrom(rows: StockRow[], now: Date): Stock {
  let unmatched = 0; // Signature boxes whose text names no known type: they still use up the Signature total
  const used: Record<string, number> = {};
  for (const r of rows) {
    if (!Number.isFinite(r.quantity) || r.quantity <= 0) continue;
    if (!holdsStock(r, now)) continue;
    const units = unitsFromText(r.giftOption, r.quantity);
    for (const [id, n] of Object.entries(units)) used[id] = (used[id] ?? 0) + n;
    // A ₦59K order from before the colours (only "The Grace") says no colour: it takes nothing off the shelf.
    if (r.giftTier === "signature") unmatched += Math.max(0, r.quantity - Object.values(units).reduce((a, b) => a + b, 0));
  }
  const limited = GIFT_CHOICES.flatMap((c) => (c.stock === null ? [] : [{ id: c.id, tier: c.tier, left: Math.max(0, c.stock - (used[c.id] ?? 0)) }]));
  const sum = (tier: GiftTierId) => limited.reduce((n, c) => (c.tier === tier ? n + c.left : n), 0);
  return {
    tiers: { "59k": sum("59k"), signature: Math.max(0, sum("signature") - unmatched) },
    types: Object.fromEntries(limited.map((c) => [c.id, c.left])),
  };
}

/** The gifts of a tier that can always be ordered (no limit). */
const unlimited = (tier: GiftTierId) => NO_COLOUR_GIFTS.filter((g) => g.tier === tier);

/** Nothing at all left to order in this tier. */
export const tierSoldOut = (stock: Stock, tier: GiftTierId): boolean => stock.tiers[tier] === 0 && unlimited(tier).length === 0;
export const allSoldOut = (stock: Stock): boolean => GIFT_TIER_IDS.every((t) => tierSoldOut(stock, t));

/** What a tier says when its number is 0: "Sold out", or what can still be ordered. */
export const emptyTierText = (tier: GiftTierId): string => (unlimited(tier).length ? `Only ${unlimited(tier).map((g) => g.name).join(", ")} left` : "Sold out");

/** Why an order cannot be filled from this stock (error per form field), or null when it can. */
export function stockError(order: { giftTier: GiftTierId; quantity: number; gifts: string[] }, stock: Stock): { field: "form" | "quantity" | "gifts"; message: string } | null {
  const limited = order.gifts.filter((id) => giftChoice(id)?.stock !== null);
  if (limited.length === 0 && order.gifts.length > 0) return null;
  const left = stock.tiers[order.giftTier];
  if (tierSoldOut(stock, order.giftTier)) return { field: "form", message: `${GIFT.tiers[order.giftTier].name} is sold out.` };
  for (const id of new Set(limited)) {
    const have = stock.types[id] ?? 0;
    const want = limited.filter((g) => g === id).length;
    const name = giftChoice(id)?.name ?? id;
    if (have === 0) return { field: "gifts", message: `${name} is sold out. Please choose another.` };
    if (want > have) return { field: "gifts", message: `Only ${have} left of ${name}. Please choose another for the other ${want - have === 1 ? "box" : "boxes"}.` };
  }
  return limited.length > left ? { field: "quantity", message: `Only ${left} left.` } : null;
}
