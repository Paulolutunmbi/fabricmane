/** Price basis labels, shown next to the price (see docs/prd.md section 5.6). */
const BASIS_LABELS: Record<string, string> = {
  "5yards": "for 5 yards",
  "4yards": "for 4 yards",
  yard: "per yard",
  set: "per set",
};

/** Any "<n>yards" basis not listed above ("6yards", "3yards") reads "for n yards". */
function basisLabel(unit: string | null): string | undefined {
  if (!unit) return undefined;
  const m = /^(\d+)yards$/.exec(unit);
  return BASIS_LABELS[unit] ?? (m ? `for ${m[1]} yards` : undefined);
}

/** "₦162,000 · for 5 yards", or "Enquire for Price" when there is no price. Never invents a price. */
export function formatPrice(price: number | null, priceUnit: string | null): string {
  if (price == null) return "Enquire for Price";
  const amount = `₦${price.toLocaleString("en-NG")}`;
  const basis = basisLabel(priceUnit);
  return basis ? `${amount} · ${basis}` : amount;
}

/** How many yards each price basis covers. Sets (and anything else) have no yard equivalent. */
const YARDS_PER_BASIS: Record<string, number> = { "5yards": 5, "4yards": 4, yard: 1 };

/**
 * Per-yard equivalent used only to sort by price (stored as `priceSort`): 5 yards / 5, 4 yards / 4, per yard as is.
 * Null for sets and for "Enquire for Price", which always sort last. It is never shown to visitors.
 */
export function pricePerYard(price: number | null, priceUnit: string | null): number | null {
  if (price == null || !priceUnit) return null;
  const n = /^(\d+)yards$/.exec(priceUnit);
  const yards = YARDS_PER_BASIS[priceUnit] ?? (n ? Number(n[1]) : undefined);
  return yards ? Math.round((price / yards) * 100) / 100 : null;
}
