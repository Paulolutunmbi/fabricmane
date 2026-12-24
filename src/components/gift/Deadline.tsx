"use client";

import { useSyncExternalStore } from "react";
import { GIFT } from "@/lib/gift/settings";

/** Everything here runs to the real closing time in the settings (GIFT.endsAt). There is no other timer. */
const END = Date.parse(GIFT.endsAt);

function everySecond(tick: () => void): () => void {
  const t = setInterval(tick, 1000);
  return () => clearInterval(t);
}

/** Shows its children until orders close, then `closed`, also on a page that was left open. */
export function WhileOpen({ children, closed = null }: { children: React.ReactNode; closed?: React.ReactNode }) {
  const open = useSyncExternalStore(everySecond, () => Date.now() <= END, () => true);
  return open ? children : closed;
}

export function OrdersClosed({ className = "" }: { className?: string }) {
  return <p role="status" className={`font-extrabold ${className}`}>{GIFT.promo.closed}</p>;
}

const UNITS = [
  // name, seconds in one, how many before the next unit takes over
  ["days", 86_400, Infinity],
  ["hours", 3_600, 24],
  ["mins", 60, 60],
  ["secs", 1, 60],
] as const;

/** Days, hours, minutes and seconds to the closing time. Dashes until the page is live, so the layout never jumps. */
export function Countdown({ tone = "light" }: { tone?: "light" | "onRed" }) {
  const left = useSyncExternalStore(everySecond, () => Math.max(0, Math.ceil((END - Date.now()) / 1000)), () => null);
  if (left === 0) return null;
  const box = tone === "onRed" ? "bg-white/15 text-white" : "bg-tile text-ink";
  return (
    <div role="timer" aria-label="Time left to order" className="flex gap-1.5">
      {UNITS.map(([name, seconds, wrap]) => {
        const n = Math.floor((left ?? 0) / seconds) % wrap;
        return (
          <span key={name} className={`flex min-w-[3.25rem] flex-col items-center rounded-xl px-2 py-1.5 ${box}`}>
            <span className="text-xl leading-tight font-extrabold tabular-nums">{left === null ? "--" : String(n).padStart(2, "0")}</span>
            <span className="text-xs leading-tight">{name}</span>
          </span>
        );
      })}
    </div>
  );
}
