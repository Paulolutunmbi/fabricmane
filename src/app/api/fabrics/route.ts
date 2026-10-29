import type { NextRequest } from "next/server";
import { getFabricPage, getRandomFabricPage, searchFabrics } from "@/lib/fabrics";
import { isCategorySlug } from "@/lib/categories";
import { fabricsQuery } from "@/lib/validation";

/** "Load more" endpoint: ?page=2&category=lace  or  ?page=2&q=velvet. Public, read-only, published fabrics only. */
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const parsed = fabricsQuery.safeParse(params);
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const { page, category, q, sort, randomSeed } = parsed.data;
  try {
    if (category && !(await isCategorySlug(category))) return Response.json({ error: "Invalid request" }, { status: 400 });
    const result =
      !q && !category && sort === "default" && randomSeed !== undefined
        ? await getRandomFabricPage(page, randomSeed)
        : q
          ? await searchFabrics(q, page, sort)
          : await getFabricPage(category ?? null, page, sort);
    return Response.json(result, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (err) {
    console.error("GET /api/fabrics failed:", err instanceof Error ? err.name : "error");
    return Response.json({ error: "Could not load fabrics" }, { status: 500 });
  }
}
