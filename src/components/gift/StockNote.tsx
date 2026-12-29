/** "Only 3 left" or "Sold out" (or `empty`, when something else can still be ordered), from the live stock. Shows nothing while the stock is not known: never a guess. */
export function StockNote({ left, className = "", empty = "Sold out" }: { left: number | undefined; className?: string; empty?: string }) {
  if (left === undefined) return null;
  return <span className={`font-bold ${left === 0 ? "text-muted" : "text-brand-dark"} ${className}`}>{left === 0 ? empty : `Only ${left} left`}</span>;
}
