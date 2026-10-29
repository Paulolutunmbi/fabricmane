import mongoose, { Schema, type Model } from "mongoose";

function model<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema);
}

/** Failed admin sign-ins, for rate limiting (kept in the database because serverless instances share no memory). */
export const LoginAttempt = model(
  "LoginAttempt",
  new Schema<{ ip: string; at: Date }>({ ip: { type: String, required: true }, at: { type: Date, default: Date.now } }),
);

/** How undo restores a change: fabric documents by fabricId, site content by key, look documents by id. */
export type LogKind = "fabric" | "siteContent" | "look" | "category";

/** One entry per change made by the assistant. Powers "Recent changes" and undo. */
export interface IAdminLog {
  tool: string;
  summary: string;
  kind: LogKind;
  affectedIds: string[];
  /** Previous state of every affected record (null = it did not exist before), enough to restore it. */
  before: unknown;
  after: unknown;
  undone: boolean;
  createdAt: Date;
}
export const AdminLog = model(
  "AdminLog",
  new Schema<IAdminLog>(
    {
      tool: { type: String, required: true },
      summary: { type: String, required: true },
      kind: { type: String, required: true },
      affectedIds: { type: [String], default: [] },
      before: { type: Schema.Types.Mixed },
      after: { type: Schema.Types.Mixed },
      undone: { type: Boolean, default: false },
    },
    { timestamps: { createdAt: true, updatedAt: false } },
  ),
);

export interface PendingExample {
  id: string;
  label: string;
  before: string;
  after: string;
}

/** A bulk or destructive change waiting for the owner's "yes". Created by tools, executed only by the confirm step. */
export interface IPendingChange {
  tool: string;
  args: unknown;
  summary: string;
  count: number;
  examples: PendingExample[];
  warnings: string[];
  status: "pending" | "confirmed" | "cancelled" | "expired";
  expiresAt: Date;
}
export const PendingChange = model(
  "PendingChange",
  new Schema<IPendingChange>(
    {
      tool: { type: String, required: true },
      args: { type: Schema.Types.Mixed },
      summary: { type: String, required: true },
      count: { type: Number, required: true },
      examples: { type: Schema.Types.Mixed, default: [] },
      warnings: { type: [String], default: [] },
      status: { type: String, enum: ["pending", "confirmed", "cancelled", "expired"], default: "pending" },
      expiresAt: { type: Date, required: true },
    },
    { timestamps: true },
  ),
);

/**
 * Fabric categories. `slug` is the permanent URL part and never changes; renaming only changes `label`.
 * Seeded from src/lib/taxonomy.ts by scripts/seed-categories.ts. Until that has been run, readers fall back to taxonomy.ts.
 */
export const Category = model(
  "Category",
  new Schema<{ slug: string; label: string; order: number }>(
    { slug: { type: String, required: true, unique: true }, label: { type: String, required: true, trim: true }, order: { type: Number, default: 0 } },
    { timestamps: true },
  ),
);

/** Editable site content (announcement text, social links, ...). Keys are whitelisted in site-content.ts. */
export const SiteContent = model(
  "SiteContent",
  new Schema<{ key: string; value: string }>(
    { key: { type: String, required: true, unique: true }, value: { type: String, default: "" } },
    { timestamps: true },
  ),
);
