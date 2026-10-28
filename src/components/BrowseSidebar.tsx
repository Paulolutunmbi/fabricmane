import Link from "next/link";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts } from "@/lib/fabrics";
import { withSort, type SortKey } from "@/lib/sort";
import { CATEGORY_RULES } from "@/lib/taxonomy";

/** Desktop "Browse" list: All fabrics and the 13 categories with counts; the active one is highlighted in red. */
export async function BrowseSidebar({ active, sort = "default" }: { active: string; sort?: SortKey }) {
  const counts = await attempt(() => getCategoryCounts());
  if (!counts) return null; // a shortcut only; the page works without it
  const { total, bySlug } = counts;
  const items = [
    { key: "all", href: "/fabrics/all", label: "All fabrics", count: total },
    ...CATEGORY_RULES.filter((r) => bySlug[r.slug]).map((r) => ({ key: r.slug, href: `/fabrics/${r.slug}`, label: r.label, count: bySlug[r.slug] })),
  ];
  return (
    <nav aria-label="Browse fabrics">
      <h2 className="mb-3 text-base font-extrabold tracking-tight">Browse</h2>
      <ul className="space-y-0.5 border-l border-line">
        {items.map((c) => {
          const isActive = c.key === active;
          return (
            <li key={c.key}>
              <Link
                href={withSort(c.href, sort)}
                aria-current={isActive ? "page" : undefined}
                className={`-ml-px flex items-baseline justify-between gap-3 border-l-2 py-1.5 pl-4 pr-1 text-[15px] transition-colors ${
                  isActive ? "border-brand font-bold text-brand" : "border-transparent hover:border-ink hover:text-ink"
                }`}
              >
                <span>{c.label}</span>
                <span className={`text-xs ${isActive ? "text-brand" : "text-muted"}`}>{c.count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
