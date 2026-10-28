"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Friendly inline error with a retry button. Retrying re-renders the section on the server (nothing failed was cached). */
export function ErrorState({ title = "We could not load this just now", message = "Please check your connection and try again.", compact = false }: { title?: string; message?: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="alert" className={`rounded-[14px] border-[1.5px] border-line text-center ${compact ? "px-4 py-8" : "px-6 py-14"}`}>
      <p className="font-bold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{message}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
        className="mt-5 rounded-full bg-brand px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "Trying again..." : "Try again"}
      </button>
    </div>
  );
}
