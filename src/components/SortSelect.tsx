"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { SORT_KEYS, SORT_LABELS, type SortKey } from "@/lib/sort";

/**
 * Sort dropdown. The choice goes into the URL (?sort=), so it can be shared and survives "Load more" and
 * reloads; the server then returns the list in that order. Other query parts (like ?q=) are kept.
 */
export function SortSelect({ value }: { value: SortKey }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function onChange(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "default") params.delete("sort");
    else params.set("sort", next);
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  return (
    <label className={`flex items-center gap-2 text-sm transition-opacity ${pending ? "opacity-60" : ""}`}>
      <span className="text-muted">Sort by</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-full border-[1.5px] border-line bg-white py-2 pl-4 pr-8 text-sm font-medium transition-colors hover:border-ink focus:border-ink"
      >
        {SORT_KEYS.map((key) => (
          <option key={key} value={key}>
            {SORT_LABELS[key]}
          </option>
        ))}
      </select>
    </label>
  );
}
