/**
 * Strict host rules for the admin subdomain. Pure functions (no Next imports), so they are unit-tested on their own.
 *
 * They apply ONLY when both ADMIN_HOST (e.g. admin.fabricmane.com) and PUBLIC_HOST (e.g. fabricmane.com) are set, and
 * only to those exact hostnames (plus www.PUBLIC_HOST). Everything else (env unset, localhost, *.localhost,
 * *.vercel.app previews, any other host) is "legacy": src/proxy.ts then behaves exactly as before.
 *
 * Admin paths stay /admin/... on the admin host, so the cookie, the PWA scope and every internal link are unchanged.
 */
export type HostMode = "admin" | "public" | "legacy";

export type HostDecision =
  | { action: "next"; noindex: boolean }
  | { action: "redirect"; location: string; noindex: boolean }
  | { action: "notFound"; noindex: boolean };

function clean(host: string | undefined): string {
  return (host ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").split(":")[0];
}

export function hostMode(hostname: string, env: NodeJS.ProcessEnv = process.env): HostMode {
  const adminHost = clean(env.ADMIN_HOST);
  const publicHost = clean(env.PUBLIC_HOST);
  if (!adminHost || !publicHost) return "legacy";
  const h = clean(hostname);
  if (!h || h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost") || h.endsWith(".vercel.app")) {
    return "legacy";
  }
  if (h === adminHost) return "admin";
  if (h === publicHost || h === `www.${publicHost}`) return "public";
  return "legacy";
}

const isUnder = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Paths the admin pages need on the admin host besides /admin/* and /api/admin/* (Next internals, icons, logo). */
export function isAdminHostAsset(pathname: string): boolean {
  return (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/admin-icons/") ||
    pathname.startsWith("/logos/") ||
    pathname === "/favicon.ico"
  );
}

/** Decision for a request in "admin" or "public" mode. Call only when hostMode() is not "legacy". */
export function decideHost(
  mode: Exclude<HostMode, "legacy">,
  pathname: string,
  search: string,
  env: NodeJS.ProcessEnv = process.env,
): HostDecision {
  const adminHost = clean(env.ADMIN_HOST);
  const publicHost = clean(env.PUBLIC_HOST);

  if (mode === "admin") {
    if (pathname === "/") return { action: "redirect", location: `https://${adminHost}/admin${search}`, noindex: true };
    if (isUnder(pathname, "/admin") || isUnder(pathname, "/api/admin") || isAdminHostAsset(pathname)) {
      return { action: "next", noindex: true };
    }
    // other APIs (gift orders, revalidate, cron jobs) are not served from the admin host
    if (isUnder(pathname, "/api")) return { action: "notFound", noindex: true };
    // the public shop (/gift, /fabrics, /f/*, /search, robots, sitemap...) lives on the public host
    return { action: "redirect", location: `https://${publicHost}${pathname}${search}`, noindex: true };
  }

  // public host: the admin moved to its own subdomain, same path
  if (isUnder(pathname, "/admin")) {
    return { action: "redirect", location: `https://${adminHost}${pathname}${search}`, noindex: false };
  }
  // the admin API never answers on the public host. Token-auth routes (/api/gift/jobs, /api/revalidate) are not
  // under /api/admin, so they keep working through SITE_URL / NEXT_PUBLIC_SITE_URL.
  if (isUnder(pathname, "/api/admin")) return { action: "notFound", noindex: false };
  return { action: "next", noindex: false };
}
