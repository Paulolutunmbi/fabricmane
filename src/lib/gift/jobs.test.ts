import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boxesHeld } from "./lifecycle";
import { runJobs, type JobDeps, type JobOrder } from "./jobs";

const T0 = new Date("2026-12-10T10:00:00Z");
const at = (h: number) => new Date(T0.getTime() + h * 3_600_000);

/** An in-memory store that behaves like the database (a stamp is set before "sending", like the atomic claim). */
function fake(initial: JobOrder[], sheet: Record<string, string> | null = {}) {
  const orders = initial.map((o) => ({ ...o }));
  const sent: string[] = [];
  const deps: JobDeps = {
    listOrders: async () => orders.filter((o) => /^(paid|awaiting payment|expired)$/i.test(o.paymentStatus)).map((o) => ({ ...o })),
    sheetStatuses: async () => (sheet ? new Map(Object.entries(sheet)) : null),
    setStatus: async (o, status) => { orders.find((x) => x.ref === o.ref)!.paymentStatus = status; },
    sendEmail: async (o, kind) => {
      const real = orders.find((x) => x.ref === o.ref)!;
      const field = kind === "confirmation" ? "confirmationEmailSentAt" : "reminderSentAt";
      if (real[field]) return "already-sent";
      real[field] = new Date();
      sent.push(`${kind}:${o.ref}`);
      return "sent";
    },
  };
  return { orders, sent, deps };
}
const mk = (ref: string, paymentStatus: string, extra: Partial<JobOrder> = {}): JobOrder => ({ id: ref, ref, paymentStatus, createdAt: T0, confirmationEmailSentAt: null, reminderSentAt: null, ...extra });

describe("hourly job with fake times", () => {
  it("nothing happens before 24h", async () => {
    const f = fake([mk("A", "Awaiting payment")]);
    const s = await runJobs(f.deps, { now: at(23.9) });
    assert.deepEqual([s.remindersSent, s.expired, f.sent.length], [0, 0, 0]);
  });
  it("the reminder fires at 24h, once, even if the job runs twice", async () => {
    const f = fake([mk("A", "Awaiting payment")]);
    await runJobs(f.deps, { now: at(24) });
    const second = await runJobs(f.deps, { now: at(25) });
    assert.deepEqual(f.sent, ["reminder:A"]);
    assert.equal(second.remindersSent, 0);
  });
  it("the order expires at 48h and stops counting in boxes left", async () => {
    const f = fake([mk("A", "Awaiting payment", { reminderSentAt: at(24) })]);
    assert.equal(boxesHeld([{ quantity: 3, paymentStatus: f.orders[0].paymentStatus, createdAt: T0 }], at(47)), 3);
    const s = await runJobs(f.deps, { now: at(48) });
    assert.equal(s.expired, 1);
    assert.equal(f.orders[0].paymentStatus, "Expired");
    assert.equal(boxesHeld([{ quantity: 3, paymentStatus: f.orders[0].paymentStatus, createdAt: T0 }], at(48)), 0);
  });
  it("a Paid order is never reminded or expired, and is confirmed exactly once across two runs", async () => {
    const f = fake([mk("P", "Paid")]);
    await runJobs(f.deps, { now: at(100) });
    await runJobs(f.deps, { now: at(101) });
    assert.deepEqual(f.sent, ["confirmation:P"]);
    assert.equal(f.orders[0].paymentStatus, "Paid");
  });
  it("Paid typed in the Sheet is mirrored, then confirmed in the same run", async () => {
    const f = fake([mk("A", "Awaiting payment")], { A: "Paid" });
    const s = await runJobs(f.deps, { now: at(30) });
    assert.equal(s.mirrored, 1);
    assert.equal(f.orders[0].paymentStatus, "Paid");
    assert.deepEqual(f.sent, ["confirmation:A"]); // no reminder for a paid order, even at 30h
  });
  it("Expired typed in the Sheet is mirrored and gets no email", async () => {
    const f = fake([mk("A", "Awaiting payment")], { A: "Expired" });
    await runJobs(f.deps, { now: at(30) });
    assert.equal(f.orders[0].paymentStatus, "Expired");
    assert.deepEqual(f.sent, []);
  });
  it("other Sheet words (Quote sent, blank) are not mirrored; an unreadable Sheet does not stop the job", async () => {
    const f = fake([mk("A", "Awaiting payment")], { A: "Quote sent" });
    assert.equal((await runJobs(f.deps, { now: at(1) })).mirrored, 0);
    const g = fake([mk("B", "Awaiting payment")], null);
    const s = await runJobs(g.deps, { now: at(24) });
    assert.equal(s.sheetRead, false);
    assert.deepEqual(g.sent, ["reminder:B"]);
  });
  it("dry run changes nothing and sends nothing", async () => {
    const f = fake([mk("A", "Awaiting payment"), mk("B", "Awaiting payment", { createdAt: at(-60) }), mk("P", "Paid")]);
    const s = await runJobs(f.deps, { now: at(24), dryRun: true });
    assert.equal(f.sent.length, 0);
    assert.equal(f.orders[1].paymentStatus, "Awaiting payment");
    assert.equal(s.actions.length, 3);
  });
  it("quote-pending orders are left alone", async () => {
    const f = fake([mk("Q", "Awaiting delivery quote")]);
    await runJobs(f.deps, { now: at(500) });
    assert.equal(f.sent.length, 0);
  });
});
