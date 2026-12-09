import Link from "next/link";
import { giftIsLive } from "@/lib/gift/live";
import { GIFT } from "@/lib/gift/settings";

/**
 * "The ₦59K Gift" in the main menu (desktop and phone). Shown only while the campaign is live. On narrow phones the
 * visible text drops "The" so the menu stays on one line; the link's accessible name is always the full name.
 */
export async function GiftNavLink() {
  if (!(await giftIsLive())) return null;
  return (
    <Link
      href="/gift"
      aria-label={GIFT.name}
      className="rounded-full px-2 py-2 font-bold whitespace-nowrap text-brand transition-colors hover:text-brand-dark sm:px-3"
    >
      <span className="hidden min-[400px]:inline">The </span>₦59K Gift
    </Link>
  );
}

/** Small footer link, same live window. */
export async function GiftFooterLink() {
  if (!(await giftIsLive())) return null;
  return (
    <Link href="/gift" className="transition-colors hover:text-brand">
      {GIFT.name}
    </Link>
  );
}

/** Home page banner above the hero. Server component; same live window. */
export async function GiftBanner() {
  if (!(await giftIsLive())) return null;
  return (
    <aside aria-label={GIFT.name} className="bg-brand-dark text-white">
      <div className="wrap flex flex-col items-start gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:py-3">
        <p className="font-bold leading-snug">
          {GIFT.name}: premium fabric, gift-wrapped and delivered. Only {GIFT.maxBoxes} boxes.
        </p>
        <Link
          href="/gift"
          className="shrink-0 rounded-full bg-white px-5 py-2 text-sm font-bold text-brand-dark transition-colors hover:bg-white/90"
        >
          Shop the gift
        </Link>
      </div>
    </aside>
  );
}
