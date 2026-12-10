/**
 * "The ₦59K Gift" campaign: the ONLY place that holds its prices, fees, dates, options and Sheet column names.
 * Safe to import from browser and server code (no secrets here).
 *
 * ── What the owner changes, and where ──────────────────────────────────────────────────────────────────────────
 *  Switch the campaign off now ......... `active: false`
 *  End date (banner/menu disappear) .... `endsAt`  (ISO date with +01:00, Lagos time)
 *  Box price ........................... `boxPrice`
 *  Delivery fee and bulk discount ...... the "Gift prices" panel on the admin page (no code change). The values
 *    `outsideLagosFee`, `bulkMinBoxes` and `bulkDiscountPercent` below are only the starting values, used until
 *    the owner saves her own there (see prices.ts). The bulk price per box is calculated from the discount.
 *  Christmas cut-offs .................. `cutoffs.lagos` and `cutoffs.outsideLagos` (YYYY-MM-DD, end of that day)
 *  Latest delivery date a buyer can pick `latestDeliveryDate`
 *  Photos and fabric IDs ............... `photo` (Cloudinary public ID) and `fabricId` in OPTIONS below
 *  A renamed Sheet header .............. `sheetColumns`
 * Every page, the form, the server check and the Sheet read these values: change a number here and nothing else.
 * ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 */

export type DeliveryArea = "lagos" | "outside-lagos" | "abroad";

export const GIFT_OPTION_NAMES = ["The Matriarch", "The Celebrant", "The Grace", "The New Dawn"] as const;
export type GiftOptionName = (typeof GIFT_OPTION_NAMES)[number];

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

/** The 4 gift options, in display order. Photos: null until the owner's photos are uploaded (placeholder block). */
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

export const GIFT = {
  name: "The ₦59K Gift",
  active: true,
  endsAt: "2026-12-24T23:59:59+01:00",

  boxPrice: 59_000,
  bulkMinBoxes: 10,
  bulkDiscountPercent: 10,
  maxBoxes: 100,

  outsideLagosFee: 10_000,
  cutoffs: { lagos: "2026-12-23", outsideLagos: "2026-12-20" },
  latestDeliveryDate: "2026-12-31",

  /** An unpaid order is held this long. */
  holdHours: 24,
  /** Campaign WhatsApp, digits only (no plus sign) for wa.me links. Not the business number in WHATSAPP_NUMBER. */
  whatsappNumber: "2348130473996",
  bank: { bankName: "Polaris Bank", accountName: "Trisync Limited", accountNumber: "4010006505" },

  options: OPTIONS,

  paymentStatus: { awaitingPayment: "Awaiting payment", awaitingQuote: "Awaiting delivery quote", paid: "Paid" },
  fulfilmentStatus: { new: "New" },

  /** Row-1 header names in the Google Sheet. Columns are found by these names, never by position. */
  sheetColumns: {
    ref: "Order ref",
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
  },
  /** Shown in the Sheet for a quote order's Delivery fee and Total. */
  toBeConfirmed: "To be confirmed",
};

export type GiftSettings = typeof GIFT;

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

/** The full pricing input for calculateOrder: the fixed box price plus the owner's current prices. */
export const pricingWith = (prices: GiftPrices) => ({ boxPrice: GIFT.boxPrice, ...prices });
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

/** Bulk price per box, e.g. 59,000 with 10% off = 53,100. */
export function bulkUnitPrice(settings: Pick<GiftSettings, "boxPrice" | "bulkDiscountPercent"> = GIFT): number {
  return Math.round((settings.boxPrice * (100 - settings.bulkDiscountPercent)) / 100);
}

/** True while the campaign is switched on and its end date has not passed. */
export function giftOpenAt(nowMs: number, settings: Pick<GiftSettings, "active" | "endsAt"> = GIFT): boolean {
  return settings.active && nowMs <= Date.parse(settings.endsAt);
}
