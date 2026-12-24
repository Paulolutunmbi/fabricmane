import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { giftIsLive } from "@/lib/gift/live";
import { GIFT } from "@/lib/gift/settings";
import { GIFT_LABEL_A11Y } from "@/lib/gift/label";
import { getStock } from "@/lib/gift/stock";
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

/** The banner's stock line (both gifts together): "Only X left", or "Sold out" instead of the button. */
async function BannerAction() {
  await connection();
  const stock = await getStock();
  // The Signature fabrics are part of the campaign's boxes, so the ₦59K figure already is what is left in all.
  const left = stock?.tiers["59k"];
  return (
    <>
      {left !== 0 && <OrderLink />}
      <span className="text-sm font-bold">
        {GIFT.promo.closes}
        {left !== undefined && <> · {left === 0 ? "Sold out" : `Only ${left} left`}</>}
      </span>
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
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Countdown tone="onRed" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Suspense fallback={<><OrderLink /><span className="text-sm font-bold">{GIFT.promo.closes}</span></>}>
                <BannerAction />
              </Suspense>
            </div>
          </div>
        </div>
      </aside>
    </WhileOpen>
  );
}
