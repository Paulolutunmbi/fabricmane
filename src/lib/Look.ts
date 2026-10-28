import mongoose, { Schema, type Model } from "mongoose";

/** A "Look": an AI-generated style preview shown in the home hero carousel and linked to one fabric. */
export interface ILook {
  imageUrl: string;
  publicId: string;
  width: number;
  height: number;
  contentHash: string; // sha256 of the original file (duplicate protection, makes the script re-runnable)
  sourceFile: string;
  fabricId?: string; // links to /f/<fabricId>; exactly one of fabricId / categorySlug is set
  categorySlug?: string; // links to /fabrics/<categorySlug> when no exact fabric exists
  ctaLabel?: string; // button text for category looks, e.g. "Shop lace"
  caption: string; // the fabric's real name, or the category label for category looks
  order: number;
  published: boolean;
}

const LookSchema = new Schema<ILook>(
  {
    imageUrl: { type: String, required: true },
    publicId: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    contentHash: { type: String, required: true, unique: true },
    sourceFile: { type: String, default: "" },
    fabricId: { type: String },
    categorySlug: { type: String },
    ctaLabel: { type: String },
    caption: { type: String, default: "" },
    order: { type: Number, default: 0 },
    published: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Look: Model<ILook> = (mongoose.models.Look as Model<ILook>) || mongoose.model<ILook>("Look", LookSchema);
