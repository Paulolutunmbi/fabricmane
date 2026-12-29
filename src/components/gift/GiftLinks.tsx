import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { giftIsLive } from "@/lib/gift/live";
import { GIFT, TIER_LIST } from "@/lib/gift/settings";
import { GIFT_LABEL_A11Y, GIFT_LABEL_PRICES } from "@/lib/gift/label";
import { getStock } from "@/lib/gift/stock";
import { allSoldOut, emptyTierText } from "@/lib/gift/stock-rules";
import { Countdown, WhileOpen } from "./Deadline";
import { GiftLabel } from "./GiftLabel";

/**
 * "The ₦59K | ₦99K Gift" in the main menu (desktop and phone). Shown only while the campaign is live. On narrow phones the
 * visible text drops "The" so the menu stays on one line; the link's accessible name is always "The ₦59K and ₦99K Gift".
 * Display only: GIFT.name and the tier names (Sheet, orders, emails) are unchanged.
 */
export async function GiftNavLink() {
  if (!(await giftIsLive())) return null;
  return (
    <Link
      href="/gift"
      aria-label={GIFT_LABEL_A11Y}
      className="rounded-full px-2 py-2 font-bold whitespace-nowrap text-brand transition-colors hover:text-brand-dark sm:px-3"
    >
      <GiftLabel shortOnPhones />
    </Link>
  );
}

/** Small footer link, same live window. */
export async function GiftFooterLink() {
  if (!(await giftIsLive())) return null;
  return (
    <Link href="/gift" aria-label={GIFT_LABEL_A11Y} className="transition-colors hover:text-brand">
      <GiftLabel />
    </Link>
  );
}

/** The banner's button and live stock, each gift on its own: "₦59K: Only 12 left". No button once both are sold out. */
async function BannerAction() {
  await connection();
  const stock = await getStock();
  const soldOut = stock !== null && allSoldOut(stock);
  return (
    <>
      {!soldOut && <OrderLink />}
      {stock && (
        <span className="text-sm font-bold">
          {TIER_LIST.map((t, i) => (
            <span key={t.id} className="block">
              {GIFT_LABEL_PRICES[i]}: {stock.tiers[t.id] === 0 ? emptyTierText(t.id) : `Only ${stock.tiers[t.id]} left`}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

function OrderLink() {
  return (
    <Link href="/gift" className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-brand-dark transition-colors hover:bg-white/90">
      {GIFT.promo.button}
    </Link>
  );
}

/** Home page banner above the hero. Same live window; it also disappears on an open page at the closing time. */
export async function GiftBanner() {
  if (!(await giftIsLive())) return null;
  return (
    <WhileOpen>
      <aside aria-label={GIFT_LABEL_A11Y} className="bg-brand-dark text-white">
        <div className="wrap flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xl leading-tight font-extrabold tracking-tight">{GIFT.promo.headline}</p>
            <p className="mt-1 text-sm">{GIFT.promo.subtext}</p>
            <p className="mt-1 text-sm font-bold">{GIFT.promo.delivery}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Countdown tone="onRed" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Suspense fallback={<OrderLink />}>
                <BannerAction />
              </Suspense>
            </div>
          </div>
        </div>
      </aside>
    </WhileOpen>
  );
}
