import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CategoryChips } from "@/components/CategoryChips";
import { DiscoverSection } from "@/components/Discover";
import { ErrorState } from "@/components/ErrorState";
import { FabricGrid } from "@/components/FabricGrid";
import { GridSkeleton } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts, getFabricPage } from "@/lib/fabrics";
import { CATEGORY_RULES, categoryLabel, isCategorySlug } from "@/lib/taxonomy";

type Props = { params: Promise<{ category: string }> };

export function generateStaticParams() {
  return CATEGORY_RULES.map((r) => ({ category: r.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  return isCategorySlug(category) ? { title: categoryLabel(category) } : { title: "Not found" };
}

/** Everything that depends on `params` lives in here, inside <Suspense>, so the page shell stays static. */
async function CategoryContent({ params }: Props) {
  const { category } = await params;
  if (!isCategorySlug(category)) notFound();

  const label = categoryLabel(category);
  const data = await attempt(() => Promise.all([getFabricPage(category, 1), getCategoryCounts()]));
  const [first, counts] = data ?? [];
  return (
    <>
      <div className="wrap pt-8 sm:pt-12">
        <h1 className="text-4xl sm:text-5xl">{label}</h1>
        {counts && (
          <p className="mt-2 text-muted">
            {counts.bySlug[category] ?? first?.items.length ?? 0} {label.toLowerCase()} fabrics
          </p>
        )}
        <div className="mt-6">
          <CategoryChips active={category} />
        </div>
      </div>
      <div className="wrap mt-8">
        {!first ? (
          <ErrorState title={`We could not load ${label.toLowerCase()} just now`} />
        ) : first.items.length ? (
          <FabricGrid initial={first.items} hasMore={first.hasMore} category={category} eagerCount={4} />
        ) : (
          <p className="py-16 text-center text-muted">No fabrics in this category yet.</p>
        )}
      </div>
    </>
  );
}

function CategorySkeleton() {
  return (
    <>
      <div className="wrap pt-8 sm:pt-12" role="status" aria-label="Loading fabrics">
        <div className="h-11 w-48 animate-pulse rounded bg-tile sm:h-14" />
        <div className="mt-3 h-4 w-32 animate-pulse rounded bg-tile" />
        <div className="mt-6 flex gap-3 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-10 w-28 shrink-0 animate-pulse rounded-full bg-tile" />
          ))}
        </div>
      </div>
      <div className="wrap mt-8">
        <GridSkeleton count={8} />
      </div>
    </>
  );
}

export default function CategoryPage({ params }: Props) {
  return (
    <>
      <Suspense fallback={<CategorySkeleton />}>
        <CategoryContent params={params} />
      </Suspense>
      <DiscoverSection />
    </>
  );
}
