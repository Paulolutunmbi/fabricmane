import { timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";

/**
 * Called by the GitHub Action after the Drive sync publishes new fabrics, so the live site updates straight away
 * instead of waiting for its cache. Same three calls as revalidateStorefront() in src/lib/admin/fabric-ops.ts.
 * Needs REVALIDATE_SECRET (set the same value in Vercel and in the GitHub secrets).
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.REVALIDATE_SECRET ?? "";
  const given = request.headers.get("x-revalidate-secret") ?? "";
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  if (secret.length < 16 || a.length !== b.length || !timingSafeEqual(a, b)) {
    return Response.json({ error: "Not allowed" }, { status: 401 });
  }
  revalidateTag("fabrics", { expire: 0 });
  revalidateTag("site-content", { expire: 0 });
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}
