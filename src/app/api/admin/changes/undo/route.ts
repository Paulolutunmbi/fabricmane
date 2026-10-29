import { z } from "zod";
import { guardAdminApi } from "@/lib/admin/auth";
import { undoLog } from "@/lib/admin/fabric-ops";
import { connectDb } from "@/lib/db";

/** POST { id }: undo one change (only the newest not-yet-undone one). */
export async function POST(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  const body = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  try {
    await connectDb();
    const r = await undoLog(body.data.id);
    return Response.json(r, { status: r.ok ? 200 : 409 });
  } catch {
    return Response.json({ ok: false, message: "The change could not be undone. Please try again." }, { status: 500 });
  }
}
