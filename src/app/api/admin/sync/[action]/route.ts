import { guardAdminApi } from "@/lib/admin/auth";
import { discardStaged, dispatchSync, publishStaged } from "@/lib/admin/sync-ops";

/** POST /api/admin/sync/run | test | publish | discard. publish and discard need { key } in the body. */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  const { action } = await params;
  const body = (await request.json().catch(() => ({}))) as { key?: unknown };
  const key = typeof body.key === "string" ? body.key : "";

  const r =
    action === "run" ? await dispatchSync(false)
    : action === "test" ? await dispatchSync(true)
    : action === "publish" ? await publishStaged(key)
    : action === "discard" ? await discardStaged(key)
    : null;
  if (!r) return Response.json({ error: "Unknown action." }, { status: 404 });
  return Response.json(r, { status: r.ok ? 200 : 409 });
}
