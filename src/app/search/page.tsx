import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogueLayout } from "@/components/CatalogueLayout";
import { CatalogueSkeleton } from "@/components/CatalogueSkeleton";
import { ErrorState } from "@/components/ErrorState";
import { FabricGrid } from "@/components/FabricGrid";
import { SearchForm } from "@/components/SearchForm";
import { SIDEBAR_GRID_CLASS } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { countSearch, searchFabrics } from "@/lib/fabrics";
import { parseSort } from "@/lib/sort";
import { searchText } from "@/lib/validation";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

async function Results({ searchParams }: Props) {
  const sp = await searchParams;
  const parsed = searchText.safeParse(Array.isArray(sp.q) ? sp.q[0] : sp.q);
  const q = parsed.success ? parsed.data : "";
  const sort = parseSort(sp.sort);

  if (!q) {
    return (
      <div className="wrap pt-8 sm:pt-12">
        <h1 className="mb-6 text-4xl sm:text-5xl">Search</h1>
        <SearchForm className="max-w-xl" />
        <p className="mt-10 text-muted">Type a fabric type or name, for example lace, velvet or men.</p>
      </div>
    );
  }

  const data = await attempt(() => Promise.all([searchFabrics(q, 1, sort), countSearch(q)]));
  const [first, count] = data ?? [];

  return (
    <CatalogueLayout
      title="Search"
      intro={<SearchForm className="max-w-xl" defaultValue={q} />}
      active=""
      sort={sort}
      countLabel={count === undefined ? undefined : `${count} ${count === 1 ? "result" : "results"} for “${q}”`}
    >
      {!first ? (
        <ErrorState title="Search is not available just now" />
      ) : first.items.length ? (
        <FabricGrid key={`${q}-${sort}`} initial={first.items} hasMore={first.hasMore} q={q} sort={sort} gridClass={SIDEBAR_GRID_CLASS} eagerCount={4} />
      ) : (
        <p className="py-12 text-muted">No fabrics found for “{q}”. Try a shorter word, or browse by fabric type.</p>
      )}
    </CatalogueLayout>
  );
}

export default function SearchPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<CatalogueSkeleton />}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}
