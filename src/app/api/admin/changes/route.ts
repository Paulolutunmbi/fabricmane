import { guardAdminApi } from "@/lib/admin/auth";
import { AdminLog } from "@/lib/admin/models";
import { connectDb } from "@/lib/db";

/** GET: the 20 most recent changes. `canUndo` is true only for the newest change that has not been undone. */
export async function GET(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  try {
    await connectDb();
    const logs = await AdminLog.find().sort({ createdAt: -1, _id: -1 }).limit(20).select("summary tool affectedIds undone createdAt").lean();
    const topId = String(logs.find((l) => !l.undone)?._id ?? "");
    return Response.json(
      { changes: logs.map((l) => ({ id: String(l._id), summary: l.summary, tool: l.tool, count: l.affectedIds.length, undone: l.undone, at: l.createdAt, canUndo: String(l._id) === topId })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Could not load recent changes." }, { status: 500 });
  }
}
