import { guardAdminApi } from "@/lib/admin/auth";
import { clearSyncLogs } from "@/lib/admin/sync-ops";

/** DELETE /api/admin/sync/logs: empties "Recent runs" (SyncLog documents only). Admin only. */
export async function DELETE(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  const r = await clearSyncLogs();
  return Response.json(r, { status: r.ok ? 200 : 500 });
}
