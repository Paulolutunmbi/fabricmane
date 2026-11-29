import { guardAdminApi } from "@/lib/admin/auth";
import { getSyncStatus, updateSyncSettings } from "@/lib/admin/sync-ops";

/** GET: everything the Stock sync panel shows. PATCH: change a setting or turn a Hold on/off. */
export async function GET(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  try {
    return Response.json(await getSyncStatus(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load the stock sync status." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  try {
    const body: unknown = await request.json().catch(() => null);
    const r = await updateSyncSettings(body);
    return Response.json(r, { status: r.ok ? 200 : 400 });
  } catch {
    return Response.json({ ok: false, message: "Could not save. Please try again." }, { status: 500 });
  }
}
