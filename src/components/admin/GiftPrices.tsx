"use client";

import { useEffect, useState } from "react";
import { naira } from "@/lib/gift/pricing";
import { TIER_LIST, bulkUnitPrice, type GiftPrices as Prices } from "@/lib/gift/settings";

type Draft = Record<keyof Prices, string>;

const FIELDS: { key: keyof Prices; label: string; hint: string; prefix?: string; suffix?: string }[] = [
  { key: "outsideLagosFee", label: "Delivery fee outside Lagos", hint: "Flat fee per order. Lagos stays free; abroad is quoted on WhatsApp.", prefix: "₦" },
  { key: "bulkMinBoxes", label: "Bulk discount from", hint: "Orders of this many boxes or more get the discount (and are quoted on WhatsApp).", suffix: "boxes" },
  { key: "bulkDiscountPercent", label: "Bulk discount", hint: "Taken off the box price for bulk orders.", suffix: "%" },
];

const toDraft = (p: Prices): Draft => ({ outsideLagosFee: String(p.outsideLagosFee), bulkMinBoxes: String(p.bulkMinBoxes), bulkDiscountPercent: String(p.bulkDiscountPercent) });

/** Slide-over for the gift prices (both tiers): the delivery fee outside Lagos and the bulk discount. */
export function GiftPrices({ onClose, onNote }: { onClose: () => void; onNote: (message: string) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/gift-prices", { cache: "no-store" })
      .then((res) => res.json().then((data: Prices & { error?: string }) => ({ res, data })))
      .then(({ res, data }) => {
        if (!alive) return;
        if (!res.ok) throw new Error(data.error);
        setDraft(toDraft(data));
        setSaved(toDraft(data));
      })
      .catch((err: unknown) => alive && setError(err instanceof Error && err.message ? err.message : "Could not load the gift prices."));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const changed = !!draft && !!saved && FIELDS.some((f) => draft[f.key] !== saved[f.key]);
  const percent = Number(draft?.bulkDiscountPercent);
  const preview =
    draft && draft.bulkDiscountPercent !== "" && percent >= 0 && percent <= 90
      ? TIER_LIST.map((t) => `${t.name} ${naira(bulkUnitPrice({ boxPrice: t.boxPrice, bulkDiscountPercent: percent }))}`).join(", ")
      : null;

  async function save() {
    if (!draft) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/admin/gift-prices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = (await res.json()) as { ok: boolean; message: string; prices?: Prices };
      if (!res.ok || !data.ok || !data.prices) {
        setError(data.message || "Could not save. Please try again.");
      } else {
        const p = data.prices;
        setDraft(toDraft(p));
        setSaved(toDraft(p));
        setNotice(data.message);
        onNote(`Gift prices saved: delivery outside Lagos ${naira(p.outsideLagosFee)}; ${p.bulkDiscountPercent}% off from ${p.bulkMinBoxes} boxes.`);
      }
    } catch {
      setError("Could not reach the server. Nothing was changed. Please try again.");
    }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside role="dialog" aria-label="Gift prices" onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-md flex-col bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-xl">Gift prices</h2>
          <button type="button" onClick={onClose} className="h-11 rounded-full px-4 text-sm font-bold hover:text-brand">
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">
          <p className="text-sm text-muted">
            Box prices: {TIER_LIST.map((t) => `${t.name} ${naira(t.boxPrice)}`).join(", ")}. The fee and discount below apply to both. Changes show on the gift page and apply to new orders straight away. Orders already placed keep their prices.
          </p>
          {!draft && !error && <p className="mt-6 text-muted">Loading...</p>}
          {draft && (
            <form
              className="mt-5 space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="font-bold">{f.label}</span>
                  <span className="mt-1 flex items-center gap-2">
                    {f.prefix && <span className="text-lg font-bold">{f.prefix}</span>}
                    <input
                      inputMode="numeric"
                      value={draft[f.key]}
                      disabled={busy}
                      onChange={(e) => setDraft((d) => (d ? { ...d, [f.key]: e.target.value.replace(/[^\d]/g, "") } : d))}
                      className="h-12 w-full rounded-xl border-[1.5px] border-line px-3 text-base text-ink disabled:opacity-60"
                    />
                    {f.suffix && <span className="shrink-0 text-muted">{f.suffix}</span>}
                  </span>
                  <span className="mt-1 block text-xs text-muted">{f.hint}</span>
                  {f.key === "bulkDiscountPercent" && preview && <span className="mt-1 block text-sm font-medium">Bulk price per box: {preview}</span>}
                </label>
              ))}
              <button type="submit" disabled={busy || !changed} className="h-12 w-full rounded-full bg-brand font-bold text-white transition-colors hover:bg-brand-dark disabled:opacity-50">
                {busy ? "Saving..." : "Save prices"}
              </button>
            </form>
          )}
          {error && <p role="alert" className="mt-4 text-sm font-bold text-brand-dark">{error}</p>}
          {notice && <p role="status" className="mt-4 text-sm font-bold">{notice}</p>}
        </div>
      </aside>
    </div>
  );
}
