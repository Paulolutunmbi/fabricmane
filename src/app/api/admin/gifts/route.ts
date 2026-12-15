import { guardAdminApi } from "@/lib/admin/auth";
import { listAdminOrders } from "@/lib/gift/admin-ops";
import { emailEnabled } from "@/lib/gift/mail";

/** GET /api/admin/gifts?test=1: gift orders, newest first (admin session required). */
export async function GET(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  try {
    const orders = await listAdminOrders(new URL(request.url).searchParams.get("test") === "1");
    return Response.json({ orders, emailEnabled: emailEnabled() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load the orders." }, { status: 500 });
  }
}
