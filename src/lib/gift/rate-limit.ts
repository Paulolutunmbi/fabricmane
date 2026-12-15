import mongoose, { Schema, type Model } from "mongoose";

/**
 * One row per gift order placed, keyed by an HMAC of the buyer's IP (never the raw IP). Kept in MongoDB because
 * serverless instances share no memory. A TTL index removes rows after a day (scripts/gift-setup-indexes.ts).
 */
export interface IGiftRateHit {
  key: string;
  at: Date;
}

const GiftRateHitSchema = new Schema<IGiftRateHit>({
  key: { type: String, required: true },
  at: { type: Date, required: true, default: Date.now },
});
GiftRateHitSchema.index({ at: 1 }, { expireAfterSeconds: 24 * 60 * 60 });
GiftRateHitSchema.index({ key: 1, at: -1 });

export const GiftRateHit: Model<IGiftRateHit> =
  (mongoose.models.GiftRateHit as Model<IGiftRateHit>) || mongoose.model<IGiftRateHit>("GiftRateHit", GiftRateHitSchema);
