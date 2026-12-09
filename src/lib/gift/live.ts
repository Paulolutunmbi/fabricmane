import { cacheLife } from "next/cache";
import { GIFT, giftOpenAt } from "./settings";

/**
 * Whether the campaign is live (GIFT.active and before GIFT.endsAt), for the banner, the menu items and /gift.
 * Cached so pages stay prerendered; the cache is refreshed at most 15 minutes apart, and more often as the end date
 * gets close, so the banner and menu item go away within about a minute of GIFT.endsAt.
 * The order API checks the end date itself on every request (giftOpenAt), never through this cache.
 */
export async function giftIsLive(): Promise<boolean> {
  "use cache";
  const now = Date.now();
  const secondsLeft = Math.ceil((Date.parse(GIFT.endsAt) - now) / 1000);
  const revalidate = secondsLeft > 0 ? Math.max(60, Math.min(900, secondsLeft)) : 3600;
  cacheLife({ stale: 60, revalidate, expire: 86_400 });
  return giftOpenAt(now);
}
