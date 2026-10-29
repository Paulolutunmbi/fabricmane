import { z } from "zod";
import { connectDb } from "@/lib/db";
import { LoginAttempt } from "@/lib/admin/models";
import { adminConfigError, checkCredentials, createSessionToken, sameOrigin, sessionCookieHeader } from "@/lib/admin/auth";

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const body = z.object({ username: z.string().max(200), password: z.string().max(500) });

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  const configError = adminConfigError();
  if (configError) return Response.json({ error: configError }, { status: 500 });
  if (!sameOrigin(request)) return Response.json({ error: "Bad request origin." }, { status: 403 });

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid username or password" }, { status: 400 });

  const ip = clientIp(request);
  try {
    await connectDb();
    const since = new Date(Date.now() - WINDOW_MS);
    if ((await LoginAttempt.countDocuments({ ip, at: { $gt: since } })) >= MAX_FAILURES) {
      return Response.json({ error: "Too many attempts. Please wait 15 minutes and try again." }, { status: 429 });
    }
    if (!checkCredentials(parsed.data.username, parsed.data.password)) {
      await LoginAttempt.create({ ip });
      await LoginAttempt.deleteMany({ at: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } }); // tidy up
      await sleep(800);
      return Response.json({ error: "Invalid username or password" }, { status: 401 });
    }
    await LoginAttempt.deleteMany({ ip });
  } catch {
    // fail closed: if the attempt counter cannot be read, nobody signs in
    return Response.json({ error: "Sign-in is unavailable right now. Please try again shortly." }, { status: 503 });
  }

  const res = Response.json({ ok: true });
  res.headers.append("Set-Cookie", sessionCookieHeader(await createSessionToken()));
  return res;
}
