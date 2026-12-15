import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChooseGiftButton } from "@/components/gift/ChooseGiftButton";
import { GiftOrderForm } from "@/components/gift/GiftOrderForm";
import { attempt } from "@/lib/attempt";
import { getFabric } from "@/lib/fabrics";
import { getBoxesLeft } from "@/lib/gift/boxes-left";
import { formatDay, lagosToday } from "@/lib/gift/dates";
import { giftIsLive } from "@/lib/gift/live";
import { corporateEnquiryLink } from "@/lib/gift/messages";
import { giftPhotoUrl } from "@/lib/gift/photos";
import { getGiftPrices } from "@/lib/gift/prices";
import { naira, nairaShort } from "@/lib/gift/pricing";
import { bulkUnitPrice, GIFT, TIER_LIST, type GiftOption, type GiftPrices, type GiftTier } from "@/lib/gift/settings";
import { signFormStart } from "@/lib/gift/spam";
import { GIFT_LABEL_TEXT } from "@/lib/gift/label";
import { GiftLabel } from "@/components/gift/GiftLabel";

const LOWEST_PRICE = Math.min(...TIER_LIST.map((t) => t.boxPrice));

// WORDING: owner to confirm (page description and Open Graph text)
const DESCRIPTION = `Premium fabric, gift-wrapped with a handwritten card and delivered to their door. ${TIER_LIST.map((t) => `${t.name} ${naira(t.boxPrice)}`).join(", ")} per box. Only ${GIFT.maxBoxes} boxes.`;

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

/** The fabric ID as text, linked to its page only when it is a real ID of a fabric that is published right now. */
async function FabricId({ id }: { id: string }) {
  const published = FABRIC_ID.test(id) ? await attempt(() => getFabric(id)) : null;
  if (!published) return <p className="text-sm font-bold text-brand">{id}</p>;
  return (
    <Link href={`/f/${id}`} className="text-sm font-bold text-brand underline-offset-4 hover:underline">
      {id}
    </Link>
  );
}

function GiftCard({ tier, option, priority }: { tier: GiftTier; option: GiftOption; priority: boolean }) {
  const photo = giftPhotoUrl(option.photo);
  return (
    <li className="flex flex-col">
      <div className="relative aspect-[4/5] overflow-hidden rounded-[14px] bg-tile">
        {photo ? (
          <Image
            src={photo}
            alt={`${option.name}: gift fabric`}
            fill
            sizes="(min-width: 1024px) 280px, (min-width: 640px) 45vw, 50vw"
            loading={priority ? "eager" : "lazy"}
            className="object-cover"
          />
        ) : (
          // Calm placeholder until the photo is uploaded: the gift's name on the tile colour, a short red rule.
          <div aria-hidden className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
            <span className="text-xl font-extrabold tracking-tight sm:text-2xl">{option.name}</span>
            <span className="h-[3px] w-10 bg-brand" />
          </div>
        )}
      </div>
      <h4 className="mt-3 text-lg sm:text-xl">{option.name}</h4>
      <FabricId id={option.fabricId} />
      <p className="mt-1 flex-1 text-sm text-muted">{option.description}</p>
      <ChooseGiftButton tier={tier.id} name={option.name} />
    </li>
  );
}

/** One tier: its name, price, bulk price and description, then its own fabric options (2 per row on phones, 4 on desktop). */
function TierColumn({ tier, prices, first }: { tier: GiftTier; prices: GiftPrices; first: boolean }) {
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
        <p className="mt-3">{tier.description}</p>
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
        {tier.options.map((o, i) => (
          <GiftCard key={o.slug} tier={tier} option={o} priority={first && i < 2} />
        ))}
      </ul>
    </section>
  );
}

/** Per request: the boxes-left counter, the signed form-start stamp, today's date in Lagos, then the form. */
async function OrderArea({ prices }: { prices: GiftPrices }) {
  await connection();
  const left = await getBoxesLeft();
  const soldOut = left === 0;
  return (
    <>
      {left !== null && (
        <p className={`mt-2 text-lg font-bold ${soldOut ? "text-brand-dark" : ""}`}>
          {soldOut ? "Sold out" : `${left} of ${GIFT.maxBoxes} boxes left`}
        </p>
      )}
      <GiftOrderForm formStartedAt={signFormStart()} today={lagosToday()} soldOut={soldOut} prices={prices} />
    </>
  );
}

function Ended() {
  return (
    <div className="wrap max-w-2xl py-20 text-center">
      <h1 className="text-4xl sm:text-5xl"><GiftLabel /></h1>
      {/* WORDING: owner to confirm */}
      <p className="mx-auto mt-4 max-w-md text-lg text-muted">This campaign has ended. Thank you to everyone who ordered.</p>
      <Link href="/fabrics/all" className="mt-8 inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
        Browse fabrics
      </Link>
    </div>
  );
}

export default async function GiftPage() {
  if (!(await giftIsLive())) return <Ended />;
  const { cutoffs } = GIFT;
  const prices = await getGiftPrices(); // the owner's delivery fee and bulk discount (admin "Gift prices")
  return (
    <>
      {/* 1. Intro. WORDING: owner to confirm (intro sentences) */}
      <section className="wrap pt-8 sm:pt-14">
        <p className="text-sm font-bold text-brand">
          From {naira(LOWEST_PRICE)} per box · Only {GIFT.maxBoxes} boxes
        </p>
        <h1 className="mt-2 text-[2.6rem] sm:text-6xl"><GiftLabel /></h1>
        <span aria-hidden className="mt-4 block h-[3px] w-24 bg-brand sm:w-36" />
        <p className="mt-6 max-w-xl text-lg text-muted">
          Premium fabric for one outfit, gift-wrapped with a handwritten card carrying your message, delivered to your
          recipient&apos;s door. Choose {TIER_LIST.map((t) => t.name).join(" or ")}.
        </p>
        <a href="#order" className="mt-7 inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
          Order a gift box
        </a>
      </section>

      {/* 2. The two tiers stacked, each a full-width row of fabric cards, each with its own fabric options */}
      <section aria-labelledby="options-heading" className="wrap mt-16">
        <h2 id="options-heading" className="mb-5 text-2xl sm:text-3xl">
          Choose your gift
        </h2>
        <div className="grid gap-14 lg:gap-16">
          {TIER_LIST.map((tier, i) => (
            <TierColumn key={tier.id} tier={tier} prices={prices} first={i === 0} />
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
              Cut-offs: {formatDay(cutoffs.outsideLagos)} for outside Lagos, {formatDay(cutoffs.lagos)} within Lagos.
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

      {/* 5. Boxes left and 6. The order form */}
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
          <OrderArea prices={prices} />
        </Suspense>
      </section>
    </>
  );
}
