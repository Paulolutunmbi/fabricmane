import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ErrorState } from "@/components/ErrorState";
import { CopyButton } from "@/components/gift/CopyButton";
import { OrderSummary } from "@/components/gift/OrderSummary";
import { attempt } from "@/lib/attempt";
import { confirmationWhatsApp } from "@/lib/gift/messages";
import { getConfirmation } from "@/lib/gift/orders";
import { getGiftPrices } from "@/lib/gift/prices";
import { naira } from "@/lib/gift/pricing";
import { AREA_LABELS, GIFT } from "@/lib/gift/settings";

/**
 * Gift order confirmation: /gift/thanks/<token>. The token is 24 random bytes, never the (guessable) order reference.
 * Rendered per request on the server; not indexed, no referrer sent on, no caching (Cache-Control is also set to
 * no-store in src/proxy.ts). Shows only the reference, the gift, the amounts, the bank details and the WhatsApp
 * button: never the recipient's name, phone or address, or the card message. An unknown token is the normal 404.
 */
export const metadata: Metadata = {
  title: "Your gift order",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ token: string }> };

async function Confirmation({ params }: Props) {
  const { token } = await params;
  await connection(); // always per request: order details are never prerendered or cached
  const order = await attempt(() => getConfirmation(token));
  if (order === undefined) return <ErrorState title="We could not load your order just now" />;
  if (!order) notFound();

  const { bulkMinBoxes } = await getGiftPrices();
  const whatsapp = confirmationWhatsApp(order);
  const { bank } = GIFT;
  const tier = GIFT.tiers[order.giftTier];
  return (
    <>
      <p className="text-sm font-bold text-brand">{tier.name}</p>
      {/* WORDING: owner to confirm (heading and "Pay by bank transfer") */}
      <h1 className="mt-1 text-3xl sm:text-4xl">Thank you. Your pre-order is in.</h1>
      <p className="mt-3 font-bold">{GIFT.promo.delivery}</p>

      <section aria-labelledby="ref-heading" className="mt-8">
        <h2 id="ref-heading" className="text-base font-bold text-muted">
          Your order reference
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">{order.ref}</p>
          <CopyButton value={order.ref} label="Copy" copiedLabel="Reference copied" />
        </div>
      </section>

      <section aria-labelledby="summary-heading" className="mt-8">
        <h2 id="summary-heading" className="mb-3 text-xl">
          {tier.name}: {order.giftOption}
        </h2>
        <OrderSummary quantity={order.quantity} pricing={{ ...order, bulkApplied: order.corporate }} variant="confirmation" bulkMinBoxes={bulkMinBoxes} boxPrice={tier.boxPrice} />
        {order.deliveries.length > 1 && (
          <ul className="mt-4 space-y-1 text-sm">
            {order.deliveries.map((d) => (
              <li key={d.number} className="flex justify-between gap-3">
                <span>
                  Address {d.number}: {d.boxes} {d.boxes === 1 ? "box" : "boxes"}, {AREA_LABELS[d.area]}
                </span>
                <span className="font-bold">{d.fee === null ? "To be confirmed" : d.fee === 0 ? "Free" : naira(d.fee)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="bank-heading" className="mt-8 rounded-[14px] bg-tile px-4 py-5 sm:px-6">
        <h2 id="bank-heading" className="text-xl">
          Pay by bank transfer
        </h2>
        <dl className="mt-4 space-y-2">
          <div className="flex gap-3">
            <dt className="w-32 shrink-0 text-muted">Bank</dt>
            <dd className="font-medium">{bank.bankName}</dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-32 shrink-0 text-muted">Account name</dt>
            <dd className="font-medium">{bank.accountName}</dd>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <dt className="w-32 shrink-0 text-muted">Account number</dt>
            <dd className="text-xl font-extrabold tracking-wide">{bank.accountNumber}</dd>
            <dd>
              <CopyButton value={bank.accountNumber} label="Copy account number" copiedLabel="Account number copied" />
            </dd>
          </div>
        </dl>
        <p className="mt-4 font-bold">Use your order reference as the transfer description.</p>
        <p className="mt-1 text-muted">Your order is held for {GIFT.holdHours} hours pending payment.</p>
      </section>

      <a
        href={whatsapp.href}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-8 flex w-full items-center justify-center rounded-full bg-brand px-7 py-3.5 text-center font-bold text-white transition-colors hover:bg-brand-dark sm:w-auto sm:inline-flex"
      >
        {whatsapp.label}
      </a>
    </>
  );
}

export default function GiftThanksPage({ params }: Props) {
  return (
    <div className="wrap max-w-2xl pt-8 sm:pt-14">
      <Suspense
        fallback={
          <div role="status" aria-label="Loading your order" className="space-y-4">
            <div className="h-10 w-2/3 animate-pulse rounded bg-tile" />
            <div className="h-40 animate-pulse rounded-[14px] bg-tile" />
          </div>
        }
      >
        <Confirmation params={params} />
      </Suspense>
    </div>
  );
}
