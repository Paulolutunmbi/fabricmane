import { BrowseSidebar } from "./BrowseSidebar";
import { CategoryChips } from "./CategoryChips";
import { SortSelect } from "./SortSelect";
import type { SortKey } from "@/lib/sort";

interface Props {
  title: string;
  /** Short line or search form under the title. */
  intro?: React.ReactNode;
  /** Category slug, "all", or "" (search): which Browse item is highlighted. */
  active: string;
  sort: SortKey;
  /** "440 lace fabrics", "12 results for ...". Left of the sort dropdown. */
  countLabel?: string;
  children: React.ReactNode;
}

/**
 * Shared layout of the category pages, All fabrics and search: title, Browse sidebar on desktop (a horizontal
 * scroller of categories on phones), a toolbar with the result count and the sort dropdown, then the grid.
 */
export function CatalogueLayout({ title, intro, active, sort, countLabel, children }: Props) {
  return (
    <div className="wrap pt-8 sm:pt-14">
      <h1 className="text-4xl sm:text-5xl">{title}</h1>
      {intro && <div className="mt-2 text-muted">{intro}</div>}

      <div className="mt-6 lg:hidden">
        <CategoryChips active={active} sort={sort} />
      </div>

      <div className="mt-8 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
        <aside className="hidden lg:block">
          <div className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto overscroll-contain pr-2">
            <BrowseSidebar active={active} sort={sort} />
          </div>
        </aside>

        <div>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <p className="text-sm text-muted" aria-live="polite">
              {countLabel ?? ""}
            </p>
            <SortSelect value={sort} />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
