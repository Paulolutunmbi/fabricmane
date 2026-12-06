/**
 * Sort options for fabric lists (category pages, All fabrics, search). The choice lives in the URL (?sort=) so it is
 * shareable and works with "Load more". Sorting always happens on the server. "Default" and "Newest" both mean newest
 * first (highest fabric ID first): IDs are never reused and rise with every import, so the highest ID is the newest.
 * In search, "Default" is relevance first, then newest.
 */
export const SORT_KEYS = ["default", "newest", "price-asc", "price-desc", "name"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABELS: Record<SortKey, string> = {
  default: "Default",
  newest: "Newest",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  name: "Name: A-Z",
};

/** Reads ?sort= from a search-params value; anything unknown falls back to "default". */
export function parseSort(value: unknown): SortKey {
  const v = Array.isArray(value) ? value[0] : value;
  return (SORT_KEYS as readonly string[]).includes(v as string) ? (v as SortKey) : "default";
}

/** Adds ?sort= to a path unless the sort is the default. */
export function withSort(href: string, sort: SortKey): string {
  return sort === "default" ? href : `${href}${href.includes("?") ? "&" : "?"}sort=${sort}`;
}
