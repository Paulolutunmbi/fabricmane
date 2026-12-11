import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { GiftOrders } from "@/components/admin/GiftOrders";
import { currentAdminBase, hasAdminSession } from "@/lib/admin/auth";

export const metadata = { title: { absolute: "Gift orders · Fabric Mane Admin" } };

async function Gate() {
  await connection(); // per request: the session cookie decides what is shown
  const base = await currentAdminBase();
  if (!(await hasAdminSession())) redirect(`${base}/login`);
  return <GiftOrders base={base} />;
}

export default function GiftOrdersPage() {
  return (
    <Suspense fallback={<div className="h-dvh" aria-hidden />}>
      <Gate />
    </Suspense>
  );
}
