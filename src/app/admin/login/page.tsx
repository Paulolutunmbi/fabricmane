import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LoginForm } from "@/components/admin/LoginForm";
import { adminConfigError, currentAdminBase, hasAdminSession } from "@/lib/admin/auth";

export const metadata = { title: "Sign in" };

async function LoginGate() {
  await connection(); // always per request: environment and cookies must never be baked into prerendered HTML
  const configError = adminConfigError();
  if (configError) {
    return (
      <div role="alert" className="rounded-2xl border border-brand/40 bg-brand/5 p-5 text-sm">
        <p className="font-bold text-brand-dark">Admin sign-in is switched off</p>
        <p className="mt-1">{configError}</p>
      </div>
    );
  }
  if (await hasAdminSession()) redirect((await currentAdminBase()) || "/");
  return <LoginForm base={await currentAdminBase()} />;
}

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logos/logo/logo-full-500w.png" alt="The Fabric Mane" width={160} height={99} className="mb-8 h-auto w-40" />
      <h1 className="text-3xl">Admin</h1>
      <p className="mt-1 mb-6 text-muted">Sign in to manage the site.</p>
      <Suspense fallback={<div className="h-48" aria-hidden />}>
        <LoginGate />
      </Suspense>
    </main>
  );
}
