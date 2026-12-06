/**
 * Hand-picked "cover" fabric per category (category slug -> fabric ID). Empty on purpose: fabric IDs restarted after
 * the 4 Dec 2026 catalogue reset, so the old hand-picked IDs no longer point at the right fabrics. With no entry, a
 * category's cover is its newest fabric. An entry here is only used if that fabric is published and still in the
 * category; otherwise the storefront falls back to the newest fabric of the category.
 */
export const CATEGORY_COVERS: Record<string, string> = {};

/** Categories whose covers fade in turn in the home page hero (a varied, vivid mix). */
export const HERO_CATEGORIES = ["wax", "velvet", "silk", "lace"] as const;
