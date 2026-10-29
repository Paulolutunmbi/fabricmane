"use client";

import { useCallback, useEffect, useState } from "react";

interface Change {
  id: string;
  summary: string;
  count: number;
  undone: boolean;
  at: string;
  canUndo: boolean;
}

/** Slide-over list of the latest changes with an Undo button on the newest one. */
export function RecentChanges({ onClose, onUndone }: { onClose: () => void; onUndone: (message: string) => void }) {
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/changes", { cache: "no-store" });
      const data = (await res.json()) as { changes?: Change[]; error?: string };
      if (!res.ok) throw new Error(data.error);
      setChanges(data.changes ?? []);
      setError("");
    } catch {
      setError("Could not load recent changes.");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/changes", { cache: "no-store" })
      .then((res) => res.json().then((data: { changes?: Change[]; error?: string }) => ({ res, data })))
      .then(({ res, data }) => {
        if (!alive) return;
        if (!res.ok) throw new Error(data.error);
        setChanges(data.changes ?? []);
      })
      .catch(() => alive && setError("Could not load recent changes."));
    return () => {
      alive = false;
    };
  }, []);

  async function undo(id: string) {
    setBusy(id);
    try {
      const res = await fetch("/api/admin/changes/undo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const data = (await res.json()) as { message?: string };
      onUndone(data.message ?? (res.ok ? "Undone." : "Could not undo."));
      await load();
    } catch {
      setError("Could not undo. Please try again.");
    }
    setBusy("");
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        role="dialog"
        aria-label="Recent changes"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-xl">Recent changes</h2>
          <button type="button" onClick={onClose} className="h-11 rounded-full px-4 text-sm font-bold hover:text-brand">
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-2">
          {error && <p className="py-4 text-sm font-medium text-brand-dark">{error}</p>}
          {!changes && !error && <p className="py-4 text-sm text-muted">Loading...</p>}
          {changes?.length === 0 && <p className="py-4 text-sm text-muted">No changes yet.</p>}
          <ul className="divide-y divide-line">
            {changes?.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 py-3">
                <div className={c.undone ? "opacity-50" : ""}>
                  <p className="text-sm font-medium">{c.summary}</p>
                  <p className="text-xs text-muted">
                    {new Date(c.at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                    {c.count > 1 ? ` · ${c.count} items` : ""}
                    {c.undone ? " · undone" : ""}
                  </p>
                </div>
                {c.canUndo && (
                  <button
                    type="button"
                    disabled={busy === c.id}
                    onClick={() => undo(c.id)}
                    className="h-11 shrink-0 rounded-full border-[1.5px] border-ink px-4 text-sm font-bold transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
                  >
                    {busy === c.id ? "Undoing..." : "Undo"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
