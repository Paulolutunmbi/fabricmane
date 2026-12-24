"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminOrderRow } from "@/lib/gift/admin-ops";

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function age(iso: string): string {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  return h < 1 ? "under 1h" : h < 48 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

const STATUS_COLOUR: Record<string, string> = {
  paid: "bg-green-100 text-green-900",
  "awaiting payment": "bg-amber-100 text-amber-900",
  expired: "bg-neutral-200 text-neutral-700",
};

/** The owner's gift orders: newest first, with Paid / Reminder / Release buttons and a name and email editor. */
export function GiftOrders({ base }: { base: string }) {
  const [orders, setOrders] = useState<AdminOrderRow[] | null>(null);
  const [showTest, setShowTest] = useState(false);
  const [emailOn, setEmailOn] = useState(true);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string; email: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/gifts${showTest ? "?test=1" : ""}`, { cache: "no-store" });
      const data = (await res.json()) as { orders?: AdminOrderRow[]; emailEnabled?: boolean; error?: string };
      if (!res.ok || !data.orders) throw new Error(data.error);
      setOrders(data.orders);
      setEmailOn(data.emailEnabled !== false);
    } catch (err) {
      setMessage({ text: err instanceof Error && err.message ? err.message : "Could not load the orders.", ok: false });
    }
  }, [showTest]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load, then reload when the test toggle changes
    void load();
  }, [load]);

  async function act(o: AdminOrderRow, body: Record<string, unknown>, confirmText: string) {
    if (!window.confirm(confirmText)) return;
    setBusy(o.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/gifts/${o.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json()) as { ok: boolean; message: string };
      setMessage({ text: data.message, ok: res.ok && data.ok });
      if (res.ok && body.action === "edit") setEditing(null);
      await load();
    } catch {
      setMessage({ text: "Network problem. Please try again.", ok: false });
    } finally {
      setBusy("");
    }
  }

  const btn = "min-h-11 rounded-full border border-ink/20 px-4 text-sm font-semibold disabled:opacity-50";
  const dot = (at: string | null) => (at ? <span className="text-green-700">sent {when(at)}</span> : <span className="text-muted">not sent</span>);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl">Gift orders</h1>
        <a href={base || "/"} className="text-sm underline">Back to admin</a>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showTest} onChange={(e) => setShowTest(e.target.checked)} className="size-5" />
        Show test orders
      </label>
      {message && (
        <p role="status" className={`mt-3 rounded-xl p-3 text-sm ${message.ok ? "bg-green-50 text-green-900" : "bg-brand/5 text-brand-dark"}`}>
          {message.text}
        </p>
      )}
      {!orders ? (
        <p className="mt-6 text-muted">Loading…</p>
      ) : orders.length === 0 ? (
        <p className="mt-6 text-muted">No orders yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {orders.map((o) => {
            const status = o.paymentStatus.trim().toLowerCase();
            const isEditing = editing?.id === o.id;
            return (
              <li key={o.id} className="rounded-2xl border border-ink/15 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-base font-bold">
                    {o.ref} {o.isTest && <span className="ml-1 rounded bg-neutral-200 px-1.5 text-xs font-semibold">TEST</span>}
                  </p>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_COLOUR[status] ?? "bg-blue-100 text-blue-900"}`}>{o.paymentStatus}</span>
                </div>
                {isEditing ? (
                  <div className="mt-3 space-y-2">
                    <label className="block font-medium">Name<input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="mt-1 h-11 w-full rounded-lg border border-ink/25 px-3" /></label>
                    <label className="block font-medium">Email<input type="email" inputMode="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} className="mt-1 h-11 w-full rounded-lg border border-ink/25 px-3" /></label>
                    <div className="flex gap-2">
                      <button className={btn} disabled={busy === o.id} onClick={() => act(o, { action: "edit", buyerName: editing.name, buyerEmail: editing.email }, `Save this name and email on ${o.ref} and in the Sheet?`)}>Save</button>
                      <button className={btn} onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1">
                    {o.buyerName} · {o.buyerEmail}{" "}
                    <button className="underline" onClick={() => setEditing({ id: o.id, name: o.buyerName, email: o.buyerEmail })}>Edit</button>
                  </p>
                )}
                <p className="mt-1 text-muted">
                  <span className="font-medium text-ink">{o.gift}</span> · {o.tier} · {o.quantity} {o.quantity === 1 ? "box" : "boxes"} · {o.total === null ? "total to be confirmed" : naira(o.total)} · placed {when(o.createdAt)} ({age(o.createdAt)} ago)
                </p>
                <p className="mt-1 text-muted">
                  Received email: {dot(o.receivedEmailSentAt)} · Confirmation: {dot(o.confirmationEmailSentAt)} · Reminder: {dot(o.reminderSentAt)}
                </p>
                {o.emailError && <p className="mt-1 text-brand-dark">Last email error: {o.emailError}</p>}
                {!o.sheetSynced && <p className="mt-1 text-brand-dark">Not in the Sheet yet.</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className={btn}
                    disabled={busy === o.id}
                    onClick={() =>
                      o.confirmationEmailSentAt
                        ? act(o, { action: "mark-paid", force: true }, `The confirmation for ${o.ref} was already sent. Send it AGAIN?`)
                        : act(o, { action: "mark-paid" }, emailOn ? `Mark ${o.ref} as Paid and email the confirmation to the customer?` : `Mark ${o.ref} as Paid? (Email is off: then send the confirmation on WhatsApp.)`)
                    }
                  >
                    {!emailOn ? "Mark paid" : o.confirmationEmailSentAt ? "Confirmation already sent: send again" : "Mark paid and send confirmation"}
                  </button>
                  {emailOn && status === "awaiting payment" && (
                    <button
                      className={btn}
                      disabled={busy === o.id}
                      onClick={() =>
                        o.reminderSentAt
                          ? act(o, { action: "remind", force: true }, `A reminder for ${o.ref} was already sent. Send it AGAIN?`)
                          : act(o, { action: "remind" }, `Send the payment reminder for ${o.ref} now?`)
                      }
                    >
                      {o.reminderSentAt ? "Reminder already sent: send again" : "Send reminder now"}
                    </button>
                  )}
                  {!emailOn && o.whatsappConfirmation && status === "paid" && (
                    <a className={btn} href={o.whatsappConfirmation} target="_blank" rel="noopener noreferrer">
                      Send confirmation on WhatsApp
                    </a>
                  )}
                  {!emailOn && o.whatsappReminder && status === "awaiting payment" && (
                    <a className={btn} href={o.whatsappReminder} target="_blank" rel="noopener noreferrer">
                      Send reminder on WhatsApp
                    </a>
                  )}
                  {status !== "paid" && status !== "expired" && (
                    <button className={btn} disabled={busy === o.id} onClick={() => act(o, { action: "release" }, `Release ${o.ref}? Its ${o.quantity} box(es) become available again and the order shows Expired.`)}>
                      Release / expire order
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
