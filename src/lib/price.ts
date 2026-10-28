/** Price basis labels, shown next to the price (see docs/prd.md section 5.6). */
const BASIS_LABELS: Record<string, string> = {
  "5yards": "for 5 yards",
  "4yards": "for 4 yards",
  yard: "per yard",
  set: "per set",
};

/** "₦162,000 · for 5 yards", or "Enquire for Price" when there is no price. Never invents a price. */
export function formatPrice(price: number | null, priceUnit: string | null): string {
  if (price == null) return "Enquire for Price";
  const amount = `₦${price.toLocaleString("en-NG")}`;
  const basis = priceUnit ? BASIS_LABELS[priceUnit] : undefined;
  return basis ? `${amount} · ${basis}` : amount;
}
