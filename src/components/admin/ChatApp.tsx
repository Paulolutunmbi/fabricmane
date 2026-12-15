"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GiftPrices } from "./GiftPrices";
import { InstallButton } from "./InstallButton";
import { RecentChanges } from "./RecentChanges";
import { StockSync } from "./StockSync";

interface Att {
  ref: string;
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
  contentHash: string;
  name: string;
}
interface Example {
  id: string;
  label: string;
  before: string;
  after: string;
}
interface Proposal {
  id: string;
  summary: string;
  count: number;
  examples: Example[];
  warnings: string[];
}
type Part =
  | { kind: "text"; text: string }
  | { kind: "card"; ok: boolean; title: string; lines?: string[]; before?: string; after?: string; message: string }
  | { kind: "proposal"; proposal: Proposal; state: "open" | "working" | "done" | "cancelled" | "failed"; result?: string };
interface Msg {
  id: number;
  role: "user" | "assistant";
  parts: Part[];
  attachments?: Att[];
}
type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; ok: boolean; message: string; card?: { title: string; lines?: string[]; before?: string; after?: string } }
  | { type: "proposal"; proposal: Proposal }
  | { type: "error"; message: string }
  | { type: "done" };

/** Full page load (a fresh start after sign-out, or when the session has expired). */
const goTo = (path: string) => window.location.assign(new URL(path, window.location.href));

const YES = /^\s*(yes|yep|yeah|y|confirm|confirmed|go ahead|do it|ok|okay|proceed|please do)[.! ]*$/i;
const NO = /^\s*(no|nope|cancel|stop|don'?t|never mind|nevermind)[.! ]*$/i;
const QUICK = [
  { label: "Add new fabric", text: "Add a new fabric: ", focus: true },
  { label: "Change a price", text: "Change the price of ", focus: true },
  { label: "Recent changes", text: "", focus: false },
];

const textOf = (m: Msg) =>
  m.parts
    .map((p) => (p.kind === "text" ? p.text : p.kind === "card" ? `(${p.ok ? "done" : "failed"}: ${p.message})` : `(preview shown: ${p.proposal.summary}; ${p.state === "done" ? "owner confirmed and it was applied" : p.state === "cancelled" ? "owner cancelled" : "waiting for her confirmation"})`))
    .join("\n")
    .trim();

function Dots() {
  return (
    <span className="inline-flex gap-1" role="status" aria-label="Assistant is typing">
      {[0, 150, 300].map((d) => (
        <span key={d} className="h-2 w-2 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />
      ))}
    </span>
  );
}

function ProposalCard({ part, onConfirm, onCancel }: { part: Extract<Part, { kind: "proposal" }>; onConfirm: () => void; onCancel: () => void }) {
  const { proposal: p } = part;
  return (
    <div className="rounded-2xl border-[1.5px] border-brand bg-white p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-brand">Please check before I change anything</p>
      <p className="mt-1 font-bold">
        {p.summary} ({p.count} item{p.count === 1 ? "" : "s"})
      </p>
      <ul className="mt-3 space-y-2 text-sm">
        {p.examples.map((e) => (
          <li key={e.id} className="rounded-xl bg-tile px-3 py-2">
            <p className="font-medium">{e.label}</p>
            <p className="text-muted">
              {e.before} <span aria-hidden>→</span> <span className="font-medium text-ink">{e.after}</span>
            </p>
          </li>
        ))}
        {p.count > p.examples.length && <li className="text-muted">...and {p.count - p.examples.length} more like these.</li>}
      </ul>
      {p.warnings.map((w) => (
        <p key={w} className="mt-2 text-sm text-muted">
          {w}
        </p>
      ))}
      {part.state === "open" || part.state === "working" ? (
        <div className="mt-4 flex gap-3">
          <button type="button" disabled={part.state === "working"} onClick={onConfirm} className="h-12 flex-1 rounded-full bg-brand font-bold text-white transition-colors hover:bg-brand-dark disabled:opacity-60">
            {part.state === "working" ? "Applying..." : "Confirm"}
          </button>
          <button type="button" disabled={part.state === "working"} onClick={onCancel} className="h-12 flex-1 rounded-full border-[1.5px] border-ink font-bold transition-colors hover:border-brand hover:text-brand disabled:opacity-60">
            Cancel
          </button>
        </div>
      ) : (
        <p className={`mt-3 text-sm font-bold ${part.state === "done" ? "text-ink" : "text-muted"}`}>{part.result}</p>
      )}
    </div>
  );
}

export function ChatApp({ base }: { base: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Att[]>([]);
  const [uploading, setUploading] = useState(0);
  const [streaming, setStreaming] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [showGift, setShowGift] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState("");
  const idRef = useRef(1);
  const refRef = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<Msg[]>([]);
  messagesRef.current = messages;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming, uploading]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  }, [input]);

  const patchLastAssistant = useCallback((fn: (parts: Part[]) => Part[]) => {
    setMessages((ms) => {
      const copy = [...ms];
      const last = copy[copy.length - 1];
      if (last?.role === "assistant") copy[copy.length - 1] = { ...last, parts: fn(last.parts) };
      return copy;
    });
  }, []);

  const addAssistantNote = useCallback((text: string) => {
    setMessages((ms) => [...ms, { id: idRef.current++, role: "assistant", parts: [{ kind: "text", text }] }]);
  }, []);

  async function uploadFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setNotice("");
    for (const file of images) {
      setUploading((n) => n + 1);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
        const data = (await res.json()) as Omit<Att, "ref"> & { error?: string };
        if (!res.ok) throw new Error(data.error);
        setPending((p) => [...p, { ...data, ref: `img${refRef.current++}` }]);
      } catch (err) {
        setNotice(err instanceof Error && err.message ? err.message : "The photo could not be uploaded.");
      }
      setUploading((n) => n - 1);
    }
  }

  async function decide(messageId: number, action: "confirm" | "cancel") {
    const m = messagesRef.current.find((x) => x.id === messageId);
    const part = m?.parts.find((p): p is Extract<Part, { kind: "proposal" }> => p.kind === "proposal" && p.state === "open");
    if (!part) return;
    const setState = (state: Extract<Part, { kind: "proposal" }>["state"], result?: string) =>
      setMessages((ms) => ms.map((x) => (x.id === messageId ? { ...x, parts: x.parts.map((p) => (p === part || (p.kind === "proposal" && p.proposal.id === part.proposal.id) ? { ...part, state, result } : p)) } : x)));
    setState("working");
    try {
      const res = await fetch(`/api/admin/proposals/${part.proposal.id}/${action}`, { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (res.ok) setState(action === "confirm" ? "done" : "cancelled", data.message);
      else setState("failed", data.message ?? "That did not work.");
    } catch {
      setState("failed", "Could not reach the server. Nothing was changed. Please try again.");
    }
  }

  async function send(raw: string) {
    const text = raw.trim();
    if ((!text && !pending.length) || streaming || uploading) return;

    // typing "yes"/"cancel" right after a preview works like pressing the button (the model is not involved)
    const last = messagesRef.current[messagesRef.current.length - 1];
    const open = last?.role === "assistant" ? last.parts.some((p) => p.kind === "proposal" && p.state === "open") : false;
    if (open && last && !pending.length && (YES.test(text) || NO.test(text))) {
      setMessages((ms) => [...ms, { id: idRef.current++, role: "user", parts: [{ kind: "text", text }] }]);
      setInput("");
      await decide(last.id, YES.test(text) ? "confirm" : "cancel");
      return;
    }

    const userMsg: Msg = { id: idRef.current++, role: "user", parts: [{ kind: "text", text }], attachments: pending };
    const assistantMsg: Msg = { id: idRef.current++, role: "assistant", parts: [] };
    const history = [...messagesRef.current, userMsg].map((m) => ({ role: m.role, content: textOf(m), attachments: m.attachments?.length ? m.attachments : undefined }));
    setMessages((ms) => [...ms, userMsg, assistantMsg]);
    setInput("");
    setPending([]);
    setStreaming(true);
    setNotice("");

    try {
      const res = await fetch("/api/admin/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history }) });
      if (res.status === 401) {
        goTo(`${base}/login`);
        return;
      }
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        patchLastAssistant(() => [{ kind: "text", text: data?.error ?? "Sorry, that did not work. Please try again." }]);
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.type === "text") {
            patchLastAssistant((parts) => {
              const lastPart = parts[parts.length - 1];
              if (lastPart?.kind === "text") return [...parts.slice(0, -1), { kind: "text", text: lastPart.text + ev.delta }];
              return [...parts, { kind: "text", text: ev.delta }];
            });
          } else if (ev.type === "tool") {
            patchLastAssistant((parts) => [...parts, { kind: "card", ok: ev.ok, message: ev.message, title: ev.card?.title ?? (ev.ok ? "Done" : "Could not do that"), lines: ev.card?.lines ?? (ev.card || ev.ok ? undefined : [ev.message]), before: ev.card?.before, after: ev.card?.after }]);
          } else if (ev.type === "proposal") {
            patchLastAssistant((parts) => [...parts.filter((p) => !(p.kind === "card" && p.ok && p.message.startsWith("PREVIEW"))), { kind: "proposal", proposal: ev.proposal, state: "open" }]);
          } else if (ev.type === "error") {
            patchLastAssistant((parts) => [...parts, { kind: "text", text: ev.message }]);
          }
        }
      }
    } catch {
      patchLastAssistant((parts) => [...parts, { kind: "text", text: "The connection dropped. Please check Recent changes to see what went through, then try again." }]);
    } finally {
      setStreaming(false);
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
    goTo(`${base}/login`);
  }

  const lastMsg = messages[messages.length - 1];
  const waiting = streaming && lastMsg?.role === "assistant" && lastMsg.parts.length === 0;

  return (
    <div
      className="flex h-dvh flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void uploadFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="flex items-center justify-between gap-2 border-b border-line bg-white px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/admin-icons/icon-192.png" alt="" width={36} height={36} className="h-9 w-9 rounded-lg" />
          <h1 className="text-base leading-tight sm:text-lg">Fabric Mane<br className="sm:hidden" /> Admin</h1>
        </div>
        <div className="flex items-center gap-1">
          <InstallButton />
          <button type="button" onClick={() => setShowSync(true)} className="h-11 whitespace-nowrap rounded-full px-2 text-sm font-bold transition-colors hover:text-brand sm:px-3">
            Stock
          </button>
          <button type="button" onClick={() => setShowGift(true)} className="h-11 whitespace-nowrap rounded-full px-2 text-sm font-bold transition-colors hover:text-brand sm:px-3">
            Gift
          </button>
          <a href={`${base}/gifts`} className="inline-flex h-11 items-center whitespace-nowrap rounded-full px-2 text-sm font-bold transition-colors hover:text-brand sm:px-3">
            Orders
          </a>
          <button type="button" onClick={() => setShowChanges(true)} className="h-11 whitespace-nowrap rounded-full px-2 text-sm font-bold transition-colors hover:text-brand sm:px-3">
            Changes
          </button>
          <button type="button" onClick={logout} className="h-11 whitespace-nowrap rounded-full px-2 text-sm font-bold text-muted sm:px-3 transition-colors hover:text-brand">
            Log out
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          {messages.length === 0 && (
            <div className="py-10 text-center">
              <h2 className="text-2xl">Hello! What shall we change?</h2>
              <p className="mx-auto mt-2 max-w-sm text-muted">
                Tell me in plain words, for example &ldquo;Rename FB-000123 to Floral beaded lace&rdquo; or &ldquo;Increase all Lace prices by ₦5,000&rdquo;. You can also attach a photo to add a new fabric.
              </p>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`flex flex-col gap-2 ${m.role === "user" ? "items-end" : "items-start"}`}>
              {m.attachments && m.attachments.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2">
                  {m.attachments.map((a) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={a.ref} src={a.url} alt={`Uploaded photo ${a.ref}`} className="h-24 w-24 rounded-xl border border-line object-cover" />
                  ))}
                </div>
              )}
              {m.parts.map((p, i) =>
                p.kind === "text" ? (
                  p.text.trim() && (
                    <p key={i} className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 ${m.role === "user" ? "rounded-br-md bg-ink text-white" : "rounded-bl-md bg-tile"}`}>
                      {p.text.trim()}
                    </p>
                  )
                ) : p.kind === "card" ? (
                  p.message.startsWith("PREVIEW") ? null : (
                    <div key={i} className={`w-full max-w-[88%] rounded-2xl border border-line border-l-4 bg-white px-4 py-3 text-sm ${p.ok ? "border-l-ink" : "border-l-brand"}`}>
                      <p className="font-bold">{p.title}</p>
                      {p.before && p.after && (
                        <p className="mt-1 text-muted">
                          {p.before} <span aria-hidden>→</span> <span className="font-medium text-ink">{p.after}</span>
                        </p>
                      )}
                      {p.lines?.map((l) => (
                        <p key={l} className="mt-0.5 text-muted">
                          {l}
                        </p>
                      ))}
                    </div>
                  )
                ) : (
                  <div key={i} className="w-full max-w-[94%]">
                    <ProposalCard part={p} onConfirm={() => decide(m.id, "confirm")} onCancel={() => decide(m.id, "cancel")} />
                  </div>
                ),
              )}
            </div>
          ))}
          {waiting && (
            <div className="self-start rounded-2xl rounded-bl-md bg-tile px-4 py-3">
              <Dots />
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-line bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        <div className="mx-auto max-w-2xl">
          <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto">
            {QUICK.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  if (!q.focus) return setShowChanges(true);
                  setInput(q.text);
                  taRef.current?.focus();
                }}
                className="h-11 shrink-0 rounded-full border-[1.5px] border-line px-4 text-sm font-medium transition-colors hover:border-brand hover:text-brand"
              >
                {q.label}
              </button>
            ))}
          </div>
          {(pending.length > 0 || uploading > 0) && (
            <div className="mb-2 flex flex-wrap gap-2">
              {pending.map((a) => (
                <div key={a.ref} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.url} alt={`Attached ${a.ref}`} className="h-16 w-16 rounded-xl border border-line object-cover" />
                  <button type="button" aria-label={`Remove photo ${a.ref}`} onClick={() => setPending((p) => p.filter((x) => x.ref !== a.ref))} className="absolute -right-2 -top-2 h-7 w-7 rounded-full bg-ink text-sm font-bold text-white">
                    ×
                  </button>
                </div>
              ))}
              {uploading > 0 && <div className="grid h-16 w-16 animate-pulse place-items-center rounded-xl bg-tile text-xs text-muted">Uploading</div>}
            </div>
          )}
          {notice && (
            <p role="alert" className="mb-2 text-sm font-medium text-brand-dark">
              {notice}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="flex items-end gap-2"
          >
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void uploadFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
            <button type="button" aria-label="Attach a photo" onClick={() => fileRef.current?.click()} className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-[1.5px] border-line transition-colors hover:border-brand hover:text-brand">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <circle cx="9" cy="10" r="1.8" />
                <path d="M21 16l-5-5-8 9" />
              </svg>
            </button>
            <textarea
              ref={taRef}
              value={input}
              rows={1}
              placeholder="Type what you want changed..."
              aria-label="Message"
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files);
                if (files.some((f) => f.type.startsWith("image/"))) {
                  e.preventDefault();
                  void uploadFiles(files);
                }
              }}
              onKeyDown={(e) => {
                const touch = window.matchMedia("(pointer: coarse)").matches;
                if (e.key === "Enter" && !e.shiftKey && !touch) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              className="max-h-40 min-h-12 flex-1 resize-none rounded-3xl border-[1.5px] border-line bg-white px-4 py-3 text-base outline-none transition-colors focus:border-ink"
            />
            <button type="submit" disabled={streaming || uploading > 0 || (!input.trim() && !pending.length)} aria-label="Send" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand text-white transition-colors hover:bg-brand-dark disabled:opacity-40">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </form>
        </div>
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-white/90">
          <p className="rounded-2xl border-2 border-dashed border-brand px-8 py-6 text-xl font-bold">Drop your photo here</p>
        </div>
      )}
      {showGift && <GiftPrices onClose={() => setShowGift(false)} onNote={addAssistantNote} />}
      {showSync && <StockSync onClose={() => setShowSync(false)} onNote={addAssistantNote} />}
      {showChanges && <RecentChanges onClose={() => setShowChanges(false)} onUndone={(m) => { addAssistantNote(m); setShowChanges(false); }} />}
    </div>
  );
}
