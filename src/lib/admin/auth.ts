import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { DEFAULT_ADMIN_HOST, SESSION_COOKIE, adminBase } from "./paths";

/**
 * Admin sign-in. The username and password exist ONLY as environment variables (.env.local locally, Vercel env vars in
 * production): nothing is stored in the database or the code, and there is no default. If a variable is missing the
 * admin refuses to work (adminConfigError) instead of falling back to anything.
 */
const SESSION_SECONDS = 30 * 24 * 60 * 60;

export function adminConfigError(): string | null {
  const missing = ["ADMIN_USERNAME", "ADMIN_PASSWORD", "ADMIN_SESSION_SECRET"].filter((n) => !process.env[n]);
  if (missing.length) return `Admin is not configured: set ${missing.join(", ")} in the environment.`;
  if ((process.env.ADMIN_SESSION_SECRET as string).length < 32) return "Admin is not configured: ADMIN_SESSION_SECRET must be at least 32 characters.";
  return null;
}

function secretKey(): Uint8Array {
  const err = adminConfigError();
  if (err) throw new Error(err);
  return new TextEncoder().encode(process.env.ADMIN_SESSION_SECRET);
}

/** Constant-time compare. Both sides are hashed first so the buffers always have equal length. */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function checkCredentials(username: string, password: string): boolean {
  if (adminConfigError()) return false;
  // evaluate both so timing does not reveal which one was wrong
  const userOk = safeEqual(username, process.env.ADMIN_USERNAME as string);
  const passOk = safeEqual(password, process.env.ADMIN_PASSWORD as string);
  return userOk && passOk;
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secretKey());
}

/** Cookie attributes. No `domain`: the cookie belongs to the exact host that set it (admin.fabricmane.com), never to .fabricmane.com. */
export function sessionCookieHeader(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; SameSite=Lax${secure}`;
}

/** True when the request carries a valid, unexpired admin session cookie. */
export async function hasAdminSession(): Promise<boolean> {
  if (adminConfigError()) return false;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.role === "admin";
  } catch {
    return false;
  }
}

/** CSRF defence on top of SameSite=Lax: a state-changing request must come from the page's own origin. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // browsers always send Origin on cross-site POSTs
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Guard for /api/admin/* route handlers: returns a Response to send back, or null when the caller is the signed-in admin. */
export async function guardAdminApi(request: Request): Promise<Response | null> {
  const err = adminConfigError();
  if (err) return Response.json({ error: err }, { status: 500 });
  if (!(await hasAdminSession())) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (request.method !== "GET" && !sameOrigin(request)) return Response.json({ error: "Bad request origin." }, { status: 403 });
  return null;
}

/** "" on the admin host, "/admin" on localhost: the prefix for admin page links and redirects. */
export async function currentAdminBase(): Promise<string> {
  const host = ((await headers()).get("host") ?? "").split(":")[0];
  return adminBase(host, process.env.ADMIN_HOST ?? DEFAULT_ADMIN_HOST);
}
