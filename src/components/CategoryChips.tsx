import Link from "next/link";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts } from "@/lib/fabrics";
import { ScrollRow } from "./ScrollRow";
import { CATEGORY_RULES } from "@/lib/taxonomy";

/** Category filter bar: "All fabrics" then each category with its count. `active` = slug, or "all". */
export async function CategoryChips({ active }: { active: string }) {
  const counts = await attempt(() => getCategoryCounts());
  if (!counts) return null; // the chips are a shortcut; the page still works without them
  const { total, bySlug } = counts;
  const items = [
    { href: "/fabrics/all", key: "all", label: "All fabrics", count: total },
    ...CATEGORY_RULES.filter((r) => bySlug[r.slug]).map((r) => ({ href: `/fabrics/${r.slug}`, key: r.slug, label: r.label, count: bySlug[r.slug] })),
  ];
  return (
    <nav aria-label="Fabric categories">
      <ScrollRow label="Fabric categories">
      {items.map((c) => (
        <Link
          key={c.key}
          href={c.href}
          aria-current={c.key === active ? "page" : undefined}
          className={`whitespace-nowrap rounded-full border-[1.5px] px-4 py-2 text-sm font-medium transition-colors ${
            c.key === active ? "border-ink bg-ink text-white" : "border-line hover:border-brand hover:text-brand"
          }`}
        >
          {c.label} <span className={c.key === active ? "text-white/70" : "text-muted"}>{c.count}</span>
        </Link>
      ))}
      </ScrollRow>
    </nav>
  );
}
