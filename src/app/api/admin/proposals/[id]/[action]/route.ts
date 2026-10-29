import { guardAdminApi } from "@/lib/admin/auth";
import { cancelPending, confirmPending } from "@/lib/admin/fabric-ops";
import { connectDb } from "@/lib/db";

/**
 * POST /api/admin/proposals/<id>/confirm | cancel. The ONLY way a previewed change gets applied: it is called by the
 * Confirm button or when the owner types "yes". The AI model has no tool that can do this.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; action: string }> }) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  const { id, action } = await params;
  if (action !== "confirm" && action !== "cancel") return Response.json({ error: "Unknown action." }, { status: 404 });
  try {
    await connectDb();
    const r = action === "confirm" ? await confirmPending(id) : await cancelPending(id);
    return Response.json(r, { status: r.ok ? 200 : 409 });
  } catch {
    return Response.json({ ok: false, message: "That did not work. Please try again." }, { status: 500 });
  }
}
