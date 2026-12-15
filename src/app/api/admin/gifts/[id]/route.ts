import { guardAdminApi } from "@/lib/admin/auth";
import { adminActionSchema, runAdminAction } from "@/lib/gift/admin-ops";

/** POST /api/admin/gifts/<id>: { action: "mark-paid" | "remind" | "release" | "edit", ... } (admin session required). */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/i.test(id)) return Response.json({ ok: false, message: "Bad order id." }, { status: 400 });
  const parsed = adminActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: parsed.error.issues[0]?.message ?? "Bad request." }, { status: 400 });
  try {
    const r = await runAdminAction(id, parsed.data);
    return Response.json(r, { status: r.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("admin gift action failed:", err instanceof Error ? err.message : "error");
    return Response.json({ ok: false, message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
