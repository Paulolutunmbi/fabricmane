import type { Metadata } from "next";
import Link from "next/link";
import { CategoryChips } from "@/components/CategoryChips";
import { DiscoverSection } from "@/components/Discover";
import { ErrorState } from "@/components/ErrorState";
import { FabricCard } from "@/components/FabricCard";
import { GRID_CLASS } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts, getCategoryPreviews } from "@/lib/fabrics";
import { CATEGORY_RULES, SECTION_LABEL } from "@/lib/taxonomy";

export const metadata: Metadata = { title: SECTION_LABEL, description: "Browse every fabric by type: lace, velvet, brocade, wool, silk and more." };

async function CategorySections() {
  const data = await attempt(() => Promise.all([getCategoryCounts(), getCategoryPreviews(4)]));
  if (!data) return <ErrorState title="We could not load the fabrics just now" />;
  const [{ bySlug }, previews] = data;
  return (
    <div className="space-y-14">
      {CATEGORY_RULES.filter((r) => bySlug[r.slug]).map((r) => (
        <section key={r.slug} aria-labelledby={`cat-${r.slug}`}>
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id={`cat-${r.slug}`} className="text-2xl sm:text-3xl">
              {r.label} <span className="text-base font-medium tracking-normal text-muted">{bySlug[r.slug]}</span>
            </h2>
            <Link href={`/fabrics/${r.slug}`} className="shrink-0 text-sm font-bold text-brand transition-colors hover:text-brand-dark">
              View all {r.label.toLowerCase()}
            </Link>
          </div>
          <div className={GRID_CLASS}>
            {(previews[r.slug] ?? []).map((f) => (
              <FabricCard key={f.fabricId} fabric={f} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function FabricsPage() {
  return (
    <>
      <div className="wrap pt-8 sm:pt-12">
        <h1 className="text-4xl sm:text-5xl">{SECTION_LABEL}</h1>
        <p className="mt-2 text-muted">Browse by fabric type, or see everything at once.</p>
        <div className="mt-6">
          <CategoryChips active="" />
        </div>
      </div>
      <div className="wrap mt-10">
        <CategorySections />
      </div>
      <DiscoverSection />
    </>
  );
}
