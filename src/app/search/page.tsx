import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/ErrorState";
import { FabricGrid } from "@/components/FabricGrid";
import { SearchForm } from "@/components/SearchForm";
import { GridSkeleton } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { searchFabrics } from "@/lib/fabrics";
import { searchText } from "@/lib/validation";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

async function Results({ searchParams }: Props) {
  const raw = (await searchParams).q;
  const parsed = searchText.safeParse(Array.isArray(raw) ? raw[0] : raw);
  const q = parsed.success ? parsed.data : "";

  if (!q) {
    return (
      <>
        <SearchForm className="max-w-xl" />
        <p className="mt-10 text-muted">Type a fabric type or name, for example lace, velvet or men.</p>
      </>
    );
  }

  const first = await attempt(() => searchFabrics(q, 1));
  if (!first) {
    return (
      <>
        <SearchForm className="max-w-xl" defaultValue={q} />
        <div className="mt-8">
          <ErrorState title="Search is not available just now" />
        </div>
      </>
    );
  }
  return (
    <>
      <SearchForm className="max-w-xl" defaultValue={q} />
      <p className="mt-6 text-muted" role="status">
        {first.items.length ? `Results for “${q}”` : `No fabrics found for “${q}”. Try a shorter word, or browse by fabric type.`}
      </p>
      {first.items.length > 0 && (
        <div className="mt-6">
          <FabricGrid key={q} initial={first.items} hasMore={first.hasMore} q={q} eagerCount={4} />
        </div>
      )}
    </>
  );
}

export default function SearchPage({ searchParams }: Props) {
  return (
    <div className="wrap pt-8 sm:pt-12">
      <h1 className="mb-6 text-4xl sm:text-5xl">Search</h1>
      <Suspense fallback={<GridSkeleton count={8} />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
