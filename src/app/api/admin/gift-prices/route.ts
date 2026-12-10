import { guardAdminApi } from "@/lib/admin/auth";
import { readGiftPrices, saveGiftPrices } from "@/lib/gift/prices";

/** GET: the gift prices the "Gift prices" panel shows. PATCH: save new ones (the gift page updates right away). */
export async function GET(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  try {
    return Response.json(await readGiftPrices(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load the gift prices." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  try {
    const body: unknown = await request.json().catch(() => null);
    const r = await saveGiftPrices(body);
    return Response.json(r, { status: r.ok ? 200 : 400 });
  } catch {
    return Response.json({ ok: false, message: "Could not save. Please try again." }, { status: 500 });
  }
}
