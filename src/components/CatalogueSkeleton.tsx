import { GridSkeleton, SIDEBAR_GRID_CLASS } from "./Skeletons";

/** Placeholder while a category / All fabrics / search page loads its list. Same shape as CatalogueLayout. */
export function CatalogueSkeleton() {
  return (
    <div className="wrap pt-8 sm:pt-14" role="status" aria-label="Loading fabrics">
      <div className="h-11 w-48 animate-pulse rounded bg-tile sm:h-14" />
      <div className="mt-3 h-4 w-32 animate-pulse rounded bg-tile" />
      <div className="mt-6 flex gap-3 overflow-hidden lg:hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-10 w-28 shrink-0 animate-pulse rounded-full bg-tile" />
        ))}
      </div>
      <div className="mt-8 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
        <div className="hidden space-y-3 lg:block">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-5 w-full animate-pulse rounded bg-tile" />
          ))}
        </div>
        <div>
          <div className="mb-6 flex justify-between border-b border-line pb-4">
            <div className="h-4 w-24 animate-pulse rounded bg-tile" />
            <div className="h-9 w-44 animate-pulse rounded-full bg-tile" />
          </div>
          <GridSkeleton count={8} className={SIDEBAR_GRID_CLASS} />
        </div>
      </div>
    </div>
  );
}
