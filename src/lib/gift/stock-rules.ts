/**
 * What is left to sell. Pure (tested); the reading of orders is in stock.ts.
 * The two gifts have SEPARATE stock and never touch each other's:
 *   The ₦59K Gift ........ GIFT.maxBoxes, minus ₦59K orders
 *   The Signature Gift ... every type's own `stock` (signature-options.ts), minus the boxes of exactly that type
 */
import { unitsFromText } from "./gift-text";
import { boxesLeftFrom, countsTowardsLimit, holdsStock } from "./lifecycle";
import { GIFT, type GiftTierId } from "./settings";
import { SIGNATURE_CHOICES, signatureChoice } from "./signature-options";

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
  /** Boxes left of every Signature type, by type id. */
  types: Record<string, number>;
}

export function stockFrom(rows: StockRow[], now: Date): Stock {
  let boxes59k = 0;
  let unmatched = 0; // Signature boxes whose text names no known type: they still use up the Signature total
  const used: Record<string, number> = {};
  for (const r of rows) {
    if (!Number.isFinite(r.quantity) || r.quantity <= 0) continue;
    if (r.giftTier !== "signature") {
      if (countsTowardsLimit(r, now)) boxes59k += r.quantity;
      continue;
    }
    if (!holdsStock(r, now)) continue;
    const units = unitsFromText(r.giftOption, r.quantity);
    for (const [id, n] of Object.entries(units)) used[id] = (used[id] ?? 0) + n;
    unmatched += Math.max(0, r.quantity - Object.values(units).reduce((a, b) => a + b, 0));
  }
  const types = Object.fromEntries(SIGNATURE_CHOICES.map((c) => [c.id, Math.max(0, c.stock - (used[c.id] ?? 0))]));
  const signature = Math.max(0, Object.values(types).reduce((a, b) => a + b, 0) - unmatched);
  return { tiers: { "59k": boxesLeftFrom(boxes59k), signature }, types };
}

/** Why an order cannot be filled from this stock (error per form field), or null when it can. */
export function stockError(order: { giftTier: GiftTierId; quantity: number; gifts: string[] }, stock: Stock): { field: "form" | "quantity" | "gifts"; message: string } | null {
  const left = stock.tiers[order.giftTier];
  if (left === 0) return { field: "form", message: `${GIFT.tiers[order.giftTier].name} is sold out.` };
  if (order.giftTier === "signature") {
    for (const id of new Set(order.gifts)) {
      const have = stock.types[id] ?? 0;
      const want = order.gifts.filter((g) => g === id).length;
      const name = signatureChoice(id)?.name ?? id;
      if (have === 0) return { field: "gifts", message: `${name} is sold out. Please choose another.` };
      if (want > have) return { field: "gifts", message: `Only ${have} left of ${name}. Please choose another for the other ${want - have === 1 ? "box" : "boxes"}.` };
    }
  }
  return order.quantity > left ? { field: "quantity", message: `Only ${left} left.` } : null;
}
