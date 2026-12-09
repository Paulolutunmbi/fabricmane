import type { OrderPricing } from "@/lib/gift/pricing";
import { naira } from "@/lib/gift/pricing";
import { GIFT } from "@/lib/gift/settings";

export const QUOTE_NOTE = "Delivery will be quoted separately — we'll confirm on WhatsApp.";

/**
 * Itemised amounts of a gift order. Used live in the form (`variant="form"`) and on the confirmation page.
 * A quote order (10+ boxes or abroad) never shows a total: on the confirmation only the box subtotal.
 */
export function OrderSummary({
  quantity,
  pricing,
  variant,
}: {
  quantity: number;
  pricing: Pick<OrderPricing, "unitPrice" | "boxSubtotal" | "deliveryFee" | "total" | "quoteNeeded" | "bulkApplied">;
  variant: "form" | "confirmation";
}) {
  const delivery =
    pricing.deliveryFee === null
      ? variant === "form"
        ? "To be quoted: we'll confirm on WhatsApp"
        : "to be confirmed"
      : pricing.deliveryFee === 0
        ? "Free"
        : naira(pricing.deliveryFee);
  return (
    <div>
      <dl className="divide-y divide-line rounded-[14px] border-[1.5px] border-line">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
          <dt className="text-muted">Boxes</dt>
          <dd className="text-right font-medium">
            {quantity} × {naira(pricing.unitPrice)} = {naira(pricing.boxSubtotal)}
          </dd>
          {pricing.bulkApplied && (
            <dd className="w-full text-sm font-medium text-brand">
              {GIFT.bulkMinBoxes}+ boxes: {GIFT.bulkDiscountPercent}% off, {naira(pricing.unitPrice)} per box
            </dd>
          )}
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
          <dt className="text-muted">Delivery</dt>
          <dd className="text-right font-medium">{delivery}</dd>
        </div>
        {(variant === "form" || pricing.total !== null) && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
            <dt className="font-bold">Total</dt>
            <dd className="text-right text-lg font-extrabold">{pricing.total === null ? "to be confirmed" : naira(pricing.total)}</dd>
          </div>
        )}
      </dl>
      {pricing.quoteNeeded && <p className="mt-3 text-sm text-muted">{QUOTE_NOTE}</p>}
    </div>
  );
}
