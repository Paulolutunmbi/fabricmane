import mongoose, { Schema, type Model } from "mongoose";

/**
 * One fabric photo held off the site because a person is in it ("detect" = Cloudinary face detection, "manual" =
 * people-detect --flag). A separate collection that no older sync code reads or writes, so a flag can never be
 * overwritten by it; the Drive sync and publishBatch check it by Drive file ID, photo hash and fabric ID.
 * clearedAt set = the owner put the photo back (people-detect --restore); it is then never flagged again by detection.
 */
export interface IPersonFlag {
  fabricId: string;
  driveFileId: string | null;
  contentHash: string | null;
  publicId: string | null;
  source: "detect" | "manual";
  flaggedAt: Date;
  clearedAt: Date | null;
}

const PersonFlagSchema = new Schema<IPersonFlag>(
  {
    fabricId: { type: String, required: true, unique: true },
    driveFileId: { type: String, default: null, index: true },
    contentHash: { type: String, default: null, index: true },
    publicId: { type: String, default: null },
    source: { type: String, enum: ["detect", "manual"], required: true },
    flaggedAt: { type: Date, required: true },
    clearedAt: { type: Date, default: null },
  },
  { collection: "personflags" },
);

export const PersonFlag: Model<IPersonFlag> =
  (mongoose.models.PersonFlag as Model<IPersonFlag>) || mongoose.model<IPersonFlag>("PersonFlag", PersonFlagSchema);
