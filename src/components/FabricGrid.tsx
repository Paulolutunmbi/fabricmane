"use client";

import { useState } from "react";
import type { FabricCardData, FabricPage } from "@/lib/fabric-types";
import type { SortKey } from "@/lib/sort";
import { FabricCard } from "./FabricCard";
import { CardSkeleton, GRID_CLASS } from "./Skeletons";

interface Props {
  /** First page, already rendered on the server. */
  initial: FabricCardData[];
  hasMore: boolean;
  /** Category slug; omit for "all fabrics". */
  category?: string;
  /** Search text; takes the place of the category when set. */
  q?: string;
  /** Sort order of this list; "Load more" asks the server for the next page in the same order. */
  sort?: SortKey;
  /** Seed for the randomized all-fabrics default order. */
  randomSeed?: number;
  /** Grid classes (the sidebar layout uses fewer columns). */
  gridClass?: string;
  /** Cards in the first row load eagerly (above the fold); everything else lazy-loads. */
  eagerCount?: number;
}

/** Grid with a "Load more" button. Images are lazy-loaded by next/image; only the first row is eager. */
export function FabricGrid({
  initial,
  hasMore,
  category,
  q,
  sort = "default",
  randomSeed,
  gridClass = GRID_CLASS,
  eagerCount = 0,
}: Props) {
  const [items, setItems] = useState(initial);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(hasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function loadMore() {
    setLoading(true);
    setError(false);
    try {
      const params = new URLSearchParams({ page: String(page + 1) });
      if (sort !== "default") params.set("sort", sort);
      if (randomSeed !== undefined) params.set("randomSeed", String(randomSeed));
      if (q) params.set("q", q);
      else if (category) params.set("category", category);
      const res = await fetch(`/api/fabrics?${params}`);
      if (!res.ok) throw new Error("bad response");
      const next = (await res.json()) as FabricPage;
      const seen = new Set(items.map((i) => i.fabricId));
      setItems([...items, ...next.items.filter((i) => !seen.has(i.fabricId))]);
      setPage(page + 1);
      setMore(next.hasMore);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className={gridClass}>
        {items.map((fabric, i) => (
          <div key={fabric.fabricId} className={i >= initial.length ? "card-enter" : undefined}>
            <FabricCard fabric={fabric} eager={i < eagerCount} />
          </div>
        ))}
        {loading && Array.from({ length: 4 }, (_, i) => <CardSkeleton key={`s${i}`} />)}
      </div>

      <div className="mt-10 flex flex-col items-center gap-3" aria-live="polite">
        {error && <p className="text-sm text-[#B3261E]">Could not load more fabrics. Please try again.</p>}
        {more && (
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="rounded-full border-[1.5px] border-ink px-7 py-3 text-sm font-bold transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
          >
            {loading ? "Loading..." : "Load more"}
          </button>
        )}
        {!more && items.length > 0 && <p className="text-sm text-muted">You have seen all {items.length} fabrics here.</p>}
      </div>
    </div>
  );
}
