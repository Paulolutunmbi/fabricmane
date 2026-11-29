import mongoose, { Schema, type Model } from "mongoose";

/**
 * Settings, batches and run logs for the Google Drive sync (scripts/sync-drive.ts).
 *  - SyncSettings: ONE document { _id: "main" }, edited from the admin page.
 *  - SyncBatch: one per sync that brought in new fabrics. Its fabrics are Fabric records with the same `batchKey`.
 *  - SyncLog: one line per run, so the admin page can show what happened (held, kept previous, staged, published...).
 */

export interface ISyncSettings {
  _id: string;
  requireApproval: boolean; // true = new fabrics wait as "draft" until the owner confirms; false = go live straight away
  minImages: number; // fewer images than this in the day folder => keep what is on the site
  minRatio: number; // fewer than this share of the last batch's images => keep what is on the site (0 = off)
  keepBatches: number; // how many batches stay on the site; older ones are decommissioned and removed from Cloudinary
  holdWeeks: string[]; // e.g. "2026-W52": no fetching at all that week
  holdDays: string[]; // e.g. "2026-W52-sat"
}

export const DEFAULT_SYNC_SETTINGS: Omit<ISyncSettings, "_id"> = {
  requireApproval: true,
  minImages: 5,
  minRatio: 0.3,
  keepBatches: 3,
  holdWeeks: [],
  holdDays: [],
};

const SettingsSchema = new Schema<ISyncSettings>(
  {
    _id: { type: String, required: true },
    requireApproval: { type: Boolean, default: DEFAULT_SYNC_SETTINGS.requireApproval },
    minImages: { type: Number, default: DEFAULT_SYNC_SETTINGS.minImages, min: 1 },
    minRatio: { type: Number, default: DEFAULT_SYNC_SETTINGS.minRatio, min: 0, max: 1 },
    keepBatches: { type: Number, default: DEFAULT_SYNC_SETTINGS.keepBatches, min: 1 },
    holdWeeks: { type: [String], default: [] },
    holdDays: { type: [String], default: [] },
  },
  { timestamps: true },
);

export type BatchStatus = "staged" | "live" | "archived" | "purged";

export interface ISyncBatch {
  key: string; // e.g. "2026-W52-mon" (a second sync the same day gets "-2")
  year: number;
  week: number;
  day: string;
  fingerprint: string; // hash of the Drive files this batch was built from: same files again => nothing to do
  status: BatchStatus; // staged = waiting for approval, live, archived = still kept but replaced, purged = images deleted
  fabricIds: string[];
  imageCount: number;
  createdAt: Date;
  publishedAt: Date | null;
  purgedAt: Date | null;
}

const BatchSchema = new Schema<ISyncBatch>(
  {
    key: { type: String, required: true, unique: true },
    year: { type: Number, required: true },
    week: { type: Number, required: true },
    day: { type: String, required: true },
    fingerprint: { type: String, required: true },
    status: { type: String, enum: ["staged", "live", "archived", "purged"], default: "staged" },
    fabricIds: { type: [String], default: [] },
    imageCount: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    purgedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export interface ISyncLog {
  at: Date;
  trigger: string;
  outcome: string; // held | kept_previous | unchanged | nothing_new | staged | published | partial | failed
  key: string;
  reason: string;
  counts: Record<string, number>;
}

const LogSchema = new Schema<ISyncLog>({
  at: { type: Date, default: () => new Date() },
  trigger: { type: String, default: "manual" },
  outcome: { type: String, required: true },
  key: { type: String, default: "" },
  reason: { type: String, default: "" },
  counts: { type: Schema.Types.Mixed, default: {} },
});

export const SyncSettings: Model<ISyncSettings> =
  (mongoose.models.SyncSettings as Model<ISyncSettings>) || mongoose.model<ISyncSettings>("SyncSettings", SettingsSchema);
export const SyncBatch: Model<ISyncBatch> =
  (mongoose.models.SyncBatch as Model<ISyncBatch>) || mongoose.model<ISyncBatch>("SyncBatch", BatchSchema);
export const SyncLog: Model<ISyncLog> =
  (mongoose.models.SyncLog as Model<ISyncLog>) || mongoose.model<ISyncLog>("SyncLog", LogSchema);

export async function loadSyncSettings(): Promise<Omit<ISyncSettings, "_id">> {
  const doc = await SyncSettings.findById("main").lean();
  return { ...DEFAULT_SYNC_SETTINGS, ...(doc ?? {}) };
}
