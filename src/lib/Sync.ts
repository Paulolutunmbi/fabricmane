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
  keepBatches: number; // how many WEEKS of synced stock stay on the site; older weeks are decommissioned and removed from Cloudinary
  holdWeeks: string[]; // e.g. "2026-W52": no fetching at all that week
  holdDays: string[]; // no longer used by the admin page (holds are per week); kept so old data still loads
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
  key: string; // week + version, e.g. "2026-W49.1", then "2026-W49.2" for photos pushed later the same week
  weekKey: string; // the week it belongs to, taken from the Drive folder title ("Week 49" => "2026-W49")
  version: number; // 1, 2, 3... pushes within that week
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
  purgedFabrics?: number; // set when purged: fabrics archived
  purgedImages?: number; // set when purged: Cloudinary images deleted
}

const BatchSchema = new Schema<ISyncBatch>(
  {
    key: { type: String, required: true, unique: true },
    weekKey: { type: String, required: true },
    version: { type: Number, default: 1 },
    year: { type: Number, required: true },
    week: { type: Number, required: true },
    day: { type: String, required: true },
    fingerprint: { type: String, required: true },
    status: { type: String, enum: ["staged", "live", "archived", "purged"], default: "staged" },
    fabricIds: { type: [String], default: [] },
    imageCount: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    purgedAt: { type: Date, default: null },
    purgedFabrics: { type: Number },
    purgedImages: { type: Number },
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

// ---------- shared date helpers (Africa/Lagos), used by the sync script and the admin panel ----------
export const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** Today's date in Lagos as a UTC-midnight Date. `override` is "YYYY-MM-DD" (for testing). */
export function lagosToday(override?: string): Date {
  if (override) return new Date(`${override}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

export function isoWeek(d0: Date): { year: number; week: number } {
  const d = new Date(d0);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { year: d.getUTCFullYear(), week: Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7) };
}

/** "2026-W52" and "2026-W52-mon" style keys for a date (used by the Hold lists). */
export function syncKeys(date: Date): { weekKey: string; dayKey: string; dayName: string } {
  const { year, week } = isoWeek(date);
  const dayName = DAY_NAMES[date.getUTCDay()];
  const weekKey = `${year}-W${week}`;
  return { weekKey, dayKey: `${weekKey}-${dayName.slice(0, 3)}`, dayName };
}
