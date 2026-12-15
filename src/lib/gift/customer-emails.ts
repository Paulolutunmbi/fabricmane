/**
 * The three customer emails (order received, payment confirmed, reminder) and the code that sends them once.
 * Plain, mobile-friendly, no images. They NEVER contain the card message, a street address or anyone else's phone
 * number: only the order summary, the bank details, deadlines and a WhatsApp button.
 *
 * Idempotency: each email has its own *SentAt field on the order. It is set with an atomic findOneAndUpdate BEFORE
 * sending (so two runs can never both send), and put back if sending fails (the error is kept in emailError).
 * Test mode (GIFT_TEST_MODE=1): only test orders are emailed, and only to GIFT_TEST_EMAIL_TO; without it nothing is sent.
 * Nothing here throws into the order flow.
 */
import { connectDb } from "../db";
import { formatDay, lagosDateTime } from "./dates";
import { deliveriesOf, GiftOrder, giftTestMode, type IGiftOrder } from "./GiftOrder";
import { payByTime } from "./lifecycle";
import { emailEnabled, sendMail } from "./mail";

/**
 * emailsStartAt guard: orders placed before GIFT_EMAILS_START_AT (an ISO time, set when email is switched on) never get
 * a customer email, so switching email on later does not email orders that were already handled on WhatsApp.
 * Unset = no cut-off. An unparseable value blocks every email (safer than mailing old orders).
 */
export function emailsStartAt(): Date | null {
  const raw = (process.env.GIFT_EMAILS_START_AT ?? "").trim();
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? new Date(8.64e15) : d;
}

export function beforeEmailsStart(createdAt: Date, start: Date | null = emailsStartAt()): boolean {
  return start !== null && new Date(createdAt).getTime() < start.getTime();
}
import { naira } from "./pricing";
import { GIFT } from "./settings";
import { sheetTarget, updateOrderCells } from "./sheets";

export type EmailKind = "received" | "confirmation" | "reminder";

const FIELD = { received: "receivedEmailSentAt", confirmation: "confirmationEmailSentAt", reminder: "reminderSentAt" } as const;

export type EmailOrder = Pick<
  IGiftOrder,
  "ref" | "isTest" | "buyerName" | "buyerEmail" | "giftTier" | "giftOption" | "quantity" | "total" | "quoteNeeded" | "createdAt" | "preferredDeliveryDate" | "deliveryArea"
> & { deliveryDates?: string[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** True while the bank details in settings.ts are still placeholders (the report must warn about it). */
export function bankIsPlaceholder(bank = GIFT.bank): boolean {
  return Object.values(bank).some((v) => !v.trim() || /x{3,}|todo|placeholder|tbc|your /i.test(v)) || !/^\d{10}$/.test(bank.accountNumber.trim());
}

export function whatsappLink(ref: string): string {
  return `https://wa.me/${GIFT.whatsappNumber}?text=${encodeURIComponent(`Payment receipt for ${ref}`)}`;
}

const tierName = (o: EmailOrder) => (GIFT.tiers[o.giftTier] ?? GIFT.tiers["59k"]).name;
const deadline = (o: EmailOrder) => `${lagosDateTime(payByTime(o.createdAt))} (Lagos time)`;
const totalLine = (o: EmailOrder) => (o.total === null || o.quoteNeeded ? "Delivery fee to be confirmed (we will send you the total on WhatsApp)" : naira(o.total));

function summaryLines(o: EmailOrder): [string, string][] {
  return [
    ["Order", o.ref],
    ["Gift", `${tierName(o)}: ${o.giftOption}`],
    ["Boxes", String(o.quantity)],
    ["Total", totalLine(o)],
  ];
}

function bankLines(): [string, string][] {
  return [["Bank", GIFT.bank.bankName], ["Account name", GIFT.bank.accountName], ["Account number", GIFT.bank.accountNumber]];
}

function cutoffText(o: EmailOrder): string {
  const lagos = o.deliveryArea === "lagos";
  const when = formatDay(lagos ? GIFT.cutoffs.lagos : GIFT.cutoffs.outsideLagos);
  return lagos ? `Lagos orders placed by ${when} arrive before Christmas.` : `Orders outside Lagos placed by ${when} arrive before Christmas.`;
}

interface Piece {
  subject: string;
  intro: string;
  rows: [string, string][];
  extra?: string[];
  bank?: boolean;
  button: boolean;
}

function render(o: EmailOrder, p: Piece): { subject: string; text: string; html: string } {
  const greeting = `Hi ${o.buyerName.split(" ")[0]},`;
  const bank = p.bank ? bankLines() : [];
  const wa = whatsappLink(o.ref);
  const text = [
    greeting, "", p.intro, "",
    ...p.rows.map(([k, v]) => `${k}: ${v}`),
    ...(bank.length ? ["", "Pay by bank transfer to:", ...bank.map(([k, v]) => `${k}: ${v}`), `Use ${o.ref} as the transfer reference.`] : []),
    ...(p.extra ? ["", ...p.extra] : []),
    ...(p.button ? ["", `Send your payment receipt on WhatsApp: ${wa}`] : []),
    "", `${GIFT.name} by The Fabric Mane`,
  ].join("\n");
  const table = (rows: [string, string][]) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows
      .map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b6b6b;width:42%;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`)
      .join("")}</table>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee"><div style="max-width:520px;margin:0 auto;padding:20px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f1f1f">
<div style="background:#fff;padding:24px;border-radius:8px">
<p style="margin:0 0 12px">${esc(greeting)}</p><p style="margin:0 0 16px">${esc(p.intro)}</p>
${table(p.rows)}
${bank.length ? `<p style="margin:20px 0 6px;font-weight:600">Pay by bank transfer to:</p>${table(bank)}<p style="margin:6px 0 0;color:#6b6b6b">Use ${esc(o.ref)} as the transfer reference.</p>` : ""}
${(p.extra ?? []).map((l) => `<p style="margin:16px 0 0">${esc(l)}</p>`).join("")}
${p.button ? `<p style="margin:24px 0 0"><a href="${esc(wa)}" style="display:inline-block;background:#1f7a4d;color:#fff;text-decoration:none;padding:14px 22px;border-radius:6px;font-weight:600">Send your payment receipt on WhatsApp</a></p>` : ""}
</div><p style="text-align:center;color:#8a8a8a;font-size:13px">${esc(GIFT.name)} by The Fabric Mane</p></div></body></html>`;
  return { subject: `${o.isTest ? "[TEST] " : ""}${p.subject}`, text, html };
}

/** Subject, plain text and HTML of one customer email. Pure (tested). */
export function buildCustomerEmail(kind: EmailKind, o: EmailOrder): { subject: string; text: string; html: string } {
  if (kind === "received") {
    return render(o, {
      subject: `We have your order ${o.ref}`,
      intro: o.quoteNeeded
        ? "Thank you for your order. We will message you on WhatsApp with the delivery cost, then you can pay by bank transfer."
        : `Thank you for your order. Your boxes are held until ${deadline(o)}. Please pay by bank transfer before then.`,
      rows: [...summaryLines(o), ...(o.quoteNeeded ? [] : [["Pay by", deadline(o)] as [string, string]])],
      bank: !o.quoteNeeded,
      button: true,
    });
  }
  if (kind === "confirmation") {
    const dates = o.deliveryDates?.length ? o.deliveryDates : [o.preferredDeliveryDate];
    return render(o, {
      subject: `Payment received for ${o.ref}`,
      intro: "Thank you, your payment is confirmed. We are preparing your gift.",
      rows: [...summaryLines(o), ["Delivery date", dates.map((d) => formatDay(d, true)).join(", ")]],
      extra: [cutoffText(o), "Questions? Just reply to this email or message us on WhatsApp."],
      button: false,
    });
  }
  return render(o, {
    subject: `Reminder: your order ${o.ref} is not paid yet`,
    intro: `Your order is still waiting for payment. Please pay by ${deadline(o)}.`,
    rows: summaryLines(o),
    bank: true,
    extra: [`Unpaid orders are released after the deadline, so the boxes can go to someone else. Already paid? Send your receipt on WhatsApp and ignore this reminder.`],
    button: true,
  });
}

/** The email view of a stored order (all deliveries' dates; Lagos only when every box goes to Lagos). */
export function toEmailOrder(doc: Parameters<typeof deliveriesOf>[0] & Omit<EmailOrder, "deliveryDates" | "deliveryArea">): EmailOrder {
  const ds = deliveriesOf(doc);
  return { ...doc, deliveryDates: ds.map((d) => d.preferredDeliveryDate), deliveryArea: ds.every((d) => d.deliveryArea === "lagos") ? "lagos" : "outside-lagos" };
}

/** While email is off: a WhatsApp chat with the buyer, prefilled with the same words as the email. */
export function whatsappToBuyer(phone: string, kind: EmailKind, o: EmailOrder): string | null {
  const digits = phone.replace(/\D/g, "").replace(/^0(?=\d{10}$)/, "234");
  return digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(buildCustomerEmail(kind, o).text)}` : null;
}

export type SendOutcome = "sent" | "already-sent" | "skipped" | "failed";

/**
 * Sends one customer email once. `force` re-sends one that was already sent (the admin "Send again" confirm).
 * Stamps the Sheet column for confirmation and reminder emails. Never throws.
 */
export async function sendOrderEmail(orderId: string, kind: EmailKind, opts: { force?: boolean } = {}): Promise<SendOutcome> {
  try {
    await connectDb();
    const field = FIELD[kind];
    const peek = await GiftOrder.findById(orderId).lean();
    if (!peek) return "skipped";
    const testMode = giftTestMode();
    if (peek.isTest !== testMode) return "skipped"; // test mode touches test orders only; production never touches test orders
    if (!emailEnabled()) return "skipped"; // email off: the admin page offers WhatsApp instead; nothing is stamped
    if (beforeEmailsStart(peek.createdAt)) return "skipped";
    let to = peek.buyerEmail;
    if (testMode) {
      to = (process.env.GIFT_TEST_EMAIL_TO ?? "").trim();
      if (!to) {
        console.log(`Gift order ${peek.ref}: ${kind} email skipped (test mode and GIFT_TEST_EMAIL_TO not set)`);
        return "skipped";
      }
    }
    const now = new Date();
    const previous = peek[field] ?? null;
    const claimed = await GiftOrder.findOneAndUpdate(opts.force ? { _id: orderId } : { _id: orderId, [field]: null }, { $set: { [field]: now } }, { returnDocument: "after" }).lean();
    if (!claimed) return "already-sent";
    const emailOrder = toEmailOrder(claimed);
    const result = await sendMail({ to, ...buildCustomerEmail(kind, emailOrder) });
    if (!result.ok) {
      await GiftOrder.updateOne({ _id: orderId }, { $set: { [field]: opts.force ? previous : null, emailError: `${kind}: ${result.error}`.slice(0, 300) } });
      console.error(`Gift order ${claimed.ref}: ${kind} email failed (${result.error})`);
      return "failed";
    }
    await GiftOrder.updateOne({ _id: orderId }, { $set: { emailError: null } });
    console.log(`Gift order ${claimed.ref}: ${kind} email sent (${result.provider})`);
    if (kind !== "received") await stampSheet(claimed.ref, claimed.isTest, kind, now);
    return "sent";
  } catch (err) {
    console.error(`Gift order ${orderId}: ${kind} email error (${err instanceof Error ? err.message : "error"})`);
    return "failed";
  }
}

/** Writes the send time in the Sheet ("Confirmation email sent" / "Reminder sent"). A failure is only logged. */
async function stampSheet(ref: string, isTest: boolean, kind: "confirmation" | "reminder", at: Date): Promise<void> {
  const target = sheetTarget(isTest);
  if (!target) return;
  try {
    const header = kind === "confirmation" ? GIFT.sheetColumns.confirmationEmailSent : GIFT.sheetColumns.reminderSent;
    await updateOrderCells(target, ref, { [header]: lagosDateTime(at) });
  } catch (err) {
    console.error(`Gift order ${ref}: Sheet stamp failed (${err instanceof Error ? err.message : "error"})`);
  }
}
