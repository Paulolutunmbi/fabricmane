import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_ADMIN_HOST, isAdminHostname, isLocalHostname } from "@/lib/admin/paths";

/**
 * Host routing for the admin app (one deployment, two hostnames):
 *  - admin host: every page path is rewritten into /admin (so "/" is the chat and "/login" the login),
 *    API calls to /api/admin/* pass through, and every response is marked noindex.
 *  - public host (fabricmane.com, www): /admin and /api/admin/* answer 404, so the admin only exists on the subdomain.
 *  - localhost: /admin works as is, for local testing.
 * Only routing happens here. The session is checked server-side in every admin page and API route.
 */
export function proxy(request: NextRequest) {
  const hostname = (request.headers.get("host") ?? "").split(":")[0];
  const { pathname } = request.nextUrl;
  const isAdminPath =
    pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/api/admin" || pathname.startsWith("/api/admin/");

  if (isAdminHostname(hostname, process.env.ADMIN_HOST ?? DEFAULT_ADMIN_HOST)) {
    const url = request.nextUrl.clone();
    const passThrough = isAdminPath || pathname.startsWith("/api/");
    if (!passThrough) url.pathname = pathname === "/" ? "/admin" : `/admin${pathname}`;
    const res = passThrough ? NextResponse.next() : NextResponse.rewrite(url);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  if (isAdminPath && !isLocalHostname(hostname)) {
    return NextResponse.rewrite(new URL("/not-found-admin-hidden", request.url), { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  // everything except Next internals and static files
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logos/|admin-icons/).*)"],
};
