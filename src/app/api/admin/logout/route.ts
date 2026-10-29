import { sameOrigin } from "@/lib/admin/auth";
import { SESSION_COOKIE } from "@/lib/admin/paths";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad request origin." }, { status: 403 });
  const res = Response.json({ ok: true });
  res.headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  return res;
}
