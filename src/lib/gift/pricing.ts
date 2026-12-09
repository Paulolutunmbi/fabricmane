/**
 * Gift order pricing. Pure and shared: the form shows it live, and the server recalculates every order with it
 * (totals sent by the browser are never trusted). All numbers come from the settings.
 */
import { lagosToday } from "./dates";
import { bulkUnitPrice, GIFT, type DeliveryArea, type GiftSettings } from "./settings";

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
}

type PricingSettings = Pick<GiftSettings, "boxPrice" | "bulkMinBoxes" | "bulkDiscountPercent" | "outsideLagosFee">;

export function calculateOrder(
  { quantity, deliveryArea }: { quantity: number; deliveryArea: DeliveryArea },
  settings: PricingSettings = GIFT,
): OrderPricing {
  const corporate = quantity >= settings.bulkMinBoxes;
  const unitPrice = corporate ? bulkUnitPrice(settings) : settings.boxPrice;
  const boxSubtotal = unitPrice * quantity;
  const quoteNeeded = corporate || deliveryArea === "abroad";
  const deliveryFee = quoteNeeded ? null : deliveryArea === "lagos" ? 0 : settings.outsideLagosFee;
  const total = deliveryFee === null ? null : boxSubtotal + deliveryFee;
  return { unitPrice, boxSubtotal, deliveryFee, total, quoteNeeded, corporate, bulkApplied: corporate };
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
 *  - Lagos / Outside Lagos: a warning when today (Lagos time) is after the area's cut-off, or the preferred
 *    delivery date is later than it.
 *  - Abroad: no cut-off, an information note instead.
 */
export function christmasWarning(
  { area, preferredDate, now = new Date() }: { area: DeliveryArea | "" | null | undefined; preferredDate?: string | null; now?: Date },
  settings: Pick<GiftSettings, "cutoffs"> = GIFT,
): { tone: "warn" | "info"; text: string } | null {
  if (!area) return null;
  if (area === "abroad") return { tone: "info", text: ABROAD_DELIVERY_NOTE };
  const cutoff = area === "lagos" ? settings.cutoffs.lagos : settings.cutoffs.outsideLagos;
  const today = lagosToday(now);
  if (today > cutoff || (preferredDate && preferredDate > cutoff)) return { tone: "warn", text: CHRISTMAS_WARNING };
  return null;
}
