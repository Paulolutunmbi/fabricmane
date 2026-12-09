import { cacheLife } from "next/cache";
import { readPaidBoxes, sheetTarget } from "./sheets";
import { giftTestMode } from "./GiftOrder";
import { GIFT } from "./settings";

/** Paid boxes from the Sheet, cached for 2 minutes. A failure throws, so it is never cached. */
async function cachedPaidBoxes(id: string, tab: string): Promise<number> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });
  return readPaidBoxes({ id, tab });
}

/**
 * Boxes left = max(0, maxBoxes - boxes marked "Paid" in the Sheet). Null when the Sheet is not set up or cannot be
 * read: the page then hides the counter and orders are not blocked. Only this number ever leaves the server.
 */
export async function getBoxesLeft(): Promise<number | null> {
  const target = sheetTarget(giftTestMode());
  if (!target) return null;
  try {
    return Math.max(0, GIFT.maxBoxes - (await cachedPaidBoxes(target.id, target.tab)));
  } catch (err) {
    console.error(`Boxes left unavailable: ${err instanceof Error ? err.message : "error"}`);
    return null;
  }
}
