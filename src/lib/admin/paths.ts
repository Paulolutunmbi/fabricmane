/** Hostnames and URL bases of the admin app. Pure functions, safe in proxy, server and client code. */
export const DEFAULT_ADMIN_HOST = "admin.fabricmane.com";
export const SESSION_COOKIE = "fm_admin";

/** "admin.localhost" lets you test the real subdomain behaviour locally (browsers resolve *.localhost to this machine). */
export function isAdminHostname(hostname: string, configured: string = DEFAULT_ADMIN_HOST): boolean {
  const h = hostname.toLowerCase();
  return h === configured.toLowerCase() || h === "admin.localhost";
}

export function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

/** URL base of the admin pages: "" on the admin host (/ and /login), "/admin" on localhost. */
export function adminBase(hostname: string, configured?: string): string {
  return isAdminHostname(hostname, configured) ? "" : "/admin";
}
