/** A fabric row as the section-image query sees it. */
export interface SectionRow {
  fabricId: string;
  status?: string;
  hasPerson?: boolean;
  image?: string | null;
}

/**
 * The fabric IDs that may represent a section: published (status missing = already filtered by the query), no person
 * in the photo, and an image URL. The database query applies the same rules; this is the last check before picking.
 */
export function eligibleSectionIds(rows: readonly SectionRow[]): string[] {
  return rows.filter((r) => (r.status ?? "published") === "published" && r.hasPerson !== true && Boolean(r.image)).map((r) => r.fabricId);
}
