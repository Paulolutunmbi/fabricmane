"use client";

import { useState } from "react";

/** Copies a short text (an order reference, an account number) and says so for screen readers too. */
export function CopyButton({ value, label, copiedLabel = "Copied" }: { value: string; label: string; copiedLabel?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="shrink-0 rounded-full border-[1.5px] border-ink px-4 py-2 text-sm font-bold transition-colors hover:border-brand hover:text-brand"
    >
      <span aria-live="polite">{state === "copied" ? copiedLabel : state === "failed" ? "Could not copy" : label}</span>
    </button>
  );
}
