import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChatApp } from "@/components/admin/ChatApp";
import { currentAdminBase, hasAdminSession } from "@/lib/admin/auth";

export const metadata = { title: { absolute: "Fabric Mane Admin" } };

async function Gate() {
  await connection(); // always per request: environment and cookies must never be baked into prerendered HTML
  const base = await currentAdminBase();
  // every admin page checks the session on the server; without one, go to the sign-in page
  if (!(await hasAdminSession())) redirect(`${base}/login`);
  return <ChatApp base={base} />;
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="h-dvh" aria-hidden />}>
      <Gate />
    </Suspense>
  );
}
