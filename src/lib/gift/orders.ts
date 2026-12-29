/**
 * Saving and reading gift orders. Server-side only. Every amount is recalculated here from the chosen tier and the
 * owner's prices: the browser sends only the tier id and the option name (checked to belong together), never a price.
 */
import { randomBytes } from "node:crypto";
import { connectDb } from "../db";
import { deliveriesOf, GiftOrder, giftTestMode, isTestBuyer, nextGiftRef, type IDelivery, type IGiftOrder } from "./GiftOrder";
import { calculateOrder } from "./pricing";
import { getGiftPrices } from "./prices";
import { customerGiftText } from "./gift-text";
import { GIFT, type GiftTierId } from "./settings";
import { giftChoice } from "./signature-options";
import type { OrderData } from "./validation";

export interface SavedOrder {
  id: string;
  ref: string;
  token: string;
  /** False when this submissionId had already been saved (a double click or a retry): nothing new was created. */
  created: boolean;
}

/** The confirmation-page token: 24 random bytes, base64url (32 characters). */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}

/** The order already saved for this submissionId, if any. */
export async function findBySubmission(submissionId: string): Promise<SavedOrder | null> {
  await connectDb();
  const doc = await GiftOrder.findOne({ submissionId }).select({ ref: 1, token: 1 }).lean();
  return doc ? { id: String(doc._id), ref: doc.ref, token: doc.token, created: false } : null;
}

/**
 * Saves one order. The same submissionId always gives back the first order and creates nothing (also when two
 * requests race: the unique index on submissionId rejects the second insert, which then returns the first order).
 */
export async function saveGiftOrder(data: OrderData, meta: { submissionId: string; ipHash: string }): Promise<SavedOrder> {
  const existing = await findBySubmission(meta.submissionId);
  if (existing) return existing;

  const addresses = [data, ...data.otherAddresses];
  const pricing = calculateOrder({ quantity: data.quantity, deliveryArea: data.deliveryArea, tier: data.giftTier, deliveries: addresses.map((a) => ({ area: a.deliveryArea })) }, await getGiftPrices());
  const deliveries: IDelivery[] = addresses.map((a, i) => ({
    number: i + 1,
    boxes: data.boxAddress.filter((n) => n === i + 1).length,
    recipientName: a.recipientName, recipientPhone: a.recipientPhone, deliveryAddress: a.deliveryAddress, deliveryArea: a.deliveryArea,
    state: a.state, preferredDeliveryDate: a.preferredDeliveryDate, deliveryFee: pricing.deliveryFees[i] ?? null, cardMessage: data.cardMessage,
  }));
  const test = giftTestMode() || isTestBuyer(data.buyerName);
  const ref = await nextGiftRef(test);
  const token = randomBytes(24).toString("base64url");
  const doc: Omit<IGiftOrder, "createdAt" | "updatedAt"> = {
    ref,
    token,
    submissionId: meta.submissionId,
    isTest: test,
    buyerName: data.buyerName,
    buyerPhone: data.buyerPhone,
    buyerEmail: data.buyerEmail,
    giftTier: data.giftTier,
    giftOption: data.giftOption,
    gifts: data.gifts.map((id, i) => {
      const c = giftChoice(id)!; // orderSchema refuses unknown ids
      return { box: i + 1, ...(c.signature ? { signature: c.signature } : {}), typeId: c.id, name: c.name };
    }),
    quantity: data.quantity,
    unitPrice: pricing.unitPrice,
    boxSubtotal: pricing.boxSubtotal,
    deliveryArea: data.deliveryArea,
    state: data.state,
    deliveryFee: pricing.deliveryFee,
    total: pricing.total,
    quoteNeeded: pricing.quoteNeeded,
    corporate: pricing.corporate,
    recipientName: data.recipientName,
    recipientPhone: data.recipientPhone,
    deliveryAddress: data.deliveryAddress,
    preferredDeliveryDate: data.preferredDeliveryDate,
    cardMessage: data.cardMessage,
    ambassadorCode: data.ambassadorCode,
    paymentStatus: pricing.quoteNeeded ? GIFT.paymentStatus.awaitingQuote : GIFT.paymentStatus.awaitingPayment,
    fulfilmentStatus: GIFT.fulfilmentStatus.new,
    notes: "",
    sheetSyncedAt: null,
    sheetError: null,
    sheetClaimedAt: null,
    deliveries,
    receivedEmailSentAt: null,
    confirmationEmailSentAt: null,
    reminderSentAt: null,
    emailError: null,
    ipHash: meta.ipHash,
  };
  try {
    const saved = await GiftOrder.create(doc);
    return { id: String(saved._id), ref, token, created: true };
  } catch (err) {
    if (isDuplicateKey(err)) {
      const first = await findBySubmission(meta.submissionId);
      if (first) return first;
    }
    throw err;
  }
}

/** Fields the confirmation page may show. No recipient details, no card message, no buyer contact details. */
export interface ConfirmationData {
  ref: string;
  giftTier: GiftTierId;
  giftOption: string;
  quantity: number;
  unitPrice: number;
  boxSubtotal: number;
  deliveryArea: IGiftOrder["deliveryArea"];
  /** Country for Abroad orders (for the WhatsApp message), otherwise "". */
  country: string;
  deliveryFee: number | null;
  total: number | null;
  quoteNeeded: boolean;
  corporate: boolean;
  /** Per delivery address: boxes, area and fee (no names, addresses or phones). Only shown when there are several. */
  deliveries: { number: number; boxes: number; area: IGiftOrder["deliveryArea"]; fee: number | null }[];
}

export async function getConfirmation(token: string): Promise<ConfirmationData | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  await connectDb();
  const d = await GiftOrder.findOne({ token })
    .select({ ref: 1, giftTier: 1, giftOption: 1, quantity: 1, unitPrice: 1, boxSubtotal: 1, deliveryArea: 1, state: 1, deliveryFee: 1, total: 1, quoteNeeded: 1, corporate: 1, deliveries: 1, recipientName: 1, recipientPhone: 1, deliveryAddress: 1, preferredDeliveryDate: 1, cardMessage: 1 })
    .lean();
  if (!d) return null;
  return {
    ref: d.ref,
    giftTier: d.giftTier ?? "59k",
    giftOption: customerGiftText(d.giftOption),
    quantity: d.quantity,
    unitPrice: d.unitPrice,
    boxSubtotal: d.boxSubtotal,
    deliveryArea: d.deliveryArea,
    country: d.deliveryArea === "abroad" ? d.state : "",
    deliveryFee: d.deliveryFee ?? null,
    total: d.total ?? null,
    quoteNeeded: d.quoteNeeded,
    corporate: d.corporate,
    deliveries: deliveriesOf(d).map((x) => ({ number: x.number, boxes: x.boxes, area: x.deliveryArea, fee: x.deliveryFee ?? null })),
  };
}
