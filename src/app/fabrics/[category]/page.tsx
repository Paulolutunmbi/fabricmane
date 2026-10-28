import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CategoryChips } from "@/components/CategoryChips";
import { DiscoverSection } from "@/components/Discover";
import { FabricGrid } from "@/components/FabricGrid";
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

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  if (!isCategorySlug(category)) notFound();

  const [first, { bySlug }] = await Promise.all([getFabricPage(category, 1), getCategoryCounts()]);
  const label = categoryLabel(category);
  return (
    <>
      <div className="wrap pt-8 sm:pt-12">
        <h1 className="text-4xl sm:text-5xl">{label}</h1>
        <p className="mt-2 text-muted">
          {bySlug[category] ?? first.items.length} {label.toLowerCase()} fabrics
        </p>
        <div className="mt-6">
          <CategoryChips active={category} />
        </div>
      </div>
      <div className="wrap mt-8">
        {first.items.length ? (
          <FabricGrid initial={first.items} hasMore={first.hasMore} category={category} priorityCount={4} />
        ) : (
          <p className="py-16 text-center text-muted">No fabrics in this category yet.</p>
        )}
      </div>
      <DiscoverSection />
    </>
  );
}
