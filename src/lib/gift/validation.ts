/**
 * The ONE schema for a gift order: the form checks it in the browser and the API checks it again on the server.
 * Pure (zod only); safe in browser and server code.
 */
import { z } from "zod";
import { isIsoDate, formatDay, lagosToday } from "./dates";
import { giftOptionText } from "./gift-text";
import { GIFT, GIFT_TIER_IDS, isGiftTierId, OUTSIDE_LAGOS_STATES, tierHasOption, TIER_LIST, type DeliveryArea } from "./settings";
import { signatureChoice } from "./signature-options";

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
const addressText = z
  .string({ error: "Enter the full delivery address." })
  .transform((v) => v.replace(/\s*\r?\n\s*/g, ", ").replace(CONTROL_ALL, "").replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(10, "Enter the full delivery address (at least 10 characters).")
      .max(300, "The address can be at most 300 characters."),
  );

const dateText = z.string({ error: "Choose a preferred delivery date." }).transform((v) => v.trim());

/** One extra delivery address (addresses 2, 3, ... of an order whose boxes go to different places). */
const otherAddress = z.object({
  recipientName: personName("recipient's full name"),
  recipientPhone: phone,
  deliveryAddress: addressText,
  deliveryArea: z.enum(DELIVERY_AREAS, { error: "Choose Lagos, Outside Lagos or Abroad." }),
  state: z.string().optional().default("").transform(cleanLine),
  country: z.string().optional().default("").transform(cleanLine),
  preferredDeliveryDate: dateText,
});

const fields = z.object({
  buyerName: personName("buyer's full name"),
  buyerPhone: phone,
  buyerEmail: z
    .string({ error: "Enter your email address." })
    .transform((v) => v.trim())
    .pipe(z.email("Enter a valid email address.").max(254, "Enter a valid email address.")),
  giftTier: z.enum(GIFT_TIER_IDS, { error: `Choose ${TIER_LIST.map((t) => t.name).join(" or ")}.` }),
  /** The ₦59K Gift: the option's exact name (checked in orderSchema). Ignored for The Signature Gift: see `gifts`. */
  giftOption: z.string({ error: "Choose a gift." }).optional().default(""),
  /** The Signature Gift: the type id of every box, in order (signature-options.ts). */
  gifts: z.array(z.string().max(80)).max(GIFT.maxBoxes).optional().default([]),
  quantity: z.coerce
    .number({ error: "Enter the number of boxes." })
    .int("Enter a whole number of boxes.")
    .min(1, "Order at least 1 box.")
    .max(GIFT.maxBoxes, `You can order at most ${GIFT.maxBoxes} boxes.`),
  recipientName: personName("recipient's full name"),
  recipientPhone: phone,
  deliveryAddress: addressText,
  deliveryArea: z.enum(DELIVERY_AREAS, { error: "Choose Lagos, Outside Lagos or Abroad." }),
  state: z.string().optional().default("").transform(cleanLine),
  country: z.string().optional().default("").transform(cleanLine),
  preferredDeliveryDate: z.string({ error: "Choose a preferred delivery date." }).transform((v) => v.trim()),
  /** Several boxes, several addresses: addresses 2..n (address 1 is the fields above). */
  otherAddresses: z.array(otherAddress).max(GIFT.maxBoxes).optional().default([]),
  /** For each box (in order), the 1-based number of the address it goes to. Missing = all boxes to address 1. */
  boxAddress: z.array(z.coerce.number().int()).max(GIFT.maxBoxes).optional(),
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
    if (o.giftTier === "signature") {
      const problem = giftsError(Number(o.quantity), o.gifts ?? []);
      if (problem) {
        ctx.addIssue({ code: "custom", path: ["gifts"], message: problem });
        ctx.addIssue({ code: "custom", path: ["giftOption"], message: problem }); // where a page opened before the types existed shows it
      }
    } else if (!option) {
      ctx.addIssue({ code: "custom", path: ["giftOption"], message: "Choose a gift." });
    } else {
      if (isGiftTierId(o.giftTier)) {
        if (!tierHasOption(o.giftTier, option)) {
          const tier = GIFT.tiers[o.giftTier];
          ctx.addIssue({ code: "custom", path: ["giftOption"], message: `Choose one of the ${tier.options.length} gifts of ${tier.name}.` });
        }
      } else if (!TIER_LIST.some((t) => tierHasOption(t.id, option))) {
        ctx.addIssue({ code: "custom", path: ["giftOption"], message: "Choose one of the gifts." });
      }
    }
    checkAddress(o, ctx, [], now);
    (o.otherAddresses ?? []).forEach((a, i) => checkAddress(a, ctx, ["otherAddresses", i], now));
    checkAssignment(o, ctx);
  }, { when: () => true }).transform((o) => ({
    ...o,
    ...(o.giftTier === "signature" ? { giftOption: giftOptionText(o.gifts, boxAddressOf(o)) } : { gifts: [] }),
    ...place(o),
    otherAddresses: o.otherAddresses.map((a) => ({ ...a, ...place(a) })),
    boxAddress: boxAddressOf(o),
  }));
}

/** Every box needs exactly one known type; the server never guesses one. */
export function giftsError(quantity: number, gifts: string[]): string | null {
  if (!Number.isInteger(quantity) || quantity < 1) return null; // the quantity has its own error
  if (quantity === 1 && gifts.length === 0) return "Choose your type.";
  for (let i = 0; i < quantity; i++) if (!gifts[i] || !signatureChoice(gifts[i])) return quantity === 1 ? "Choose your type." : `Choose a type for box ${i + 1}.`;
  return gifts.length === quantity ? null : "Choose one type for each box.";
}

type AddressLike = { deliveryArea: DeliveryArea; state?: string; country?: string; preferredDeliveryDate?: string };
type Ctx = { addIssue: (i: { code: "custom"; path: (string | number)[]; message: string }) => void };

/** "State" as stored: the state, "Lagos", or the country abroad. */
function place(a: { deliveryArea: DeliveryArea; state?: string; country?: string }) {
  return {
    state: a.deliveryArea === "lagos" ? "Lagos" : a.deliveryArea === "abroad" ? (a.country ?? "") : (a.state ?? ""),
    country: a.deliveryArea === "abroad" ? (a.country ?? "") : "",
  };
}

function checkAddress(o: AddressLike, ctx: Ctx, prefix: (string | number)[], now: Date) {
  const add = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [...prefix, field], message });
  const state = String(o.state ?? "");
  const country = String(o.country ?? "");
  if (o.deliveryArea === "outside-lagos" && !OUTSIDE_LAGOS_STATES.includes(state)) add("state", "Choose the state for delivery.");
  if (o.deliveryArea === "abroad" && (country.length < 2 || country.length > 60)) add("country", "Enter the country for delivery.");
  const date = String(o.preferredDeliveryDate ?? "");
  if (!isIsoDate(date)) add("preferredDeliveryDate", "Choose a preferred delivery date.");
  else if (date < lagosToday(now)) add("preferredDeliveryDate", "Choose a date from today onwards.");
  else if (date < GIFT.firstDeliveryDate) add("preferredDeliveryDate", `Deliveries start on ${formatDay(GIFT.firstDeliveryDate, true)}. Choose that date or later.`);
  else if (date > GIFT.latestDeliveryDate) add("preferredDeliveryDate", `Choose a date on or before ${formatDay(GIFT.latestDeliveryDate, true)}.`);
}

/**
 * The box-to-address rules: every box maps to exactly one address, addresses are numbered 1..n in order of first
 * use, no address is empty, there are never more addresses than boxes, and a bulk order (10+ boxes, quoted by hand)
 * has one address. Without `boxAddress`, all boxes go to address 1 and no other address may be sent.
 */
export function assignmentError(quantity: number, bulkMin: number, boxAddress: number[] | undefined, extra: number): string | null {
  const n = extra + 1;
  if (!boxAddress) return extra === 0 ? null : "Say which address each box goes to.";
  if (boxAddress.length !== quantity) return "Say which address each box goes to.";
  if (n > quantity) return "There cannot be more addresses than boxes.";
  if (quantity >= bulkMin && n > 1) return `Orders of ${bulkMin} or more boxes go to one address. We will arrange the rest with you on WhatsApp.`;
  const used = new Set<number>();
  for (const a of boxAddress) {
    if (!Number.isInteger(a) || a < 1 || a > n) return "Every box must go to one of your addresses.";
    used.add(a);
  }
  if (used.size !== n) return "Every address needs at least one box.";
  let seen = 0;
  for (const a of boxAddress) {
    if (a > seen + 1) return "Please number the addresses in the order the boxes use them.";
    seen = Math.max(seen, a);
  }
  return null;
}

function checkAssignment(o: { quantity?: number; boxAddress?: number[]; otherAddresses?: unknown[] }, ctx: Ctx) {
  const q = Number(o.quantity);
  if (!Number.isInteger(q)) return;
  const err = assignmentError(q, GIFT.bulkMinBoxes, o.boxAddress, (o.otherAddresses ?? []).length);
  if (err) ctx.addIssue({ code: "custom", path: ["boxAddress"], message: err });
}

/** The assignment with the default filled in (all boxes to address 1). */
function boxAddressOf(o: { quantity: number; boxAddress?: number[] }): number[] {
  return o.boxAddress ?? Array.from({ length: o.quantity }, () => 1);
}

export type OrderData = z.output<ReturnType<typeof orderSchema>>;
export type OrderField = keyof OrderFormInput;

/** First error message per field, e.g. { buyerPhone: "Enter a Nigerian mobile number ..." }. */
export function fieldErrors(error: z.ZodError): Partial<Record<OrderField | "form", string>> {
  const out: Partial<Record<string, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] === "otherAddresses" ? issue.path.join(".") : typeof issue.path[0] === "string" ? issue.path[0] : "form";
    out[key] ??= issue.message;
  }
  return out as Partial<Record<OrderField | "form", string>>;
}
