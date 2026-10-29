import { z } from "zod";
import { SORT_KEYS } from "./sort";
import { isCategorySlug } from "./taxonomy";

/** Query string of GET /api/fabrics and the search page. Every external input is validated here. */
export const searchText = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .transform((s) => s.replace(/\s+/g, " "));

export const fabricsQuery = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  category: z.string().refine(isCategorySlug, "unknown category").optional(),
  q: searchText.optional(),
  sort: z.enum(SORT_KEYS).default("default"),
  randomSeed: z.coerce.number().int().min(0).max(2147483646).optional(),
});
