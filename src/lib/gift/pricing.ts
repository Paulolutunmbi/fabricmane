/**
 * Gift order pricing. Pure and shared: the form shows it live, and the server recalculates every order with it
 * (totals sent by the browser are never trusted). The box price comes from the TIER (settings), the delivery fee and
 * bulk discount from the owner's prices; the browser only ever sends the tier id.
 */
import { lagosToday } from "./dates";
import { bulkUnitPrice, DEFAULT_GIFT_PRICES, GIFT, type DeliveryArea, type GiftPrices, type GiftSettings, type GiftTierId } from "./settings";

export interface OrderPricing {
  unitPrice: number;
  boxSubtotal: number;
  /** 0 in Lagos, the flat fee outside Lagos, null when the delivery is quoted on WhatsApp. */
  deliveryFee: number | null;
  /** Null when the delivery is quoted: a quote order shows only the box subtotal. */
  total: number | null;
  quoteNeeded: boolean;
  /** 10 or more boxes. */
  corporate: boolean;
  bulkApplied: boolean;
  /** The fee of each delivery address, in order (0 Lagos, the flat fee outside Lagos, null abroad or quoted). */
  deliveryFees: (number | null)[];
}

/**
 * Prices one order. `tier` picks the box price (The ₦59K Gift 59,000, The Signature Gift 99,000); `prices` are the
 * owner's current delivery fee and bulk discount (admin "Gift prices"), the same for both tiers.
 */
export function calculateOrder(
  { quantity, deliveryArea, tier, deliveries }: { quantity: number; deliveryArea: DeliveryArea; tier: GiftTierId; deliveries?: { area: DeliveryArea }[] },
  prices: GiftPrices = DEFAULT_GIFT_PRICES,
): OrderPricing {
  const settings = { ...prices, boxPrice: GIFT.tiers[tier].boxPrice };
  const corporate = quantity >= settings.bulkMinBoxes;
  const unitPrice = corporate ? bulkUnitPrice(settings) : settings.boxPrice;
  const boxSubtotal = unitPrice * quantity;
  // One entry per delivery address. A bulk order is one address, quoted by hand. Lagos is free, each address outside
  // Lagos adds the flat fee, and any address abroad makes the whole delivery fee "to be confirmed".
  const areas = corporate || !deliveries?.length ? [deliveryArea] : deliveries.map((d) => d.area);
  const deliveryFees = areas.map((a) => (corporate || a === "abroad" ? null : a === "lagos" ? 0 : settings.outsideLagosFee));
  const quoteNeeded = corporate || deliveryFees.some((x) => x === null);
  const deliveryFee = quoteNeeded ? null : deliveryFees.reduce<number>((sum, x) => sum + (x ?? 0), 0);
  const total = deliveryFee === null ? null : boxSubtotal + deliveryFee;
  return { unitPrice, boxSubtotal, deliveryFee, total, quoteNeeded, corporate, bulkApplied: corporate, deliveryFees };
}

/** "₦59,000". Written by hand (not toLocaleString) so the server and every browser print exactly the same text. */
export function naira(amount: number): string {
  return `₦${String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

/** "₦10k" for round thousands (the delivery line), otherwise the full amount. */
export function nairaShort(amount: number): string {
  return amount % 1000 === 0 ? `₦${amount / 1000}k` : naira(amount);
}

export const CHRISTMAS_WARNING = "Christmas delivery can no longer be guaranteed for this order.";
export const ABROAD_DELIVERY_NOTE = "Delivery time abroad is confirmed together with the delivery cost.";

/**
 * The Christmas cut-off note. Never blocks an order.
 *  - Lagos / Outside Lagos: a warning ONLY when the order is placed after the area's cut-off (today, Lagos time,
 *    is later than 23 Dec in Lagos or 20 Dec outside Lagos). The preferred delivery date never triggers it: an order
 *    placed in time is fine whatever date the buyer picks.
 *  - Abroad: no cut-off, an information note instead.
 */
export function christmasWarning(
  // preferredDate is accepted so callers can pass the whole order, but it NEVER changes the result (see above).
  { area, now = new Date() }: { area: DeliveryArea | "" | null | undefined; preferredDate?: string | null; now?: Date },
  settings: Pick<GiftSettings, "cutoffs"> = GIFT,
): { tone: "warn" | "info"; text: string } | null {
  if (!area) return null;
  if (area === "abroad") return { tone: "info", text: ABROAD_DELIVERY_NOTE };
  const cutoff = area === "lagos" ? settings.cutoffs.lagos : settings.cutoffs.outsideLagos;
  return lagosToday(now) > cutoff ? { tone: "warn", text: CHRISTMAS_WARNING } : null;
}
