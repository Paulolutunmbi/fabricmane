import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { afterOrder } from "@/lib/gift/after-order";
import { findBySubmission, saveGiftOrder } from "@/lib/gift/orders";
import { getGiftPrices } from "@/lib/gift/prices";
import { GIFT, giftOpenAt } from "@/lib/gift/settings";
import { checkFormStart, clientIp, decoyToken, hashIp, HONEYPOT_FIELD, LIMITS, rateLimited, recordOrderHit } from "@/lib/gift/spam";
import { readSheetSnapshot, readStock, STOCK_TAG, withStockLock } from "@/lib/gift/stock";
import { stockError } from "@/lib/gift/stock-rules";
import { fieldErrors, orderSchema } from "@/lib/gift/validation";

/**
 * POST /api/gift/orders: places one "₦59K Gift" order. JSON in, JSON out:
 *   { ok: true, token }            the confirmation page is /gift/thanks/<token>
 *   { ok: false, errors }          errors per field, or { form: "..." } for the whole form
 * Everything is validated with the shared schema and every amount is recalculated on the server (any total sent
 * by the browser is ignored: unknown fields are dropped). The same submissionId always returns the same token and
 * creates nothing new. Spam checks: honeypot (fake success, nothing saved), signed form-start stamp (under 3 seconds
 * is refused), per-IP limit (5 an hour, 20 a day). The Sheet row and the email run after the response (after()),
 * so the buyer never waits for Google. Logs only the order reference.
 * Runs on the Node runtime (the default; `export const runtime` is not allowed with Cache Components).
 */
const MAX_BODY = 16_000;
const NO_STORE = { "Cache-Control": "no-store" };

const envelope = z.object({ submissionId: z.uuid(), formStartedAt: z.string().optional() });

const ok = (token: string) => Response.json({ ok: true, token }, { headers: NO_STORE });
const fail = (errors: Record<string, string>, status = 400) => Response.json({ ok: false, errors }, { status, headers: NO_STORE });

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return fail({ form: "Your order is too long. Please shorten the card message or address." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail({ form: "Something went wrong. Please try again." });
  }
  if (typeof body !== "object" || body === null) return fail({ form: "Something went wrong. Please try again." });

  // Honeypot: only bots fill the hidden field. They get a success that leads nowhere, and nothing is saved.
  const trap = (body as Record<string, unknown>)[HONEYPOT_FIELD];
  if (typeof trap === "string" && trap.trim() !== "") return ok(decoyToken());

  const env = envelope.safeParse(body);
  if (!env.success) return fail({ form: "Something went wrong. Please reload the page and try again." });
  const { submissionId, formStartedAt } = env.data;

  try {
    // A retry or double click: the first order's token, nothing new.
    const existing = await findBySubmission(submissionId);
    if (existing) return ok(existing.token);

    if (!giftOpenAt(Date.now())) return fail({ form: `${GIFT.promo.closed}.` }, 410);

    const stamp = checkFormStart(formStartedAt);
    if (stamp === "too-fast") return fail({ form: "That was very quick! Please wait a few seconds and try again." }, 429);
    if (stamp !== "ok") return fail({ form: "This form has expired. Please reload the page and try again." });

    const parsed = orderSchema().safeParse(body);
    if (!parsed.success) return fail(fieldErrors(parsed.error));

    // A bulk order (the owner's current threshold) is one address, quoted by hand.
    if (parsed.data.otherAddresses.length > 0 && parsed.data.quantity >= (await getGiftPrices()).bulkMinBoxes) {
      return fail({ boxAddress: "Large orders go to one address. We will arrange the rest with you on WhatsApp." });
    }

    const ipHash = hashIp(clientIp(request.headers));
    const limited = await rateLimited(ipHash);
    if (limited) {
      return fail(
        {
          form:
            limited === "hour"
              ? `You have placed ${LIMITS.hour} orders in the last hour. Please try again later, or chat with us on WhatsApp.`
              : `You have placed ${LIMITS.day} orders today. Please try again tomorrow, or chat with us on WhatsApp.`,
        },
        429,
      );
    }

    // What is left (Sheet, or the database if it is unreachable) is checked and the order saved under one lock, so the
    // last piece cannot be sold twice. A retry that waited for its own first try gets that order back.
    const sheet = await readSheetSnapshot();
    const result = await withStockLock(async () => {
      const first = await findBySubmission(submissionId);
      if (first) return first;
      const problem = stockError(parsed.data, await readStock(sheet));
      return problem ?? saveGiftOrder(parsed.data, { submissionId, ipHash });
    });
    if ("message" in result) return fail({ [result.field]: result.message }, 409);
    const saved = result;
    if (saved.created) {
      revalidateTag(STOCK_TAG, { expire: 0 }); // the pages show the new stock on their next load
      await recordOrderHit(ipHash).catch(() => undefined); // the order is saved; a missed count is not an error
      after(() => afterOrder(saved));
    }
    return ok(saved.token);
  } catch (err) {
    console.error("POST /api/gift/orders failed:", err instanceof Error ? err.name : "error");
    return fail({ form: "We could not save your order just now. Please try again in a moment." }, 500);
  }
}
