import Link from "next/link";
import { ErrorState } from "@/components/ErrorState";
import { FabricCard } from "@/components/FabricCard";
import { GRID_CLASS } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts, getCategoryPreviews, getUncategorisedPreview } from "@/lib/fabrics";
import { CATEGORY_RULES } from "@/lib/taxonomy";

const linkClass = "shrink-0 text-sm font-bold text-brand transition-colors hover:text-brand-dark";

/** One section per category (heading, count, "View all", 4 cards), then "More fabrics" for the uncategorised ones. */
export async function CategorySections() {
  const data = await attempt(() => Promise.all([getCategoryCounts(), getCategoryPreviews(4), getUncategorisedPreview(4)]));
  if (!data) return <ErrorState title="We could not load the fabrics just now" />;
  const [{ total, bySlug }, previews, more] = data;
  const moreCount = total - Object.values(bySlug).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-14">
      {CATEGORY_RULES.filter((r) => bySlug[r.slug]).map((r) => (
        <section key={r.slug} aria-labelledby={`cat-${r.slug}`}>
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id={`cat-${r.slug}`} className="text-2xl sm:text-3xl">
              {r.label} <span className="text-base font-medium tracking-normal text-muted">{bySlug[r.slug]}</span>
            </h2>
            <Link href={`/fabrics/${r.slug}`} className={linkClass}>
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
      {moreCount > 0 && more.length > 0 && (
        <section aria-labelledby="cat-more">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="cat-more" className="text-2xl sm:text-3xl">
              More fabrics <span className="text-base font-medium tracking-normal text-muted">{moreCount}</span>
            </h2>
            <Link href="/fabrics/all?view=list" className={linkClass}>
              View all
            </Link>
          </div>
          <div className={GRID_CLASS}>
            {more.map((f) => (
              <FabricCard key={f.fabricId} fabric={f} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
