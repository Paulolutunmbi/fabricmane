/** Hostnames and URL bases of the admin app. Pure functions, safe in proxy, server and client code. */
export const DEFAULT_ADMIN_HOST = "admin.fabricmane.com";
export const SESSION_COOKIE = "fm_admin";

/**
 * Returns the set of hostnames that are treated as the admin host.
 * Reads ADMIN_HOSTS (comma-separated) and falls back to ADMIN_HOST (single), then the hard-coded default.
 * Note: this is called at request time, never at module-load time, so env vars are always fresh.
 */
export function adminHostnames(env: NodeJS.ProcessEnv = process.env): readonly string[] {
  const list = env.ADMIN_HOSTS ?? env.ADMIN_HOST ?? DEFAULT_ADMIN_HOST;
  return list.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
}

/** "admin.localhost" lets you test the real subdomain behaviour locally (browsers resolve *.localhost to this machine). */
export function isAdminHostname(hostname: string, _configured?: string): boolean {
  const h = hostname.toLowerCase();
  return adminHostnames().includes(h) || h === "admin.localhost";
}

export function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

/** URL base of the admin pages: "" on the admin host (/ and /login), "/admin" on localhost. */
export function adminBase(hostname: string, _configured?: string): string {
  return isAdminHostname(hostname) ? "" : "/admin";
}
