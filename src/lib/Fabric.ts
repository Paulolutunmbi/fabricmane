import mongoose, { Schema, type Model } from "mongoose";

/** "archived" = hidden from the site, search and counts but kept (with its image hash, so a re-import will not recreate it). */
export type FabricStatus = "needs_review" | "draft" | "published" | "archived";

export interface IFabricImage {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
  originalFilename: string;
  originalPath: string; // relative to the import root, forward slashes
  contentHash: string; // sha256 of the original file
}

/** "customer_photo" records are customer images (e.g. for testimonials), never part of the fabric catalogue. */
export type FabricType = "fabric" | "customer_photo";

export interface IFabric {
  fabricId: string;
  type: FabricType;
  name: string;
  description: string;
  category: string; // owner-confirmed category (empty until reviewed)
  suggestedCategory: string; // guessed from the source folder name, never shown publicly
  colors: string[];
  price: number | null; // null => "Enquire for Price"
  priceUnit: string | null; // basis of the price: "5yards" | "4yards" | "yard" | "set" | ...; null when price is null
  priceSort: number | null; // per-yard equivalent, only for sorting (see pricePerYard); null for sets and no price => always last
  currency: "NGN";
  images: IFabricImage[];
  featured: boolean;
  newArrival: boolean; // NOT "isNew": that name is reserved by Mongoose
  status: FabricStatus;
  deletedAt?: Date | null; // set by the admin assistant when a fabric is removed (soft delete: it is also archived, never hard-deleted)
  sourceFolder: string;
  // Set only for fabrics brought in by the Google Drive sync (scripts/sync-drive.ts):
  driveFileId?: string; // Drive file ID the photo came from
  driveMd5?: string; // Drive's checksum, to skip unchanged files without downloading them
  batchKey?: string | null; // the sync batch it belongs to, e.g. "2026-W52-mon"
  decommissionedAt?: Date | null; // set when the batch was retired (the record is archived and its image deleted)
  imagesPurgedAt?: Date | null; // set when the Cloudinary image was deleted
  // People filter (scripts/people-detect.ts and the Drive sync): photos where Cloudinary finds a face are held off the site.
  hasPerson?: boolean; // true = held out of every storefront query (never deleted; reverse with people-detect --restore)
  personFaces?: number; // faces Cloudinary found
  facesCheckedAt?: Date | null; // when detection last ran on this record's image
  personPrevStatus?: string | null; // status before it was held, put back by --restore
  personPrevBatchKey?: string | null; // batchKey before it was held (held records have none, see src/lib/people.ts)
  personCleared?: boolean; // owner said "no person here": detection never flags it again
  createdAt: Date;
  updatedAt: Date;
}

const ImageSchema = new Schema<IFabricImage>(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    width: Number,
    height: Number,
    format: String,
    bytes: Number,
    originalFilename: { type: String, required: true },
    originalPath: { type: String, required: true },
    contentHash: { type: String, required: true },
  },
  { _id: false }
);

const FabricSchema = new Schema<IFabric>(
  {
    fabricId: { type: String, required: true, unique: true },
    type: { type: String, enum: ["fabric", "customer_photo"], default: "fabric" },
    name: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "" },
    category: { type: String, trim: true, default: "" },
    suggestedCategory: { type: String, trim: true, default: "" },
    colors: { type: [String], default: [] },
    price: { type: Number, min: 0, default: null },
    priceUnit: { type: String, default: null },
    priceSort: { type: Number, default: null },
    currency: { type: String, enum: ["NGN"], default: "NGN" },
    images: { type: [ImageSchema], default: [] },
    featured: { type: Boolean, default: false },
    newArrival: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["needs_review", "draft", "published", "archived"],
      default: "needs_review",
    },
    sourceFolder: { type: String, default: "" },
    deletedAt: { type: Date, default: null },
    driveFileId: { type: String },
    driveMd5: { type: String },
    batchKey: { type: String, default: null },
    decommissionedAt: { type: Date, default: null },
    imagesPurgedAt: { type: Date, default: null },
    hasPerson: { type: Boolean, default: false },
    personFaces: { type: Number, default: 0 },
    facesCheckedAt: { type: Date, default: null },
    personPrevStatus: { type: String, default: null },
    personPrevBatchKey: { type: String, default: null },
    personCleared: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// One Cloudinary image can only belong to one fabric record (duplicate protection).
FabricSchema.index({ "images.contentHash": 1 }, { unique: true, sparse: true });
FabricSchema.index({ status: 1, category: 1 });
FabricSchema.index({ name: "text", description: "text", category: "text", colors: "text", fabricId: "text" });

export const Fabric: Model<IFabric> =
  (mongoose.models.Fabric as Model<IFabric>) || mongoose.model<IFabric>("Fabric", FabricSchema);