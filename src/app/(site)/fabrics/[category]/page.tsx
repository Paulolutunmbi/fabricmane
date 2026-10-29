import type { Metadata } from "next";
import { notFound } from "next/navigation";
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
import { readCategories } from "@/lib/categories";
import { CATEGORY_RULES } from "@/lib/taxonomy";

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateStaticParams() {
  try {
    return (await readCategories()).map((r) => ({ category: r.slug }));
  } catch (err) {
    console.warn("[generateStaticParams] DB unavailable, using built-in taxonomy:", (err as Error).message);
    return CATEGORY_RULES.map((r) => ({ category: r.slug }));
  }
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { category } = await params;
  const counts = await attempt(() => getCategoryCounts());
  const label = counts?.categories.find((c) => c.slug === category)?.label;
  return label ? { title: label } : { title: "Not found" };
}

/** Everything that depends on `params` and `?sort=` lives in here, inside <Suspense>, so the page shell stays static. */
async function CategoryContent({ params, searchParams }: Props) {
  const { category } = await params;
  const sort = parseSort((await searchParams).sort);

  const data = await attempt(() => Promise.all([getFabricPage(category, 1, sort), getCategoryCounts()]));
  const [first, counts] = data ?? [];
  const found = counts?.categories.find((c) => c.slug === category)?.label;
  if (counts && !found) notFound();
  const label = found ?? category;
  const total = counts?.bySlug[category] ?? first?.items.length ?? 0;

  return (
    <CatalogueLayout title={label} active={category} sort={sort} countLabel={counts ? `${total} fabrics` : undefined}>
      {!first ? (
        <ErrorState title={`We could not load ${label.toLowerCase()} just now`} />
      ) : first.items.length ? (
        <FabricGrid
          key={`${category}-${sort}`}
          initial={first.items}
          hasMore={first.hasMore}
          category={category}
          sort={sort}
          gridClass={SIDEBAR_GRID_CLASS}
          eagerCount={4}
        />
      ) : (
        <p className="py-16 text-center text-muted">No fabrics in this category yet.</p>
      )}
    </CatalogueLayout>
  );
}

export default function CategoryPage({ params, searchParams }: Props) {
  return (
    <>
      <Suspense fallback={<CatalogueSkeleton />}>
        <CategoryContent params={params} searchParams={searchParams} />
      </Suspense>
      <DiscoverSection />
    </>
  );
}