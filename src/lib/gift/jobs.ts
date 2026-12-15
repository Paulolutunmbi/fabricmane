/**
 * The hourly job, in one place (used by POST /api/gift/jobs and scripts/gift-run-jobs.ts). In order:
 *   a. mirror manual Payment status changes (Paid, Expired) from the Sheet into the database (the Sheet wins);
 *   b. Paid orders with no confirmation sent -> "payment confirmed" email;
 *   c. Awaiting-payment orders older than reminderAfterHours with no reminder -> reminder email;
 *   d. Awaiting-payment orders older than expireAfterHours -> status Expired (database and Sheet).
 * Real orders only; in test mode (GIFT_TEST_MODE=1) test orders only, and the "Test orders" tab only.
 * All side effects go through `JobDeps`, so the rules can be tested with fake times and an in-memory store.
 */
import { connectDb } from "../db";
import { GiftOrder, giftTestMode, type IGiftOrder } from "./GiftOrder";
import { sendOrderEmail, type EmailKind, type SendOutcome } from "./customer-emails";
import { dueAction, isAwaitingPayment, isExpiredStatus, isPaid } from "./lifecycle";
import { GIFT } from "./settings";
import { readOrderTable, sheetTarget, updateOrderCells } from "./sheets";

export type JobOrder = Pick<IGiftOrder, "ref" | "paymentStatus" | "createdAt" | "confirmationEmailSentAt" | "reminderSentAt"> & { id: string };

export interface JobDeps {
  /** Orders that may need work: Paid, or Awaiting payment (current mode only). */
  listOrders(): Promise<JobOrder[]>;
  /** ref -> Payment status as typed in the Sheet; null when the Sheet cannot be read. */
  sheetStatuses(): Promise<Map<string, string> | null>;
  setStatus(order: JobOrder, status: string): Promise<void>;
  sendEmail(order: JobOrder, kind: EmailKind): Promise<SendOutcome>;
}

export interface JobSummary {
  dryRun: boolean;
  mirrored: number;
  confirmationsSent: number;
  remindersSent: number;
  expired: number;
  failed: number;
  sheetRead: boolean;
  actions: string[];
}

export async function runJobs(deps: JobDeps, opts: { now?: Date; dryRun?: boolean } = {}): Promise<JobSummary> {
  const now = opts.now ?? new Date();
  const dry = !!opts.dryRun;
  const s: JobSummary = { dryRun: dry, mirrored: 0, confirmationsSent: 0, remindersSent: 0, expired: 0, failed: 0, sheetRead: false, actions: [] };
  const note = (m: string) => s.actions.push(m);

  const orders = await deps.listOrders();

  // a. The Sheet wins for Paid and Expired.
  const sheet = await deps.sheetStatuses();
  s.sheetRead = sheet !== null;
  if (sheet) {
    for (const o of orders) {
      const theirs = sheet.get(o.ref);
      if (theirs === undefined || theirs.trim().toLowerCase() === o.paymentStatus.trim().toLowerCase()) continue;
      const wanted = isPaid(theirs) ? GIFT.paymentStatus.paid : isExpiredStatus(theirs) ? GIFT.paymentStatus.expired : null;
      if (!wanted) continue;
      note(`${o.ref}: Sheet says ${wanted}, database said ${o.paymentStatus}`);
      if (!dry) await deps.setStatus(o, wanted);
      s.mirrored++;
      o.paymentStatus = wanted; // later steps see the new status (in a dry run too, so the plan is realistic)
    }
  }

  // b. confirmation, c. reminder, d. expiry
  for (const o of orders) {
    if (isPaid(o.paymentStatus)) {
      if (o.confirmationEmailSentAt) continue;
      note(`${o.ref}: send payment confirmation`);
      if (dry) continue;
      const r = await deps.sendEmail(o, "confirmation");
      if (r === "sent") s.confirmationsSent++;
      else if (r === "failed") s.failed++;
      continue;
    }
    if (!isAwaitingPayment(o.paymentStatus)) continue;
    const action = dueAction(o, now);
    if (action === "remind") {
      note(`${o.ref}: send reminder`);
      if (dry) continue;
      const r = await deps.sendEmail(o, "reminder");
      if (r === "sent") s.remindersSent++;
      else if (r === "failed") s.failed++;
    } else if (action === "expire") {
      note(`${o.ref}: expire (release boxes)`);
      if (dry) continue;
      await deps.setStatus(o, GIFT.paymentStatus.expired);
      s.expired++;
    }
  }
  return s;
}

/** The real thing: MongoDB, the Sheet and the mail module. */
export function liveDeps(): JobDeps {
  const test = giftTestMode();
  const target = sheetTarget(test);
  return {
    async listOrders() {
      await connectDb();
      const docs = await GiftOrder.find({
        isTest: test ? true : { $ne: true },
        $or: [{ paymentStatus: { $regex: /^\s*(paid|awaiting payment|expired)\s*$/i } }],
      })
        .select({ ref: 1, paymentStatus: 1, createdAt: 1, confirmationEmailSentAt: 1, reminderSentAt: 1 })
        .lean();
      return docs.map((d) => ({ id: String(d._id), ref: d.ref, paymentStatus: d.paymentStatus, createdAt: d.createdAt, confirmationEmailSentAt: d.confirmationEmailSentAt ?? null, reminderSentAt: d.reminderSentAt ?? null }));
    },
    async sheetStatuses() {
      if (!target) return null;
      try {
        const { rows } = await readOrderTable(target);
        return new Map(rows.map((r) => [r.cells[GIFT.sheetColumns.ref], r.cells[GIFT.sheetColumns.paymentStatus] ?? ""]));
      } catch (err) {
        console.error(`Gift jobs: Sheet unreadable (${err instanceof Error ? err.message : "error"})`);
        return null;
      }
    },
    async setStatus(o, status) {
      await connectDb();
      await GiftOrder.updateOne({ _id: o.id }, { $set: { paymentStatus: status } });
      if (!target) return;
      try {
        await updateOrderCells(target, o.ref, { [GIFT.sheetColumns.paymentStatus]: status });
      } catch (err) {
        console.error(`Gift order ${o.ref}: Sheet status not updated (${err instanceof Error ? err.message : "error"})`);
      }
    },
    sendEmail: (o, kind) => sendOrderEmail(o.id, kind),
  };
}
