"use client";

import { useState } from "react";

const field = "h-12 w-full rounded-xl border-[1.5px] border-line bg-white px-4 text-base outline-none transition-colors focus:border-ink";

export function LoginForm({ base }: { base: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      if (res.ok) {
        window.location.assign(base || "/");
        return;
      }
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Could not reach the server. Check your connection.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block text-sm font-medium">
        Username
        <input name="username" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" required className={`${field} mt-1`} />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={`${field} mt-1`} />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-brand-dark">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-full bg-brand font-bold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
      >
        {busy ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
