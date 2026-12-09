import { cacheLife } from "next/cache";
import { readPaidBoxes, sheetTarget } from "./sheets";
import { giftTestMode } from "./GiftOrder";
import { GIFT } from "./settings";

/**
 * Paid boxes from the Sheet, cached for 2 minutes. A failure is cached too (as null) for the same 2 minutes, so a
 * broken or missing Sheet is not asked again on every page view; it is picked up again on its own once it works.
 */
async function cachedPaidBoxes(id: string, tab: string): Promise<number | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });
  try {
    return await readPaidBoxes({ id, tab });
  } catch (err) {
    console.error(`Boxes left unavailable: ${err instanceof Error ? err.message : "error"}`);
    return null;
  }
}

/**
 * Boxes left = max(0, maxBoxes - boxes marked "Paid" in the Sheet). Null when the Sheet is not set up or cannot be
 * read: the page then hides the counter and orders are not blocked. Only this number ever leaves the server.
 */
export async function getBoxesLeft(): Promise<number | null> {
  const target = sheetTarget(giftTestMode());
  if (!target) return null;
  try {
    const paid = await cachedPaidBoxes(target.id, target.tab);
    return paid === null ? null : Math.max(0, GIFT.maxBoxes - paid);
  } catch {
    return null;
  }
}
