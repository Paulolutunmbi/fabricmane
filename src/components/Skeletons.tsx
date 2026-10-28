/** Loading placeholders: soft pulse, same proportions as the real cards so nothing jumps. */
export function CardSkeleton() {
  return (
    <div aria-hidden>
      <div className="aspect-[4/5] animate-pulse rounded-[14px] bg-tile" />
      <div className="mt-2.5 space-y-2">
        <div className="h-3 w-16 animate-pulse rounded bg-tile" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-tile" />
        <div className="h-3.5 w-1/2 animate-pulse rounded bg-tile" />
      </div>
    </div>
  );
}

export const GRID_CLASS = "grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4";

/** Grid used next to the Browse sidebar: one column fewer on laptops, four on wide screens. */
export const SIDEBAR_GRID_CLASS = "grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 xl:grid-cols-4";

export function GridSkeleton({ count = 8, className = GRID_CLASS }: { count?: number; className?: string }) {
  return (
    <div className={className} role="status" aria-label="Loading fabrics">
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

export function RowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="snap-row" role="status" aria-label="Loading fabrics">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="w-[44vw] max-w-[220px] sm:w-[220px]">
          <CardSkeleton />
        </div>
      ))}
    </div>
  );
}
