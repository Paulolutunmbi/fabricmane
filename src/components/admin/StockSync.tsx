"use client";

import { useEffect, useRef, useState } from "react";
import type { SyncStatus } from "@/lib/admin/sync-ops";

const OUTCOME: Record<string, string> = {
  held: "Held (skipped)",
  kept_previous: "Kept previous stock",
  unchanged: "Nothing changed",
  nothing_new: "Nothing new",
  staged: "Waiting for approval",
  published: "Published",
  discarded: "Discarded",
  partial: "Partly failed",
  run_requested: "Sync started",
  test_requested: "Test started",
};

/** Run counts shown under each "Recent runs" line, in this order; zeros and missing keys are left out. */
const COUNT_LABELS: [string, string][] = [
  ["found", "found"],
  ["imported", "new"],
  ["restocked", "back in stock"],
  ["alreadyOnSite", "already on site"],
  ["duplicatesInRun", "repeats in the run"],
  ["needsReview", "needs review"],
  ["failed", "failed"],
];
const countLine = (counts: Record<string, number>) =>
  COUNT_LABELS.filter(([k]) => typeof counts[k] === "number" && counts[k] > 0).map(([k, label]) => `${counts[k]} ${label}`).join(" · ");

const STATUS_LABEL: Record<string, string> = { live: "live", archived: "on site", staged: "waiting" };

const when = (iso: string) => new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const btnPrimary = "h-11 rounded-full bg-brand px-5 text-sm font-bold text-white transition-colors hover:bg-brand-dark disabled:opacity-50";
const btnOutline = "h-11 rounded-full border-[1.5px] border-ink px-5 text-sm font-bold transition-colors hover:border-brand hover:text-brand disabled:opacity-50";

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-brand" : "bg-line"}`}>
      <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-7" : "left-1"}`} />
    </button>
  );
}

/** Slide-over for the Google Drive stock sync: run it, hold weeks, approve or discard new stock, change the rules. */
export function StockSync({ onClose, onNote }: { onClose: () => void; onNote: (message: string) => void }) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState({ minImages: "5", minRatio: "30", keepBatches: "3" });
  const [tick, setTick] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false); // "Clear" asks once more before the log is emptied
  const [watchLeft, setWatchLeft] = useState(0); // after Sync now / Test run: re-check every 10 s, up to 3 minutes
  const startedAt = useRef(0);

  useEffect(() => {
    if (watchLeft <= 0) return;
    const t = setTimeout(() => {
      setTick((n) => n + 1);
      setWatchLeft((n) => n - 1);
    }, 10_000);
    return () => clearTimeout(t);
  }, [watchLeft]);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/sync", { cache: "no-store" })
      .then((res) => res.json().then((data: SyncStatus & { error?: string }) => ({ res, data })))
      .then(({ res, data }) => {
        if (!alive) return;
        if (!res.ok) throw new Error(data.error);
        setStatus(data);
        // A sync we started has reported back: say so and stop waiting.
        const latest = data.logs[0];
        if (startedAt.current && latest && !latest.outcome.endsWith("_requested") && new Date(latest.at).getTime() > startedAt.current - 20_000) {
          setNotice(`Finished: ${OUTCOME[latest.outcome] ?? latest.outcome}${latest.reason ? ` (${latest.reason})` : ""}`);
          startedAt.current = 0;
          setWatchLeft(0);
        }
        setDraft({ minImages: String(data.settings.minImages), minRatio: String(Math.round(data.settings.minRatio * 100)), keepBatches: String(data.settings.keepBatches) });
        setError("");
      })
      .catch(() => alive && setError("Could not load the stock sync status."));
    return () => {
      alive = false;
    };
  }, [tick]);

  async function call(label: string, url: string, init: RequestInit, refresh = true) {
    setBusy(label);
    setNotice("");
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const data = (await res.json()) as { message?: string; error?: string };
      setNotice(data.message ?? data.error ?? (res.ok ? "Done." : "That did not work."));
      if (res.ok && label.startsWith("publish")) onNote(data.message ?? "Published.");
      if (res.ok && label === "run") {
        startedAt.current = new Date().getTime();
        setWatchLeft(18);
      }
      if (refresh) setTick((t) => t + 1);
    } catch {
      setNotice("That did not work. Please try again.");
    }
    setBusy("");
  }

  const patch = (label: string, body: object) => call(label, "/api/admin/sync", { method: "PATCH", body: JSON.stringify(body) });
  const post = (action: string, key?: string) => call(action, `/api/admin/sync/${action}`, { method: "POST", body: JSON.stringify({ key }) });

  const s = status?.settings;
  const holdRow = (key: string, label: string, on: boolean) => (
    <div key={key} className="flex items-center justify-between gap-3 py-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted">{on ? "On hold: skipped, the site keeps its stock" : "Will be fetched on Tuesday"}</p>
      </div>
      <Switch on={on} label={`Hold ${label}`} disabled={!!busy} onChange={(v) => patch("hold", { hold: { key, on: v } })} />
    </div>
  );

  function saveRules() {
    const minImages = Number(draft.minImages);
    const keepBatches = Number(draft.keepBatches);
    const minRatio = Number(draft.minRatio) / 100;
    if (![minImages, keepBatches, minRatio].every(Number.isFinite)) return setNotice("Please use numbers only.");
    patch("rules", { minImages, keepBatches, minRatio });
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside role="dialog" aria-label="Stock sync" onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-md flex-col bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-xl">Stock sync</h2>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => { setNotice(""); setTick((t) => t + 1); }} className="h-11 rounded-full px-3 text-sm font-bold text-muted hover:text-brand">Refresh</button>
            <button type="button" onClick={onClose} className="h-11 rounded-full px-4 text-sm font-bold hover:text-brand">Close</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-6">
          {error && <p className="py-4 text-sm font-medium text-brand-dark">{error}</p>}
          {!status && !error && <p className="py-4 text-sm text-muted">Loading...</p>}
          {notice && <p role="status" className="mt-3 rounded-xl bg-tile px-3 py-2 text-sm font-medium">{notice}</p>}

          {status && s && (
            <>
              <section className="border-b border-line py-4">
                <h3 className="text-base">Waiting for your approval</h3>
                {!status.staged ? (
                  <p className="mt-1 text-sm text-muted">Nothing is waiting. New stock from Drive shows up here when &ldquo;Ask me first&rdquo; is on.</p>
                ) : (
                  <div className="mt-2">
                    <p className="text-sm">
                      <strong>{status.staged.ready}</strong> fabric(s) ready to go live from <strong>{status.staged.key}</strong>
                      {status.staged.needsReview > 0 && <>, and <strong>{status.staged.needsReview}</strong> with no name or an unclear price that stay hidden for review</>}.
                    </p>
                    <ul className="mt-3 grid grid-cols-3 gap-2">
                      {status.staged.previews.map((p) => (
                        <li key={p.fabricId} className="overflow-hidden rounded-xl border border-line">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {p.image ? <img src={p.image} alt={p.name} className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5] bg-tile" />}
                          <p className="truncate px-1.5 pt-1 text-xs font-medium">{p.name}</p>
                          <p className="truncate px-1.5 pb-1 text-[11px] text-muted">{p.price}{p.status === "needs_review" ? " · review" : ""}</p>
                        </li>
                      ))}
                    </ul>
                    {status.staged.fabrics > status.staged.previews.length && <p className="mt-1 text-xs text-muted">Showing {status.staged.previews.length} of {status.staged.fabrics}.</p>}
                    {status.staged.willRemove > 0 && (
                      <p className="mt-3 text-sm font-medium text-brand-dark">
                        Publishing removes {status.staged.willRemoveKeys.length ? status.staged.willRemoveKeys.join(", ") : `${status.staged.willRemove} older week(s)`} from the site and deletes their photos from Cloudinary.
                      </p>
                    )}
                    <div className="mt-3 flex gap-2">
                      <button type="button" disabled={!!busy} onClick={() => post("publish", status.staged?.key)} className={`${btnPrimary} flex-1`}>{busy === "publish" ? "Publishing..." : "Publish"}</button>
                      <button type="button" disabled={!!busy} onClick={() => confirm("Discard this batch? Its photos will be deleted from Cloudinary.") && post("discard", status.staged?.key)} className={btnOutline}>{busy === "discard" ? "Discarding..." : "Discard"}</button>
                    </div>
                  </div>
                )}
              </section>

              <section className="border-b border-line py-4">
                <h3 className="text-base">Run now</h3>
                <p className="mt-1 text-sm text-muted">The sync also runs by itself every Tuesday at 12:00 noon (Lagos).</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={!!busy || !status.runConfigured} onClick={() => post("run")} className={`${btnPrimary} flex-1`}>{busy === "run" ? "Starting..." : "Sync now"}</button>
                  <button type="button" disabled={!!busy || !status.runConfigured} onClick={() => post("test")} className={btnOutline}>{busy === "test" ? "Starting..." : "Test run"}</button>
                </div>
                {!status.runConfigured && <p className="mt-2 text-xs text-muted">Needs GH_SYNC_TOKEN and GH_SYNC_REPO in Vercel before these buttons work.</p>}
              </section>

              <section className="border-b border-line py-4">
                <h3 className="text-base">Skip fetching (hold)</h3>
                <p className="text-sm text-muted">If no new stock is coming on a Tuesday, turn that week on. The site keeps its current stock. The weeks are the &ldquo;Week&rdquo; folders in your Drive.</p>
                {status.weeks.map((w) => holdRow(w.key, w.label, w.held))}
                {status.weeksNote && <p className="mt-1 text-xs text-muted">{status.weeksNote}</p>}
                {s.holdWeeks
                  .filter((k) => !status.weeks.some((w) => w.key === k) && !status.fetchedWeeks.includes(k))
                  .map((k) => holdRow(k, `${k} (no longer listed)`, true))}
              </section>

              <section className="border-b border-line py-4">
                <h3 className="text-base">Rules</h3>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <p className="text-sm font-medium">Ask me before new stock goes live</p>
                    <p className="text-xs text-muted">{s.requireApproval ? "On: you press Publish" : "Off: goes live automatically"}</p>
                  </div>
                  <Switch on={s.requireApproval} label="Ask me before new stock goes live" disabled={!!busy} onChange={(v) => patch("approval", { requireApproval: v })} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {([["minImages", "Min. photos"], ["minRatio", "Min. % of last week"], ["keepBatches", "Weeks kept"]] as const).map(([k, label]) => (
                    <label key={k} className="text-xs text-muted">
                      {label}
                      <input inputMode="numeric" value={draft[k]} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value.replace(/[^\d]/g, "") }))} className="mt-1 h-11 w-full rounded-xl border-[1.5px] border-line px-3 text-base text-ink" />
                    </label>
                  ))}
                </div>
                <ul className="mt-2 space-y-1 text-xs text-muted">
                  <li><strong>Min. photos:</strong> if a week folder has fewer photos than this, nothing is fetched (it is probably half uploaded). The site keeps its stock.</li>
                  <li><strong>Min. % of last week:</strong> if the week has fewer than this share of last week&rsquo;s photo count, nothing is fetched either.</li>
                  <li><strong>Weeks kept:</strong> how many weeks of fetched stock stay on the site. The oldest week beyond this is taken off the site and its photos are deleted from Cloudinary.</li>
                </ul>
                <button type="button" disabled={!!busy} onClick={saveRules} className={`${btnOutline} mt-3`}>{busy === "rules" ? "Saving..." : "Save rules"}</button>
              </section>

              <section className="py-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base">Recent runs</h3>
                  {status.logs.length > 0 &&
                    (confirmClear ? (
                      <div className="flex gap-1">
                        <button type="button" disabled={!!busy} onClick={() => { setConfirmClear(false); call("clear", "/api/admin/sync/logs", { method: "DELETE" }); }} className="h-11 rounded-full bg-brand px-4 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-50">{busy === "clear" ? "Clearing..." : "Yes, clear"}</button>
                        <button type="button" onClick={() => setConfirmClear(false)} className="h-11 rounded-full px-3 text-sm font-bold text-muted hover:text-brand">Cancel</button>
                      </div>
                    ) : (
                      <button type="button" disabled={!!busy} onClick={() => setConfirmClear(true)} className="h-11 rounded-full px-3 text-sm font-bold text-muted hover:text-brand disabled:opacity-50">Clear</button>
                    ))}
                </div>
                {status.logs.length === 0 && <p className="mt-1 text-sm text-muted">No runs yet.</p>}
                <ul className="mt-1 divide-y divide-line">
                  {status.logs.map((l, i) => {
                    const line = countLine(l.counts);
                    return (
                      <li key={i} className="py-2">
                        <p className="text-sm font-medium">{OUTCOME[l.outcome] ?? l.outcome}{l.key ? ` · ${l.key}` : ""}</p>
                        <p className="text-xs text-muted">{when(l.at)} · {l.trigger}{l.reason ? ` · ${l.reason}` : ""}</p>
                        {line && <p className="text-[11px] text-muted">{line}</p>}
                      </li>
                    );
                  })}
                </ul>
                {status.batches.length > 0 && (
                  <>
                    <h3 className="mt-4 text-base">Batches</h3>
                    <p className="text-xs text-muted">Weeks on the site: {status.weeksOnSite} of {s.keepBatches}</p>
                    <ul className="mt-1 divide-y divide-line">
                      {status.batches.map((b) => (
                        <li key={b.key} className="flex justify-between gap-2 py-2 text-sm">
                          <span><span className="font-medium">{b.week}</span> <span className="text-xs text-muted">{b.key}</span></span>
                          <span className="text-right text-muted">{STATUS_LABEL[b.status] ?? b.status} · {b.fabrics} fabrics · {b.images} images</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {status.removed.length > 0 && (
                  <>
                    <h3 className="mt-4 text-base">Removed recently</h3>
                    <ul className="mt-1 divide-y divide-line">
                      {status.removed.map((b) => (
                        <li key={b.key} className="py-2 text-sm">
                          <p className="font-medium">{b.key}</p>
                          <p className="text-xs text-muted">Removed {when(b.at)} · {b.fabrics} fabrics · {b.images} images</p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
