import type { OrderPricing } from "@/lib/gift/pricing";
import { naira } from "@/lib/gift/pricing";

export const QUOTE_NOTE = "Delivery will be quoted separately — we'll confirm on WhatsApp.";

const ROW = "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3";

/**
 * Itemised amounts of a gift order. Used live in the form (`variant="form"`) and on the confirmation page.
 * A quote order (10+ boxes or abroad) never shows a total: on the confirmation only the box subtotal.
 * `areaPending` (form only): no delivery area chosen yet, so delivery and total wait for it.
 * `boxPrice`: the tier's price for one box (to work out the bulk discount shown).
 * `bulkMinBoxes`: the owner's current bulk threshold (admin "Gift prices"); the discount shown is worked out from the
 * unit price itself, so it always matches the amounts above it.
 */
export function OrderSummary({
  quantity,
  pricing,
  variant,
  areaPending = false,
  bulkMinBoxes,
  boxPrice,
}: {
  quantity: number;
  pricing: Pick<OrderPricing, "unitPrice" | "boxSubtotal" | "deliveryFee" | "total" | "quoteNeeded" | "bulkApplied">;
  variant: "form" | "confirmation";
  areaPending?: boolean;
  bulkMinBoxes: number;
  boxPrice: number;
}) {
  const bulkPercent = Math.round(100 - (pricing.unitPrice * 100) / boxPrice);
  const quote = pricing.quoteNeeded; // while the area is pending the form prices it as Lagos, so only 10+ boxes quote
  const delivery = areaPending && !quote
    ? "Choose a delivery area"
    : pricing.deliveryFee === null
      ? variant === "form"
        ? "To be quoted: we'll confirm on WhatsApp"
        : "to be confirmed"
      : pricing.deliveryFee === 0
        ? "Free"
        : naira(pricing.deliveryFee);
  const total = quote ? "to be confirmed" : areaPending || pricing.total === null ? "—" : naira(pricing.total);
  return (
    <div>
      <dl className="divide-y divide-line rounded-[14px] border-[1.5px] border-line bg-white">
        <div className={ROW}>
          <dt className="text-muted">Boxes</dt>
          <dd className="text-right font-medium">
            {quantity} × {naira(pricing.unitPrice)} = {naira(pricing.boxSubtotal)}
          </dd>
          {pricing.bulkApplied && (
            <dd className="w-full text-sm font-medium text-brand">
              {bulkMinBoxes}+ boxes: {bulkPercent}% off, {naira(pricing.unitPrice)} per box
            </dd>
          )}
        </div>
        <div className={ROW}>
          <dt className="text-muted">Delivery</dt>
          <dd className="text-right font-medium">{delivery}</dd>
        </div>
        {(variant === "form" || pricing.total !== null) && (
          <div className={ROW}>
            <dt className="font-bold">Total</dt>
            <dd className="text-right text-lg font-extrabold">{total}</dd>
          </div>
        )}
      </dl>
      {quote && <p className="mt-3 text-sm font-medium">{QUOTE_NOTE}</p>}
    </div>
  );
}
