import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChooseGiftButton } from "@/components/gift/ChooseGiftButton";
import { GiftOrderForm } from "@/components/gift/GiftOrderForm";
import { attempt } from "@/lib/attempt";
import { getFabric } from "@/lib/fabrics";
import { Countdown, OrdersClosed, WhileOpen } from "@/components/gift/Deadline";
import { SignatureCards } from "@/components/gift/SignatureCards";
import { StockNote } from "@/components/gift/StockNote";
import { GIFT_CHOICES, NO_COLOUR_GIFTS } from "@/lib/gift/signature-options";
import { giftViews } from "@/lib/gift/signature-view";
import { getStock } from "@/lib/gift/stock";
import { emptyTierText } from "@/lib/gift/stock-rules";
import { lagosToday } from "@/lib/gift/dates";
import { giftIsLive } from "@/lib/gift/live";
import { corporateEnquiryLink } from "@/lib/gift/messages";
import { giftPhotoUrl } from "@/lib/gift/photos";
import { getGiftPrices } from "@/lib/gift/prices";
import { naira, nairaShort } from "@/lib/gift/pricing";
import { bulkUnitPrice, GIFT, TIER_LIST, type GiftOption, type GiftPrices, type GiftTier } from "@/lib/gift/settings";
import { signFormStart } from "@/lib/gift/spam";
import { GIFT_LABEL_TEXT } from "@/lib/gift/label";
import { GiftLabel } from "@/components/gift/GiftLabel";
import { GIFT_NAME } from "@/components/gift/giftName";

const LOWEST_PRICE = Math.min(...TIER_LIST.map((t) => t.boxPrice));

// WORDING: owner to confirm (page description and Open Graph text)
const DESCRIPTION = `Premium fabric, gift-wrapped with a handwritten card and delivered to their door. ${TIER_LIST.map((t) => `${t.name} ${naira(t.boxPrice)}`).join(", ")} per box. ${GIFT.promo.delivery}.`;

export const metadata: Metadata = {
  title: GIFT_LABEL_TEXT, // display label only; GIFT.name and the tier names are unchanged
  description: DESCRIPTION,
  alternates: { canonical: "/gift" },
  openGraph: {
    title: GIFT_LABEL_TEXT,
    description: DESCRIPTION,
    url: "/gift",
    siteName: "The Fabric Mane",
    images: [{ url: "/logos/social/og-image-1200x630.png", width: 1200, height: 630, alt: "The Fabric Mane" }],
  },
  twitter: { card: "summary_large_image", title: GIFT_LABEL_TEXT, description: DESCRIPTION },
};

const FABRIC_ID = /^FB-\d{6}$/;

/** The fabric ID linked to its page, only when it is a real ID of a fabric that is published right now. The placeholders (FB-01 to FB-04) are never shown. */
async function FabricId({ id }: { id: string }) {
  const published = FABRIC_ID.test(id) ? await attempt(() => getFabric(id)) : null;
  if (!published) return null;
  return (
    <Link href={`/f/${id}`} className="text-sm font-bold text-brand underline-offset-4 hover:underline">
      {id}
    </Link>
  );
}

/** The card of a gift without colours (The Celebrant): chosen directly, no pop-up. */
function GiftCard({ option, tier }: { option: GiftOption; tier: GiftTier["id"] }) {
  const photo = giftPhotoUrl(option.photo);
  return (
    <>
      <div className="aspect-[4/5] rounded-xl border-2 border-brand p-2 sm:p-3">
        {photo ? (
          <Image
            src={photo}
            alt={`${option.name}: gift fabric`}
            width={800}
            height={1000}
            sizes="(min-width: 1024px) 280px, (min-width: 640px) 45vw, 50vw"
            className="h-full w-full object-contain"
          />
        ) : (
          // Calm placeholder until the photo is uploaded: the gift's name on the tile colour, a short red rule.
          <div aria-hidden className="flex h-full flex-col items-center justify-center gap-3 bg-tile p-2 text-center">
            <span className="text-xl font-extrabold tracking-tight sm:text-2xl">{option.name}</span>
            <span className="h-[3px] w-10 bg-brand" />
          </div>
        )}
      </div>
      <h4 className={GIFT_NAME}>{option.name}</h4>
      <FabricId id={option.fabricId} />
      <p className="mt-1 flex-1 text-sm text-muted">{option.description}</p>
      <WhileOpen><ChooseGiftButton id={option.slug} tier={tier} name={option.name} /></WhileOpen>
    </>
  );
}

/** One tier: its name, price, bulk price and description, then its own fabric options (2 per row on phones, 4 on desktop). */
function TierColumn({ tier, prices }: { tier: GiftTier; prices: GiftPrices }) {
  const bulk = bulkUnitPrice({ boxPrice: tier.boxPrice, bulkDiscountPercent: prices.bulkDiscountPercent });
  const headingId = `tier-${tier.id}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <div className="rounded-[14px] border-[1.5px] border-line p-5 sm:p-6">
        <h3 id={headingId} className="text-2xl sm:text-3xl">
          {tier.name}
        </h3>
        <p className="mt-1 text-lg font-extrabold text-brand">{naira(tier.boxPrice)} per box</p>
        <p className="text-sm text-muted">
          {naira(bulk)} per box for {prices.bulkMinBoxes} or more
        </p>
        <Suspense fallback={null}><TierStock tier={tier.id} /></Suspense>
        <p className="mt-3">{tier.description}</p>
      </div>
      <Suspense fallback={<SignatureCards {...cardsOf(tier)} types={null} />}>
        <LiveCards tier={tier} />
      </Suspense>
    </section>
  );
}

/** Per request: the signed form-start stamp, today's date in Lagos and the live stock, then the form. */
async function OrderArea({ prices }: { prices: GiftPrices }) {
  await connection();
  const photos = Object.fromEntries(GIFT_CHOICES.flatMap((c) => { const url = giftPhotoUrl(c.photo); return url ? [[c.id, url]] : []; }));
  return <GiftOrderForm formStartedAt={signFormStart()} today={lagosToday()} stock={await getStock()} prices={prices} photos={photos} />;
}

/** What the cards of a tier show. The ₦59K Gift also has each gift's ID and description, and The Celebrant's own card. */
function cardsOf(tier: GiftTier) {
  const signatures = giftViews(tier.id);
  if (tier.id === "signature") return { signatures };
  const direct = new Set(NO_COLOUR_GIFTS.map((g) => g.id));
  return {
    signatures,
    order: tier.options.map((o) => o.slug),
    others: Object.fromEntries(tier.options.filter((o) => direct.has(o.slug)).map((o) => [o.slug, <GiftCard key={o.slug} option={o} tier={tier.id} />])),
    details: Object.fromEntries(
      tier.options.filter((o) => !direct.has(o.slug)).map((o) => [
        o.slug,
        <div key={o.slug}>
          <div className="relative z-10 w-fit"><FabricId id={o.fabricId} /></div>
          <p className="mt-1 text-sm text-muted">{o.description}</p>
        </div>,
      ]),
    ),
  };
}

/** The cards of one tier with live stock. */
async function LiveCards({ tier }: { tier: GiftTier }) {
  await connection();
  return <SignatureCards {...cardsOf(tier)} types={(await getStock())?.types ?? null} />;
}

/** "Only X left" of one tier, from the live stock. */
async function TierStock({ tier }: { tier: GiftTier["id"] }) {
  await connection();
  return <StockNote left={(await getStock())?.tiers[tier]} empty={emptyTierText(tier)} className="mt-1 block" />;
}

function Ended() {
  return (
    <div className="wrap max-w-2xl py-20 text-center">
      <h1 className="text-4xl sm:text-5xl"><GiftLabel /></h1>
      <OrdersClosed className="mt-5 text-2xl" />
      <Link href="/fabrics/all" className="mt-8 inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
        Browse fabrics
      </Link>
    </div>
  );
}

export default async function GiftPage() {
  if (!(await giftIsLive())) return <Ended />;
  const { promo } = GIFT;
  const prices = await getGiftPrices(); // the owner's delivery fee and bulk discount (admin "Gift prices")
  return (
    <>
      {/* 1. Intro. WORDING: owner to confirm (intro sentences) */}
      <section className="wrap pt-8 sm:pt-14">
        <p className="text-sm font-bold text-brand">
          From {naira(LOWEST_PRICE)} per box
        </p>
        <h1 className="mt-2 text-[2.6rem] sm:text-6xl"><GiftLabel /></h1>
        <span aria-hidden className="mt-4 block h-[3px] w-24 bg-brand sm:w-36" />
        <p className="mt-6 max-w-xl text-lg text-muted">
          Premium fabric for one outfit, gift-wrapped with a handwritten card carrying your message, delivered to your
          recipient&apos;s door. Choose {TIER_LIST.map((t) => t.name).join(" or ")}.
        </p>
        <WhileOpen closed={<OrdersClosed className="mt-7 text-2xl" />}>
          <p className="mt-7 text-2xl font-extrabold tracking-tight">{promo.headline}</p>
          <p className="mt-1 text-muted">{promo.subtext}</p>
          <div className="mt-4"><Countdown /></div>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <a href="#order" className="inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
              {promo.button}
            </a>
            <span className="font-bold">{promo.delivery}</span>
          </div>
        </WhileOpen>
      </section>

      {/* 2. The two tiers stacked, each a full-width row of fabric cards, each with its own fabric options */}
      <section aria-labelledby="options-heading" className="wrap mt-16">
        <h2 id="options-heading" className="mb-5 text-2xl sm:text-3xl">
          Choose your gift
        </h2>
        <div className="grid gap-14 lg:gap-16">
          {TIER_LIST.map((tier) => (
            <TierColumn key={tier.id} tier={tier} prices={prices} />
          ))}
        </div>
      </section>

      {/* 3. Delivery and 4. Corporate */}
      <section aria-labelledby="delivery-heading" className="wrap mt-16 grid gap-4 lg:grid-cols-2">
        <div className="rounded-[14px] border-[1.5px] border-line p-5 sm:p-6">
          <h2 id="delivery-heading" className="text-2xl">
            Delivery
          </h2>
          <ul className="mt-3 space-y-2">
            <li>
              Free delivery within Lagos. Outside Lagos: {nairaShort(prices.outsideLagosFee)} flat fee, anywhere in Nigeria.
            </li>
            <li>
              {promo.delivery}. {promo.closes}.
            </li>
            {/* WORDING: owner to confirm */}
            <li>Delivering outside Nigeria? The delivery cost is confirmed per destination on WhatsApp.</li>
          </ul>
        </div>
        <a
          href={corporateEnquiryLink(prices.bulkMinBoxes)}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex items-center rounded-[14px] border-[1.5px] border-brand p-5 transition-colors hover:bg-brand hover:text-white sm:p-6"
        >
          <span className="text-xl font-extrabold tracking-tight sm:text-2xl">
            Ordering {prices.bulkMinBoxes} or more? Get {prices.bulkDiscountPercent}% off —{" "}
            <span className="text-brand underline underline-offset-4 group-hover:text-white">chat with us</span>
          </span>
        </a>
      </section>

      {/* 5. The order form */}
      <section id="order" aria-labelledby="order-heading" className="wrap mt-16 max-w-2xl scroll-mt-28">
        <h2 id="order-heading" className="text-3xl sm:text-4xl">
          Order your gift
        </h2>
        <Suspense
          fallback={
            <div role="status" aria-label="Loading the order form" className="mt-6 space-y-4">
              <div className="h-12 animate-pulse rounded-xl bg-tile" />
              <div className="h-12 animate-pulse rounded-xl bg-tile" />
              <div className="h-12 animate-pulse rounded-xl bg-tile" />
            </div>
          }
        >
          <WhileOpen closed={<OrdersClosed className="mt-4 text-xl" />}>
            <OrderArea prices={prices} />
          </WhileOpen>
        </Suspense>
      </section>
    </>
  );
}
