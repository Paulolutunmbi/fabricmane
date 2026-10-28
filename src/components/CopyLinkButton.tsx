"use client";

import { useState } from "react";

export function CopyLinkButton({ url }: { url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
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
      className="rounded-full border-[1.5px] border-ink px-6 py-3 text-sm font-bold transition-colors hover:border-brand hover:text-brand"
    >
      <span aria-live="polite">{state === "copied" ? "Link copied" : state === "failed" ? "Could not copy" : "Copy link"}</span>
    </button>
  );
}
