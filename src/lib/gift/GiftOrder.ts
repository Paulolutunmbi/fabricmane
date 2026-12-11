import mongoose, { Schema, type Model } from "mongoose";
import { Counter } from "../Counter";
import type { DeliveryArea, GiftOptionName, GiftTierId } from "./settings";

/**
 * One gift order (The ₦59K Gift or The Signature Gift). MongoDB is the source of truth: every order is saved here first; the Google Sheet row and
 * the email are sent afterwards and may fail without losing the order (see sheetSyncedAt / sheetError).
 * Indexes are created by `npx tsx scripts/gift-setup-indexes.ts` (the web app never builds indexes).
 */
export interface IGiftOrder {
  ref: string;
  token: string;
  submissionId: string;
  isTest: boolean;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  /** "59k" or "signature". Orders saved before the Signature tier existed have none and are "59k" (schema default). */
  giftTier: GiftTierId;
  giftOption: GiftOptionName;
  quantity: number;
  unitPrice: number;
  boxSubtotal: number;
  deliveryArea: DeliveryArea;
  /** The state (Outside Lagos), "Lagos", or the country (Abroad). */
  state: string;
  deliveryFee: number | null;
  total: number | null;
  quoteNeeded: boolean;
  corporate: boolean;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  preferredDeliveryDate: string;
  cardMessage: string;
  ambassadorCode: string;
  paymentStatus: string;
  fulfilmentStatus: string;
  notes: string;
  sheetSyncedAt: Date | null;
  sheetError: string | null;
  /** Set while one request is sending this order to the Sheet (stops two requests sending it twice). */
  sheetClaimedAt: Date | null;
  /** Customer emails: when each was sent (set atomically BEFORE sending, cleared if sending fails). */
  receivedEmailSentAt: Date | null;
  confirmationEmailSentAt: Date | null;
  reminderSentAt: Date | null;
  /** The last email error (empty when the last attempt worked). */
  emailError: string | null;
  /** HMAC of the buyer's IP with a server secret (never the raw IP). */
  ipHash: string;
  createdAt: Date;
  updatedAt: Date;
}

const GiftOrderSchema = new Schema<IGiftOrder>(
  {
    ref: { type: String, required: true },
    token: { type: String, required: true },
    submissionId: { type: String, required: true },
    isTest: { type: Boolean, default: false },
    buyerName: { type: String, required: true },
    buyerPhone: { type: String, required: true },
    buyerEmail: { type: String, required: true },
    giftTier: { type: String, default: "59k" },
    giftOption: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    boxSubtotal: { type: Number, required: true },
    deliveryArea: { type: String, required: true },
    state: { type: String, default: "" },
    deliveryFee: { type: Number, default: null },
    total: { type: Number, default: null },
    quoteNeeded: { type: Boolean, required: true },
    corporate: { type: Boolean, required: true },
    recipientName: { type: String, required: true },
    recipientPhone: { type: String, required: true },
    deliveryAddress: { type: String, required: true },
    preferredDeliveryDate: { type: String, required: true },
    cardMessage: { type: String, default: "" },
    ambassadorCode: { type: String, default: "" },
    paymentStatus: { type: String, required: true },
    fulfilmentStatus: { type: String, required: true },
    notes: { type: String, default: "" },
    sheetSyncedAt: { type: Date, default: null },
    sheetError: { type: String, default: null },
    sheetClaimedAt: { type: Date, default: null },
    receivedEmailSentAt: { type: Date, default: null },
    confirmationEmailSentAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    emailError: { type: String, default: null },
    ipHash: { type: String, default: "" },
  },
  { timestamps: true },
);
GiftOrderSchema.index({ ref: 1 }, { unique: true });
GiftOrderSchema.index({ token: 1 }, { unique: true });
GiftOrderSchema.index({ submissionId: 1 }, { unique: true });
GiftOrderSchema.index({ sheetSyncedAt: 1, createdAt: 1 }); // "unsent to the Sheet, oldest first"
GiftOrderSchema.index({ isTest: 1 });

export const GiftOrder: Model<IGiftOrder> =
  (mongoose.models.GiftOrder as Model<IGiftOrder>) || mongoose.model<IGiftOrder>("GiftOrder", GiftOrderSchema);

/** Test mode (local and Vercel preview only): GIFT_TEST_MODE=1. Never set in production. */
export function giftTestMode(): boolean {
  return process.env.GIFT_TEST_MODE === "1";
}

/**
 * Atomically allocates the next order reference: GIFT-0001, GIFT-0002, ... (counter "giftOrder").
 * In test mode TEST-0001, ... from a separate counter ("giftOrderTest"), so test runs never use up GIFT numbers.
 */
export async function nextGiftRef(test = giftTestMode()): Promise<string> {
  const doc = await Counter.findOneAndUpdate(
    { _id: giftCounterId(test) },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return giftRef(test, doc.seq);
}

/** The counter a reference comes from: test orders never use the GIFT counter. */
export function giftCounterId(test: boolean): "giftOrder" | "giftOrderTest" {
  return test ? "giftOrderTest" : "giftOrder";
}

/** GIFT-0001 for a real order, TEST-0001 for a test order. */
export function giftRef(test: boolean, seq: number): string {
  return `${test ? "TEST" : "GIFT"}-${String(seq).padStart(4, "0")}`;
}
