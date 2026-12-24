/**
 * "The ₦59K Gift" campaign: the ONLY place that holds its prices, fees, dates, options and Sheet column names.
 * Safe to import from browser and server code (no secrets here).
 *
 * ── What the owner changes, and where ──────────────────────────────────────────────────────────────────────────
 *  Switch the campaign off now ......... `active: false`
 *  Pre-orders close .................... `endsAt`  (ISO date with +01:00, Lagos time). The countdown runs to it; after it
 *                                        the banner, menu item and order buttons go and the server refuses orders
 *  Box prices, one per tier ............ `boxPrice` in TIERS below (The ₦59K Gift 59,000; The Signature Gift 99,000)
 *  Tier names and descriptions ......... `name` and `description` in TIERS below
 *  Delivery fee and bulk discount ...... the "Gift prices" panel on the admin page (no code change). The values
 *    `outsideLagosFee`, `bulkMinBoxes` and `bulkDiscountPercent` below are only the starting values, used until
 *    the owner saves her own there (see prices.ts). The bulk price per box is calculated from the discount, for
 *    both tiers: 10% off gives 53,100 (The ₦59K Gift) and 89,100 (The Signature Gift) per box for 10+ boxes.
 *  Delivery is the same for both tiers: free in Lagos, the flat fee per address outside Lagos, and a delivery
 *    quote on WhatsApp for 10+ boxes or delivery abroad.
 *  Delivery dates a buyer can pick ..... `firstDeliveryDate` to `latestDeliveryDate` (YYYY-MM-DD, both included)
 *  Promo lines ......................... `promo` (they repeat the dates above in words: change both together)
 *  Photos and fabric IDs ............... `photo` (Cloudinary public ID) and `fabricId` in OPTIONS below
 *                                        (The ₦59K Gift); The Signature Gift's fabrics and stock are in signature-options.ts
 *  A renamed Sheet header .............. `sheetColumns`
 * Every page, the form, the server check and the Sheet read these values: change a number here and nothing else.
 * ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 */

import { SIGNATURE_OPTIONS } from "./signature-options";

export type DeliveryArea = "lagos" | "outside-lagos" | "abroad";

/** A fabric option's name, from either tier (The ₦59K Gift below, The Signature Gift in signature-options.ts). */
export type GiftOptionName = string;

export interface GiftOption {
  /** Saved EXACTLY like this in the order and in the Sheet column "Gift option". */
  name: GiftOptionName;
  slug: string;
  /** PLACEHOLDER IDs (FB-01..FB-04). Real IDs look like FB-000123 and link to /f/<id> while that fabric is published. */
  fabricId: string;
  description: string;
  /** Cloudinary public ID (e.g. "fabricmane/gift/matriarch"), or null to show the plain placeholder block. */
  photo: string | null;
}

/** The ₦59K Gift's 4 options, in display order. Photos: null until the owner's photos are uploaded (placeholder block). */
const OPTIONS: GiftOption[] = [
  {
    name: "The Matriarch",
    slug: "matriarch",
    fabricId: "FB-01",
    description: "Timeless elegance for the mothers, aunties and leaders who hold everything together.",
    photo: null,
  },
  {
    name: "The Celebrant",
    slug: "celebrant",
    fabricId: "FB-02",
    description: "Made to stand out at every party, wedding and owambe.",
    photo: null,
  },
  {
    name: "The Grace",
    slug: "grace",
    fabricId: "FB-03",
    description: "Gentle, versatile and beautiful for church, dinners and every day in between.",
    photo: null,
  },
  {
    name: "The New Dawn",
    slug: "new-dawn",
    fabricId: "FB-04",
    description: "A fresh, radiant look for the year ahead.",
    photo: null,
  },
];

/** The two gift tiers. The id is saved with the order; the name is what buyers, the email and the Sheet see. */
export const GIFT_TIER_IDS = ["59k", "signature"] as const;
export type GiftTierId = (typeof GIFT_TIER_IDS)[number];

export interface GiftTier {
  id: GiftTierId;
  /** Shown on the page and written in the Sheet column "Gift tier". */
  name: string;
  /** Price of one box (fewer than `bulkMinBoxes`). */
  boxPrice: number;
  description: string;
  /** The fabric options of this tier only. */
  options: GiftOption[];
}

/** Bulk price (10+ boxes, 10% off): 53,100 and 89,100. */
const TIERS: Record<GiftTierId, GiftTier> = {
  "59k": {
    id: "59k",
    name: "The ₦59K Gift",
    boxPrice: 59_000,
    description:
      "Premium fabric for one outfit, wrapped in our branded gift wrapping, with a handwritten card carrying your message.",
    options: OPTIONS,
  },
  signature: {
    id: "signature",
    name: "The Signature Gift",
    boxPrice: 99_000,
    description:
      "For the people who deserve more than a gift — higher-grade fabric, a keepsake box, a handwritten card on premium stock and a matching accessory.",
    options: SIGNATURE_OPTIONS,
  },
};

/** Both tiers in display order: The ₦59K Gift first, then The Signature Gift. */
export const TIER_LIST: GiftTier[] = GIFT_TIER_IDS.map((id) => TIERS[id]);

export const GIFT = {
  /** The campaign's name (banner, menu, page title). The tiers have their own names in `tiers`. */
  name: "The ₦59K Gift",
  active: true,
  endsAt: "2027-01-31T23:59:59+01:00",
  promo: {
    headline: "Pre-Order Now. Don't Miss Out!",
    subtext: "Limited pieces. Once your choice is sold out, it's gone.",
    delivery: "Deliveries from 28 December to 31 January",
    button: "Pre-Order Mine Now",
    closes: "Pre-orders close 31 January 2027, 23:59 Lagos time",
    closed: "Orders are now closed",
  },

  tiers: TIERS,
  bulkMinBoxes: 10,
  bulkDiscountPercent: 10,
  /** The ₦59K Gift's own limit (also the most boxes one order can ask for). The Signature Gift has its own stock per type: signature-options.ts. */
  maxBoxes: 100,

  outsideLagosFee: 10_000,
  firstDeliveryDate: "2026-12-28",
  latestDeliveryDate: "2027-01-31",

  // ── Hold and release (change them here, nowhere else) ──────────────────────────────────────────────────────
  /** An unpaid order is held this long: the "pay by" deadline in the emails and on the confirmation page. */
  holdHours: 24,
  /** The one reminder email goes out once an order has been "Awaiting payment" this long. */
  reminderAfterHours: 24,
  /** After this long unpaid the order becomes "Expired" and its boxes are released (24 hours after the reminder). */
  expireAfterHours: 48,
  /** Campaign WhatsApp, digits only (no plus sign) for wa.me links. Not the business number in WHATSAPP_NUMBER. */
  whatsappNumber: "2348130473996",
  bank: { bankName: "Polaris Bank", accountName: "Trisync Limited", accountNumber: "4010006505" },

  paymentStatus: { awaitingPayment: "Awaiting payment", awaitingQuote: "Awaiting delivery quote", quoteSent: "Quote sent", paid: "Paid", expired: "Expired", cancelled: "Cancelled", refunded: "Refunded" },
  fulfilmentStatus: { new: "New" },

  /**
   * Row-1 header names in the Google Sheet (26). Columns are found by these names, never by position. Listed in the
   * template's order: "Gift tier" sits right after "Order ref" (added by scripts/gift-add-tier-column.ts).
   */
  sheetColumns: {
    ref: "Order ref",
    giftTier: "Gift tier",
    createdAt: "Date and time",
    buyerName: "Buyer name",
    buyerPhone: "Buyer phone",
    buyerEmail: "Buyer email",
    giftOption: "Gift option",
    quantity: "Quantity",
    unitPrice: "Unit price",
    boxSubtotal: "Box subtotal",
    deliveryArea: "Delivery area",
    state: "State",
    deliveryFee: "Delivery fee",
    total: "Total",
    corporate: "Corporate order (Yes/No)",
    recipientName: "Recipient name",
    recipientPhone: "Recipient phone",
    deliveryAddress: "Delivery address",
    preferredDeliveryDate: "Preferred delivery date",
    cardMessage: "Card message",
    ambassadorCode: "Ambassador code",
    paymentStatus: "Payment status",
    fulfilmentStatus: "Fulfilment status",
    notes: "Notes",
    /** Appended at the END of the headers (no formula shifts). Stamped by the website with the send time (Lagos). */
    confirmationEmailSent: "Confirmation email sent",
    reminderSent: "Reminder sent",
  },
  /** The "Deliveries" tab (and "Test deliveries" in test mode): one row per delivery address, headers in this order. */
  deliveryColumns: {
    ref: "Order ref",
    number: "Address no.",
    boxes: "Boxes at this address",
    recipientName: "Recipient name",
    recipientPhone: "Recipient phone",
    deliveryAddress: "Delivery address",
    state: "State",
    preferredDeliveryDate: "Delivery date",
    deliveryFee: "Delivery fee",
    cardMessage: "Card message",
  },
  /** Written in the Orders row when an order has several delivery addresses. */
  multipleAddressesText: (n: number) => `Multiple addresses (${n}), see Deliveries tab`,
  /** Shown in the Sheet for a quote order's Delivery fee and Total. */
  toBeConfirmed: "To be confirmed",
};

export type GiftSettings = typeof GIFT;
export type DeliveryColumnKey = keyof typeof GIFT.deliveryColumns;

/** The prices the owner changes on the admin page ("Gift prices"). Everything that prices an order reads these. */
export interface GiftPrices {
  /** Flat delivery fee per order outside Lagos (one order = one address). */
  outsideLagosFee: number;
  /** Orders of this many boxes or more get the bulk discount (they are corporate orders, quoted on WhatsApp). */
  bulkMinBoxes: number;
  bulkDiscountPercent: number;
}

/** Starting values, used until the owner saves her own on the admin page. */
export const DEFAULT_GIFT_PRICES: GiftPrices = {
  outsideLagosFee: GIFT.outsideLagosFee,
  bulkMinBoxes: GIFT.bulkMinBoxes,
  bulkDiscountPercent: GIFT.bulkDiscountPercent,
};

export type SheetColumnKey = keyof GiftSettings["sheetColumns"];

/** Labels for the delivery area, as shown on the site and written in the Sheet "Delivery area" column. */
export const AREA_LABELS: Record<DeliveryArea, string> = { lagos: "Lagos", "outside-lagos": "Outside Lagos", abroad: "Abroad" };

/** The 36 states plus FCT. */
export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi",
  "Edo", "Ekiti", "Enugu", "FCT (Abuja)", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi",
  "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe",
  "Zamfara",
] as const;

/** States for "Outside Lagos" (Lagos excluded): 35 states plus FCT. */
export const OUTSIDE_LAGOS_STATES: string[] = NIGERIAN_STATES.filter((s) => s !== "Lagos");

/** Bulk price per box, e.g. 59,000 with 10% off = 53,100; 99,000 with 10% off = 89,100. */
export function bulkUnitPrice({ boxPrice, bulkDiscountPercent }: { boxPrice: number; bulkDiscountPercent: number }): number {
  return Math.round((boxPrice * (100 - bulkDiscountPercent)) / 100);
}

/** True for a known tier id ("59k" or "signature"). */
export function isGiftTierId(value: unknown): value is GiftTierId {
  return typeof value === "string" && (GIFT_TIER_IDS as readonly string[]).includes(value);
}

/** True when `optionName` is EXACTLY the name of one of this tier's fabric options. */
export function tierHasOption(tier: GiftTierId, optionName: string): boolean {
  return TIERS[tier].options.some((o) => o.name === optionName);
}

/** True while the campaign is switched on and its end date has not passed. */
export function giftOpenAt(nowMs: number, settings: Pick<GiftSettings, "active" | "endsAt"> = GIFT): boolean {
  return settings.active && nowMs <= Date.parse(settings.endsAt);
}
