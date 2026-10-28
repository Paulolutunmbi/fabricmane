/**
 * Representative ("cover") fabric for each category, chosen by hand from the published fabrics on 28 Oct 2026
 * (clear view of the material, no price sticker or heavy text on the photo). Only IDs live here: the fabric itself
 * (image, name, price) is always read from the database, and if a cover is ever unpublished or archived the
 * storefront falls back to a random fabric from the same category.
 */
export const CATEGORY_COVERS: Record<string, string> = {
  velvet: "FB-000776",
  organza: "FB-000860",
  "brocade-damask": "FB-000284",
  wax: "FB-000737",
  cashmere: "FB-000600",
  wool: "FB-000401",
  lace: "FB-001017",
  silk: "FB-000447",
  chiffon: "FB-000147",
  "head-tie": "FB-000969",
  mesh: "FB-000389",
  jacquard: "FB-001034",
  cotton: "FB-000520",
};

/** Categories whose covers fade in turn in the home page hero (a varied, vivid mix). */
export const HERO_CATEGORIES = ["wax", "velvet", "silk", "lace"] as const;
