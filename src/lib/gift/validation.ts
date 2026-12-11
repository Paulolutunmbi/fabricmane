/**
 * The ONE schema for a gift order: the form checks it in the browser and the API checks it again on the server.
 * Pure (zod only); safe in browser and server code.
 */
import { z } from "zod";
import { isIsoDate, formatDay, lagosToday } from "./dates";
import { GIFT, GIFT_TIER_IDS, isGiftTierId, OUTSIDE_LAGOS_STATES, tierHasOption, TIER_LIST, type DeliveryArea } from "./settings";

export const CARD_MESSAGE_MAX = 250;
export const AMBASSADOR_MAX = 20;

/** Control characters (tabs, escape codes, NUL and so on). `keepNewlines` keeps \n. */
const CONTROL_ALL = /[\u0000-\u001F\u007F-\u009F]/g;
const CONTROL_NO_NL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g;

/** Trims, removes control characters and collapses runs of spaces. One line. */
export function cleanLine(value: string): string {
  return value.replace(/\r?\n/g, " ").replace(CONTROL_ALL, "").replace(/\s+/g, " ").trim();
}

/** Card message: line breaks kept (at most two in a row), other control characters removed, trimmed. */
export function cleanCardMessage(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_NO_NL, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Length in characters as a person counts them (an emoji is one), not UTF-16 units. */
export function charCount(value: string): number {
  return Array.from(value).length;
}

const NG_MOBILE = "(?:70|80|81|90|91)\\d{8}";

/**
 * Phone numbers. Nigerian mobiles (070, 080, 081, 090, 091) written as 0801 234 5678, +234 801 234 5678 or
 * 234801..., with spaces or dashes, become +2348012345678. Any other number written with a leading + and 8 to 15
 * digits (buyers abroad) becomes +<digits>. Anything else returns null.
 */
export function normalisePhone(raw: string): string | null {
  const s = raw.trim();
  if (!/^\+?[\d\s-]+$/.test(s)) return null;
  const plus = s.startsWith("+");
  const digits = s.replace(/[\s-]/g, "").replace(/^\+/, "");
  const local = digits.match(new RegExp(`^0(${NG_MOBILE})$`));
  if (local && !plus) return `+234${local[1]}`;
  const intl = digits.match(new RegExp(`^2340?(${NG_MOBILE})$`));
  if (intl) return `+234${intl[1]}`;
  if (digits.startsWith("234")) return null; // a Nigerian number that is not a mobile number
  if (plus && /^[1-9]\d{7,14}$/.test(digits)) return `+${digits}`;
  return null;
}

export const PHONE_ERROR = "Enter a Nigerian mobile number such as 0801 234 5678, or an international number starting with +.";

const phone = z.string({ error: PHONE_ERROR }).transform((v, ctx) => {
  const n = normalisePhone(v);
  if (!n) {
    ctx.addIssue({ code: "custom", message: PHONE_ERROR });
    return z.NEVER;
  }
  return n;
});

const personName = (what: string) =>
  z
    .string({ error: `Enter the ${what}.` })
    .transform(cleanLine)
    .pipe(z.string().min(2, `Enter the ${what} (at least 2 characters).`).max(80, `The ${what} can be at most 80 characters.`));

export const DELIVERY_AREAS = ["lagos", "outside-lagos", "abroad"] as const satisfies readonly DeliveryArea[];

/** Fields of the order form, as typed by the buyer (before the conditional checks). */
const fields = z.object({
  buyerName: personName("buyer's full name"),
  buyerPhone: phone,
  buyerEmail: z
    .string({ error: "Enter your email address." })
    .transform((v) => v.trim())
    .pipe(z.email("Enter a valid email address.").max(254, "Enter a valid email address.")),
  giftTier: z.enum(GIFT_TIER_IDS, { error: `Choose ${TIER_LIST.map((t) => t.name).join(" or ")}.` }),
  /** Checked against the chosen tier's options in orderSchema (exact name). */
  giftOption: z.string({ error: "Choose a gift." }).min(1, "Choose a gift."),
  quantity: z.coerce
    .number({ error: "Enter the number of boxes." })
    .int("Enter a whole number of boxes.")
    .min(1, "Order at least 1 box.")
    .max(GIFT.maxBoxes, `You can order at most ${GIFT.maxBoxes} boxes.`),
  recipientName: personName("recipient's full name"),
  recipientPhone: phone,
  deliveryAddress: z
    .string({ error: "Enter the full delivery address." })
    .transform((v) => v.replace(/\s*\r?\n\s*/g, ", ").replace(CONTROL_ALL, "").replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(10, "Enter the full delivery address (at least 10 characters).")
        .max(300, "The address can be at most 300 characters."),
    ),
  deliveryArea: z.enum(DELIVERY_AREAS, { error: "Choose Lagos, Outside Lagos or Abroad." }),
  state: z.string().optional().default("").transform(cleanLine),
  country: z.string().optional().default("").transform(cleanLine),
  preferredDeliveryDate: z.string({ error: "Choose a preferred delivery date." }).transform((v) => v.trim()),
  cardMessage: z
    .string()
    .optional()
    .default("")
    .transform(cleanCardMessage)
    .refine((v) => charCount(v) <= CARD_MESSAGE_MAX, `The card message can be at most ${CARD_MESSAGE_MAX} characters.`),
  ambassadorCode: z
    .string()
    .optional()
    .default("")
    .transform((v) => v.trim().toUpperCase())
    .refine((v) => v.length <= AMBASSADOR_MAX && /^[A-Z0-9]*$/.test(v), `Use only letters and numbers (up to ${AMBASSADOR_MAX}).`),
});

export type OrderFormInput = z.input<typeof fields>;
export type OrderFields = z.output<typeof fields>;

/**
 * The order schema. `now` decides "today" (Lagos time) for the date check; tests pass a fixed date.
 * After parsing, `state` holds the state for Outside Lagos, "Lagos" for Lagos, and the country for Abroad
 * (the Sheet's "State" column), and `country` is set only for Abroad.
 */
export function orderSchema(now: Date = new Date()) {
  // `when: () => true` runs these checks even when another field already failed, so the buyer sees every error at
  // once. A field that failed may be missing from `o`, hence the String(...) guards.
  return fields.superRefine((o, ctx) => {
    // The fabric option must belong to the chosen tier (a Signature option with The ₦59K Gift, or the other way
    // round, is refused, so a buyer can never get a Signature fabric at the 59K price).
    const option = String(o.giftOption ?? "");
    if (option) {
      if (isGiftTierId(o.giftTier)) {
        if (!tierHasOption(o.giftTier, option)) {
          const tier = GIFT.tiers[o.giftTier];
          ctx.addIssue({ code: "custom", path: ["giftOption"], message: `Choose one of the ${tier.options.length} gifts of ${tier.name}.` });
        }
      } else if (!TIER_LIST.some((t) => tierHasOption(t.id, option))) {
        ctx.addIssue({ code: "custom", path: ["giftOption"], message: "Choose one of the gifts." });
      }
    }
    const state = String(o.state ?? "");
    const country = String(o.country ?? "");
    if (o.deliveryArea === "outside-lagos" && !OUTSIDE_LAGOS_STATES.includes(state)) {
      ctx.addIssue({ code: "custom", path: ["state"], message: "Choose the state for delivery." });
    }
    if (o.deliveryArea === "abroad" && (country.length < 2 || country.length > 60)) {
      ctx.addIssue({ code: "custom", path: ["country"], message: "Enter the country for delivery." });
    }
    const date = String(o.preferredDeliveryDate ?? "");
    if (!isIsoDate(date)) {
      ctx.addIssue({ code: "custom", path: ["preferredDeliveryDate"], message: "Choose a preferred delivery date." });
    } else if (date < lagosToday(now)) {
      ctx.addIssue({ code: "custom", path: ["preferredDeliveryDate"], message: "Choose a date from today onwards." });
    } else if (date > GIFT.latestDeliveryDate) {
      ctx.addIssue({
        code: "custom",
        path: ["preferredDeliveryDate"],
        message: `Choose a date on or before ${formatDay(GIFT.latestDeliveryDate, true)}.`,
      });
    }
  }, { when: () => true }).transform((o) => ({
    ...o,
    state: o.deliveryArea === "lagos" ? "Lagos" : o.deliveryArea === "abroad" ? o.country : o.state,
    country: o.deliveryArea === "abroad" ? o.country : "",
  }));
}

export type OrderData = z.output<ReturnType<typeof orderSchema>>;
export type OrderField = keyof OrderFormInput;

/** First error message per field, e.g. { buyerPhone: "Enter a Nigerian mobile number ..." }. */
export function fieldErrors(error: z.ZodError): Partial<Record<OrderField | "form", string>> {
  const out: Partial<Record<string, string>> = {};
  for (const issue of error.issues) {
    const key = typeof issue.path[0] === "string" ? issue.path[0] : "form";
    out[key] ??= issue.message;
  }
  return out as Partial<Record<OrderField | "form", string>>;
}
