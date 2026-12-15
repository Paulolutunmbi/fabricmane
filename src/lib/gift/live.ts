import { cacheLife } from "next/cache";
import { GIFT, giftOpenAt } from "./settings";

/**
 * Whether the campaign is live (GIFT.active and before GIFT.endsAt), for the banner, the menu items and /gift.
 * Cached so pages stay prerendered; the cache is refreshed at most 15 minutes apart, and more often as the end date
 * gets close, so the banner and menu item go away within a few minutes of GIFT.endsAt.
 * The order API checks the end date itself on every request (giftOpenAt), never through this cache.
 *
 * `stale` must stay at 300 seconds or more: with Partial Prefetching, a cache whose `stale` is under 5 minutes is
 * left out of the App Shell, and Next.js then reports the banner, menu link and /gift as blocking the navigation.
 */
export async function giftIsLive(): Promise<boolean> {
  "use cache";
  const now = Date.now();
  const secondsLeft = Math.ceil((Date.parse(GIFT.endsAt) - now) / 1000);
  const revalidate = secondsLeft > 0 ? Math.max(60, Math.min(900, secondsLeft)) : 3600;
  cacheLife({ stale: 300, revalidate, expire: 86_400 });
  return giftOpenAt(now);
}
