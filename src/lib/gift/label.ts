import { TIER_LIST } from "./settings";

/**
 * The campaign label people SEE on the site (banner, menu, footer, /gift title): "The ₦59K | ₦99K Gift". Display only:
 * GIFT.name ("The ₦59K Gift"), the tier names, the Sheet values, orders and emails never change. The prices come from
 * the tiers, so a price change follows automatically.
 */
const short = (n: number) => `₦${Math.round(n / 1000)}K`;

export const GIFT_LABEL_PRICES = TIER_LIST.map((t) => short(t.boxPrice)); // ["₦59K", "₦99K"]
/** Plain text, for the page <title> and Open Graph: "The ₦59K | ₦99K Gift". */
export const GIFT_LABEL_TEXT = `The ${GIFT_LABEL_PRICES.join(" | ")} Gift`;
/** What screen readers say (the pipe is decorative): "The ₦59K and ₦99K Gift". */
export const GIFT_LABEL_A11Y = `The ${GIFT_LABEL_PRICES.join(" and ")} Gift`;
