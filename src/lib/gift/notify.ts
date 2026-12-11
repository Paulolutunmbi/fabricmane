/**
 * One plain-text email per new gift order, through the Resend REST API (fetch, no SDK). Optional: when
 * RESEND_API_KEY or GIFT_NOTIFY_EMAIL is missing it is skipped with one log line. It never throws and never blocks
 * an order. The email holds no recipient address and no card message: it ends with the link to the orders Sheet
 * (built from GIFT_SHEET_ID), where the details are.
 *
 * Env: RESEND_API_KEY, GIFT_NOTIFY_EMAIL (comma separated), GIFT_FROM_EMAIL (default
 * "The Fabric Mane <onboarding@resend.dev>"; onboarding@resend.dev can only send to the Resend account's own email).
 */
import { lagosDateTime } from "./dates";
import { naira } from "./pricing";
import { AREA_LABELS, GIFT } from "./settings";
import type { IGiftOrder } from "./GiftOrder";

type EmailOrder = Pick<
  IGiftOrder,
  "ref" | "createdAt" | "isTest" | "buyerName" | "buyerPhone" | "giftTier" | "giftOption" | "quantity" | "deliveryArea" | "state" | "total" | "corporate"
>;

/** The orders Sheet link for the email, from GIFT_SHEET_ID (null when it is not set). */
export function sheetUrl(id: string | undefined = process.env.GIFT_SHEET_ID): string | null {
  const clean = (id ?? "").trim();
  return clean ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(clean)}` : null;
}

/** Subject and body of the notification. Pure (tested). */
export function buildNotifyEmail(o: EmailOrder, sheetLink: string | null = sheetUrl()): { subject: string; text: string } {
  const where = o.deliveryArea === "lagos" ? AREA_LABELS.lagos : `${AREA_LABELS[o.deliveryArea]} (${o.state})`;
  const tier = GIFT.tiers[o.giftTier] ?? GIFT.tiers["59k"];
  const subject = `${o.isTest ? "[TEST] " : ""}New ${tier.name} order ${o.ref}: ${o.quantity} × ${o.giftOption}`;
  const text = [
    `New ${tier.name} order${o.isTest ? " (TEST)" : ""}`,
    "",
    `Order ref: ${o.ref}`,
    `Time: ${lagosDateTime(o.createdAt)} (Lagos)`,
    `Buyer: ${o.buyerName}, ${o.buyerPhone}`,
    `Gift tier: ${tier.name}`,
    `Gift: ${o.giftOption} × ${o.quantity}`,
    `Delivery area: ${where}`,
    `Total: ${o.total === null ? "To be confirmed (quote needed)" : naira(o.total)}`,
    `Corporate order: ${o.corporate ? "Yes" : "No"}`,
    "",
    sheetLink ? `Details are in the Google Sheet: ${sheetLink}` : "Details are in the Google Sheet.",
  ].join("\n");
  return { subject, text };
}

/** Sends the notification. Returns the Resend email id, or null when skipped or failed (logged, never thrown). */
export async function notifyNewOrder(o: EmailOrder): Promise<string | null> {
  const key = process.env.RESEND_API_KEY?.trim();
  const to = (process.env.GIFT_NOTIFY_EMAIL ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!key || !to.length) {
    console.log(`Gift order ${o.ref}: email skipped (RESEND_API_KEY or GIFT_NOTIFY_EMAIL not set)`);
    return null;
  }
  const from = process.env.GIFT_FROM_EMAIL?.trim() || "The Fabric Mane <onboarding@resend.dev>";
  const { subject, text } = buildNotifyEmail(o);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `gift-order-${o.ref}-${o.createdAt.getTime()}` },
      body: JSON.stringify({ from, to, subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(`Gift order ${o.ref}: email failed (Resend ${res.status})`);
      return null;
    }
    const id = ((await res.json()) as { id?: string }).id ?? null;
    console.log(`Gift order ${o.ref}: email sent (${id})`);
    return id;
  } catch (err) {
    console.error(`Gift order ${o.ref}: email failed (${err instanceof Error ? err.name : "error"})`);
    return null;
  }
}
