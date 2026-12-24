/**
 * One plain-text email per new gift order to the owner, through the mail module (Brevo, see mail.ts). Optional: when
 * email is off or GIFT_NOTIFY_EMAIL is missing it is skipped with one log line. It never throws and never blocks
 * an order. The email holds no recipient address and no card message: it ends with the link to the orders Sheet
 * (built from GIFT_SHEET_ID), where the details are.
 *
 * Env: BREVO_API_KEY and BREVO_SENDER_EMAIL (mail.ts), GIFT_NOTIFY_EMAIL (comma separated).
 */
import { emailEnabled, sendMail } from "./mail";
import { lagosDateTime } from "./dates";
import { giftWithQuantity } from "./gift-text";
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
  const subject = `${o.isTest ? "[TEST] " : ""}New ${tier.name} pre-order ${o.ref}: ${o.giftOption.includes(" × ") ? o.giftOption : `${o.quantity} × ${o.giftOption}`}`;
  const text = [
    `New ${tier.name} pre-order${o.isTest ? " (TEST)" : ""}`,
    "",
    `Order ref: ${o.ref}`,
    `Time: ${lagosDateTime(o.createdAt)} (Lagos)`,
    `Buyer: ${o.buyerName}, ${o.buyerPhone}`,
    `Gift tier: ${tier.name}`,
    `Gift: ${giftWithQuantity(o.giftOption, o.quantity)}`,
    `Delivery area: ${where}`,
    `${GIFT.promo.delivery}`,
    `Total: ${o.total === null ? "To be confirmed (quote needed)" : naira(o.total)}`,
    `Corporate order: ${o.corporate ? "Yes" : "No"}`,
    "",
    sheetLink ? `Details are in the Google Sheet: ${sheetLink}` : "Details are in the Google Sheet.",
  ].join("\n");
  return { subject, text };
}

/** Sends the notification through the mail module (Brevo). Returns Brevo's message id, or null when skipped or failed (logged, never thrown). */
export async function notifyNewOrder(o: EmailOrder): Promise<string | null> {
  const to = (process.env.GIFT_NOTIFY_EMAIL ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!emailEnabled() || !to.length) {
    console.log(`Gift order ${o.ref}: email skipped (email is off or GIFT_NOTIFY_EMAIL not set)`);
    return null;
  }
  const { subject, text } = buildNotifyEmail(o);
  const r = await sendMail({ to, subject, text });
  if (!r.ok) {
    console.error(`Gift order ${o.ref}: email failed (${r.error})`);
    return null;
  }
  console.log(`Gift order ${o.ref}: email sent (${r.messageId})`);
  return r.messageId;
}
