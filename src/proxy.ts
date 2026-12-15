import { NextResponse, type NextRequest } from "next/server";
import { isAdminHostname, isLocalHostname } from "@/lib/admin/paths";

/**
 * Host routing for the admin app (one deployment, two hostnames):
 *  - admin host (ADMIN_HOSTS, ADMIN_HOST, or the default admin.fabricmane.com): every page path is rewritten into
 *    /admin (so "/" is the chat and "/login" the login), API calls to /api/admin/* pass through, and every response
 *    is marked noindex.
 *  - ADMIN_ALLOW_PATH=true: /admin and /api/admin/* also work on any host (useful on Vercel preview URLs before the
 *    admin subdomain is set up). Without this flag they are 404 on non-admin hosts, as before.
 *  - public host (fabricmane.com, www): /admin and /api/admin/* answer 404, so the admin only exists on the subdomain.
 *  - localhost: /admin works as is, for local testing.
 * Only routing happens here. The session is checked server-side in every admin page and API route.
 */
export function proxy(request: NextRequest) {
  const hostname = (request.headers.get("host") ?? "").split(":")[0];
  const { pathname } = request.nextUrl;
  const isAdminPath =
    pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  const allowPath = process.env.ADMIN_ALLOW_PATH === "true";

  if (isAdminHostname(hostname)) {
    const url = request.nextUrl.clone();
    const passThrough = isAdminPath || pathname.startsWith("/api/");
    if (!passThrough) url.pathname = pathname === "/" ? "/admin" : `/admin${pathname}`;
    const res = passThrough ? NextResponse.next() : NextResponse.rewrite(url);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  if (isAdminPath && !isLocalHostname(hostname) && !allowPath) {
    return NextResponse.rewrite(new URL("/not-found-admin-hidden", request.url), { status: 404 });
  }

  // Gift order confirmations (/gift/thanks/<token>) show order details: never cached, never indexed, no referrer.
  if (pathname.startsWith("/gift/thanks/")) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store, max-age=0");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  return NextResponse.next();
}

export const config = {
  // everything except Next internals and static files
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logos/|admin-icons/).*)"],
};
