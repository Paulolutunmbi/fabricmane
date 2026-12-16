import { NextResponse, type NextRequest } from "next/server";
import { isAdminHostname, isLocalHostname } from "@/lib/admin/paths";
import { decideHost, hostMode } from "@/lib/admin/hostRules";

/**
 * Strict mode (ADMIN_HOST and PUBLIC_HOST both set, and the request is for one of those exact hosts; see
 * src/lib/admin/hostRules.ts): admin paths stay /admin/...; the public host 308-redirects /admin/* to the admin host and
 * answers 404 for /api/admin/*; the admin host redirects "/" to /admin, serves only /admin/*, /api/admin/* and the
 * assets those pages need, sends the public shop back to the public host, and marks everything noindex.
 *
 * Legacy mode (anything else: env unset, localhost, *.vercel.app previews) is unchanged:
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

  const mode = hostMode(hostname);
  if (mode !== "legacy") {
    const decision = decideHost(mode, pathname, request.nextUrl.search);
    let res: NextResponse | null = null;
    if (decision.action === "redirect") res = NextResponse.redirect(decision.location, 308);
    else if (decision.action === "notFound") {
      res = NextResponse.rewrite(new URL("/not-found-admin-hidden", request.url), { status: 404 });
    } else if (decision.noindex) res = NextResponse.next();
    if (res) {
      if (decision.noindex) res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    // public host, ordinary page: fall through to the shared rules below
  } else if (isAdminHostname(hostname)) {
    const url = request.nextUrl.clone();
    const passThrough = isAdminPath || pathname.startsWith("/api/");
    if (!passThrough) url.pathname = pathname === "/" ? "/admin" : `/admin${pathname}`;
    const res = passThrough ? NextResponse.next() : NextResponse.rewrite(url);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  if (mode === "legacy" && isAdminPath && !isLocalHostname(hostname) && !allowPath) {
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
