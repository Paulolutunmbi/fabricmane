import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogueLayout } from "@/components/CatalogueLayout";
import { CatalogueSkeleton } from "@/components/CatalogueSkeleton";
import { DiscoverSection } from "@/components/Discover";
import { ErrorState } from "@/components/ErrorState";
import { FabricGrid } from "@/components/FabricGrid";
import { SIDEBAR_GRID_CLASS } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts, getFabricPage } from "@/lib/fabrics";
import { parseSort } from "@/lib/sort";

export const metadata: Metadata = { title: "All fabrics" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

async function AllContent({ searchParams }: Props) {
  const sp = await searchParams;
  const sort = parseSort(sp.sort);
  const data = await attempt(() => Promise.all([getFabricPage(null, 1, sort), getCategoryCounts()]));
  const [first, counts] = data ?? [];

  return (
    <CatalogueLayout
      title="All fabrics"
      intro="Every fabric we have listed, including those not yet sorted into a type."
      active="all"
      sort={sort}
      countLabel={counts ? `${counts.total} fabrics` : undefined}
    >
      {first ? (
        <FabricGrid
          key={sort}
          initial={first.items}
          hasMore={first.hasMore}
          sort={sort}
          gridClass={SIDEBAR_GRID_CLASS}
          eagerCount={4}
        />
      ) : (
        <ErrorState title="We could not load the fabrics just now" />
      )}
    </CatalogueLayout>
  );
}

export default function AllFabricsPage({ searchParams }: Props) {
  return (
    <>
      <Suspense fallback={<CatalogueSkeleton />}>
        <AllContent searchParams={searchParams} />
      </Suspense>
      <DiscoverSection />
    </>
  );
}
