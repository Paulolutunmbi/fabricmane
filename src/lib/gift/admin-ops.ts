/**
 * What the owner's /admin/gifts page can do to an order. Each action updates MongoDB AND the Sheet row, sends the
 * email through the same mail module as the hourly job (so the *SentAt fields stop double sends), and returns a
 * plain message. Server-side only; the API route checks the admin session first.
 */
import { z } from "zod";
import { connectDb } from "../db";
import { sendOrderEmail, toEmailOrder, whatsappToBuyer, type SendOutcome } from "./customer-emails";
import { GiftOrder, type IGiftOrder } from "./GiftOrder";
import { isAwaitingPayment, isPaid } from "./lifecycle";
import { GIFT } from "./settings";
import { sheetTarget, updateOrderCells } from "./sheets";

export interface AdminOrderRow {
  id: string;
  ref: string;
  isTest: boolean;
  buyerName: string;
  buyerEmail: string;
  tier: string;
  /** What is in the boxes, with the Signature number and exact names. */
  gift: string;
  quantity: number;
  total: number | null;
  quoteNeeded: boolean;
  paymentStatus: string;
  createdAt: string;
  receivedEmailSentAt: string | null;
  confirmationEmailSentAt: string | null;
  reminderSentAt: string | null;
  emailError: string | null;
  sheetSynced: boolean;
  /** WhatsApp chats with the buyer carrying the email's words: the owner's way to send them while email is off. */
  whatsappConfirmation: string | null;
  whatsappReminder: string | null;
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

function toRow(d: IGiftOrder & { _id: unknown }): AdminOrderRow {
  return {
    id: String(d._id), ref: d.ref, isTest: !!d.isTest, buyerName: d.buyerName, buyerEmail: d.buyerEmail,
    tier: (GIFT.tiers[d.giftTier] ?? GIFT.tiers["59k"]).name, gift: d.giftOption, quantity: d.quantity, total: d.total ?? null, quoteNeeded: d.quoteNeeded,
    paymentStatus: d.paymentStatus, createdAt: new Date(d.createdAt).toISOString(),
    receivedEmailSentAt: iso(d.receivedEmailSentAt), confirmationEmailSentAt: iso(d.confirmationEmailSentAt), reminderSentAt: iso(d.reminderSentAt),
    emailError: d.emailError ?? null, sheetSynced: !!d.sheetSyncedAt,
    whatsappConfirmation: whatsappToBuyer(d.buyerPhone, "confirmation", toEmailOrder(d)),
    whatsappReminder: whatsappToBuyer(d.buyerPhone, "reminder", toEmailOrder(d)),
  };
}

/** Real orders, newest first; with `includeTest` the test orders too (marked). */
export async function listAdminOrders(includeTest: boolean): Promise<AdminOrderRow[]> {
  await connectDb();
  const docs = await GiftOrder.find(includeTest ? {} : { isTest: { $ne: true } }).sort({ createdAt: -1 }).limit(300).lean();
  return docs.map(toRow);
}

export type AdminAction =
  | { action: "mark-paid"; force?: boolean }
  | { action: "remind"; force?: boolean }
  | { action: "release" }
  | { action: "edit"; buyerName: string; buyerEmail: string };

export const adminActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark-paid"), force: z.boolean().optional() }),
  z.object({ action: z.literal("remind"), force: z.boolean().optional() }),
  z.object({ action: z.literal("release") }),
  z.object({
    action: z.literal("edit"),
    buyerName: z.string().trim().min(2, "Enter the name (at least 2 characters).").max(80, "The name can be at most 80 characters."),
    buyerEmail: z.string().trim().pipe(z.email("Enter a valid email address.").max(254, "Enter a valid email address.")),
  }),
]);

export interface ActionResult {
  ok: boolean;
  message: string;
}

const OUTCOME_TEXT: Record<SendOutcome, string> = {
  sent: "email sent",
  "already-sent": "that email was already sent (use Send again to send it a second time)",
  skipped: "email not sent (email is off, the order is from before GIFT_EMAILS_START_AT, a test order outside test mode, or GIFT_TEST_EMAIL_TO is not set): use the WhatsApp button",
  failed: "the email could not be sent (the error is shown on the order)",
};

async function sheetCells(o: { ref: string; isTest: boolean }, cells: Record<string, string>): Promise<string> {
  const target = sheetTarget(o.isTest);
  if (!target) return "";
  try {
    return (await updateOrderCells(target, o.ref, cells)) ? "" : " The order is not in the Sheet yet.";
  } catch (err) {
    return ` The Sheet could not be updated (${err instanceof Error ? err.message : "error"}); the hourly job or a retry will fix it.`;
  }
}

export async function runAdminAction(id: string, input: AdminAction): Promise<ActionResult> {
  await connectDb();
  const order = await GiftOrder.findById(id).lean();
  if (!order) return { ok: false, message: "That order was not found." };
  const ps = GIFT.paymentStatus;

  if (input.action === "edit") {
    await GiftOrder.updateOne({ _id: id }, { $set: { buyerName: input.buyerName, buyerEmail: input.buyerEmail } });
    const note = await sheetCells(order, { [GIFT.sheetColumns.buyerName]: input.buyerName, [GIFT.sheetColumns.buyerEmail]: input.buyerEmail });
    return { ok: true, message: `Saved the name and email for ${order.ref}.${note}` };
  }

  if (input.action === "release") {
    if (isPaid(order.paymentStatus)) return { ok: false, message: `${order.ref} is Paid, so it cannot be released. Change it in the Sheet first if you really need to.` };
    await GiftOrder.updateOne({ _id: id }, { $set: { paymentStatus: ps.expired } });
    const note = await sheetCells(order, { [GIFT.sheetColumns.paymentStatus]: ps.expired });
    return { ok: true, message: `${order.ref} released: its ${order.quantity} box(es) count as free again.${note}` };
  }

  if (input.action === "mark-paid") {
    let note = "";
    if (!isPaid(order.paymentStatus)) {
      await GiftOrder.updateOne({ _id: id }, { $set: { paymentStatus: ps.paid } });
      note = await sheetCells(order, { [GIFT.sheetColumns.paymentStatus]: ps.paid });
    }
    const out = await sendOrderEmail(id, "confirmation", { force: input.force });
    return { ok: out !== "failed", message: `${order.ref} is Paid; ${OUTCOME_TEXT[out]}.${note}` };
  }

  // remind
  if (!isAwaitingPayment(order.paymentStatus)) return { ok: false, message: `${order.ref} is "${order.paymentStatus}": a reminder only makes sense for "${ps.awaitingPayment}".` };
  const out = await sendOrderEmail(id, "reminder", { force: input.force });
  return { ok: out !== "failed", message: `Reminder for ${order.ref}: ${OUTCOME_TEXT[out]}.` };
}

