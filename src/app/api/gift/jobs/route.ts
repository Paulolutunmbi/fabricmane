import { timingSafeEqual } from "node:crypto";
import { liveDeps, runJobs } from "@/lib/gift/jobs";

/**
 * POST /api/gift/jobs: the hourly gift job (see src/lib/gift/jobs.ts). Called by the GitHub Actions schedule with
 * "Authorization: Bearer <CRON_SECRET>". Returns a short JSON summary of counts (never personal data).
 */
const NO_STORE = { "Cache-Control": "no-store" };

function authorised(request: Request): boolean {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false; // no secret configured: the endpoint stays closed
  const given = Buffer.from((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function POST(request: Request) {
  if (!authorised(request)) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  try {
    const summary: Partial<Awaited<ReturnType<typeof runJobs>>> = await runJobs(liveDeps());
    delete summary.actions;
    return Response.json({ ok: true, ...summary }, { headers: NO_STORE });
  } catch (err) {
    console.error("POST /api/gift/jobs failed:", err instanceof Error ? err.message : "error");
    return Response.json({ ok: false, error: "Job failed" }, { status: 500, headers: NO_STORE });
  }
}
