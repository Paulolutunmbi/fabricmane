/** "Only 3 left" or "Sold out", from the live stock. Shows nothing while the stock is not known: never a guess. */
export function StockNote({ left, className = "" }: { left: number | undefined; className?: string }) {
  if (left === undefined) return null;
  return <span className={`font-bold ${left === 0 ? "text-muted" : "text-brand-dark"} ${className}`}>{left === 0 ? "Sold out" : `Only ${left} left`}</span>;
}
