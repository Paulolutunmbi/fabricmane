/**
 * The owner's gift prices (delivery fee outside Lagos and the bulk discount), saved from the admin page "Gift prices"
 * panel. Server-side only. One document in MongoDB; until it exists the starting values in settings.ts are used.
 * The storefront reads them through a tagged cache, and saving refreshes that cache, so /gift, the form and the
 * order API all switch to the new numbers together.
 */
import mongoose, { Schema, type Model } from "mongoose";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { z } from "zod";
import { connectDb } from "../db";
import { DEFAULT_GIFT_PRICES, GIFT, type GiftPrices } from "./settings";

const TAG = "gift-prices";

const GiftPricesDoc: Model<GiftPrices & { _id: string }> =
  (mongoose.models.GiftPrices as Model<GiftPrices & { _id: string }>) ||
  mongoose.model<GiftPrices & { _id: string }>(
    "GiftPrices",
    new Schema<GiftPrices & { _id: string }>(
      {
        _id: { type: String, required: true },
        outsideLagosFee: { type: Number, required: true },
        bulkMinBoxes: { type: Number, required: true },
        bulkDiscountPercent: { type: Number, required: true },
      },
      { timestamps: true },
    ),
  );

/** The saved prices straight from the database (the admin panel), or the starting values. */
export async function readGiftPrices(): Promise<GiftPrices> {
  await connectDb();
  const doc = await GiftPricesDoc.findById("main").lean();
  if (!doc) return { ...DEFAULT_GIFT_PRICES };
  return { outsideLagosFee: doc.outsideLagosFee, bulkMinBoxes: doc.bulkMinBoxes, bulkDiscountPercent: doc.bulkDiscountPercent };
}

async function cachedGiftPrices(): Promise<GiftPrices> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG);
  return readGiftPrices();
}

/**
 * The current prices for the storefront and the order API. Never throws: if the database cannot be reached the
 * starting values from settings.ts are used.
 */
export async function getGiftPrices(): Promise<GiftPrices> {
  try {
    return await cachedGiftPrices();
  } catch {
    return { ...DEFAULT_GIFT_PRICES };
  }
}

const whole = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be at least ${min.toLocaleString("en-NG")}.`)
    .max(max, `${label} can be at most ${max.toLocaleString("en-NG")}.`);

const pricesSchema = z.object({
  outsideLagosFee: whole("The delivery fee", 0, 1_000_000),
  bulkMinBoxes: whole("The number of boxes for the bulk discount", 2, GIFT.maxBoxes),
  bulkDiscountPercent: whole("The bulk discount", 0, 90),
});

/** Validates and saves the prices from the admin panel, then refreshes the storefront. */
export async function saveGiftPrices(body: unknown): Promise<{ ok: true; prices: GiftPrices; message: string } | { ok: false; message: string }> {
  const parsed = pricesSchema.safeParse(body);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Those prices are not valid." };
  await connectDb();
  await GiftPricesDoc.updateOne({ _id: "main" }, { $set: parsed.data }, { upsert: true });
  revalidateTag(TAG, { expire: 0 });
  return { ok: true, prices: parsed.data, message: "Saved. The gift page and new orders use these prices now." };
}
