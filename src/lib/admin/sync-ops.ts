import { z } from "zod";
import { connectDb } from "../db";
import { Fabric } from "../Fabric";
import { formatPrice } from "../price";
import { SyncBatch, SyncLog, SyncSettings, loadSyncSettings, lagosToday, syncKeys } from "../Sync";
import { configureCloudinary } from "../../../scripts/lib/cloudinary";
import { discardBatch, publishBatch } from "../../../scripts/lib/batches";
import { revalidateStorefront } from "./fabric-ops";

/** Server logic behind the admin "Stock sync" panel. Every function here runs only after guardAdminApi() passed. */

export const BATCH_KEY = /^\d{4}-W\d{1,2}(-[a-z]{3})?(-\d+)?$/; // "2026-W49", "2026-W49-2" (older day batches "2026-W49-tue" also match)
const HOLD_KEY = /^\d{4}-W\d{1,2}(-[a-z]{3})?$/;

export interface SyncStatus {
  settings: { requireApproval: boolean; minImages: number; minRatio: number; keepBatches: number; holdWeeks: string[]; holdDays: string[] };
  now: { weekKey: string; dayKey: string; dayName: string; nextWeekKey: string };
  staged: null | {
    key: string;
    createdAt: string;
    fabrics: number;
    ready: number; // will go live
    needsReview: number; // no name / unclear price: stay hidden for review
    willRemove: number; // older batches that publishing will retire
    previews: { fabricId: string; name: string; price: string; status: string; image: string }[];
  };
  batches: { key: string; status: string; fabrics: number; at: string }[];
  logs: { at: string; trigger: string; outcome: string; key: string; reason: string }[];
  runConfigured: boolean;
}

const thumb = (url: string) => (url.includes("/upload/") ? url.replace("/upload/", "/upload/c_fill,w_240,h_300,q_auto,f_auto/") : url);

export async function getSyncStatus(): Promise<SyncStatus> {
  await connectDb();
  const settings = await loadSyncSettings();
  const today = lagosToday();
  const now = syncKeys(today);
  const nextWeekKey = syncKeys(new Date(today.getTime() + 7 * 86_400_000)).weekKey;

  const [stagedDoc, activeCount, batchDocs, logDocs] = await Promise.all([
    SyncBatch.findOne({ status: "staged" }).sort({ createdAt: -1 }).lean(),
    SyncBatch.countDocuments({ status: { $in: ["live", "archived"] } }),
    SyncBatch.find({ status: { $ne: "purged" } }).sort({ createdAt: -1 }).limit(6).lean(),
    SyncLog.find().sort({ at: -1 }).limit(8).lean(),
  ]);

  let staged: SyncStatus["staged"] = null;
  if (stagedDoc) {
    const fabrics = await Fabric.find({ fabricId: { $in: stagedDoc.fabricIds } }).select("fabricId name price priceUnit status images.url").limit(500).lean();
    staged = {
      key: stagedDoc.key,
      createdAt: stagedDoc.createdAt.toISOString(),
      fabrics: fabrics.length,
      ready: fabrics.filter((f) => f.status === "draft").length,
      needsReview: fabrics.filter((f) => f.status === "needs_review").length,
      willRemove: Math.max(0, activeCount + 1 - settings.keepBatches),
      previews: fabrics.slice(0, 12).map((f) => ({
        fabricId: f.fabricId,
        name: f.name || "(no name yet)",
        price: formatPrice(f.price, f.priceUnit),
        status: f.status,
        image: thumb(f.images[0]?.url ?? ""),
      })),
    };
  }

  return {
    settings: { requireApproval: settings.requireApproval, minImages: settings.minImages, minRatio: settings.minRatio, keepBatches: settings.keepBatches, holdWeeks: settings.holdWeeks, holdDays: settings.holdDays },
    now: { ...now, nextWeekKey },
    staged,
    batches: batchDocs.map((b) => ({ key: b.key, status: b.status, fabrics: b.fabricIds.length, at: (b.publishedAt ?? b.createdAt).toISOString() })),
    logs: logDocs.map((l) => ({ at: l.at.toISOString(), trigger: l.trigger, outcome: l.outcome, key: l.key, reason: l.reason })),
    runConfigured: Boolean(process.env.GH_SYNC_TOKEN && process.env.GH_SYNC_REPO),
  };
}

const patchSchema = z
  .object({
    requireApproval: z.boolean().optional(),
    minImages: z.number().int().min(1).max(200).optional(),
    minRatio: z.number().min(0).max(1).optional(),
    keepBatches: z.number().int().min(1).max(10).optional(),
    hold: z.object({ kind: z.enum(["week", "day"]), key: z.string().regex(HOLD_KEY), on: z.boolean() }).optional(),
  })
  .strict();

export async function updateSyncSettings(body: unknown): Promise<{ ok: boolean; message: string }> {
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return { ok: false, message: "Those settings are not valid." };
  const { hold, ...fields } = parsed.data;
  await connectDb();
  if (!(await SyncSettings.findById("main").lean())) await SyncSettings.create({ _id: "main" });

  const update: Record<string, Record<string, unknown>> = {};
  if (Object.keys(fields).length) update.$set = fields;
  if (hold) {
    const field = hold.kind === "week" ? "holdWeeks" : "holdDays";
    update[hold.on ? "$addToSet" : "$pull"] = { [field]: hold.key };
  }
  if (Object.keys(update).length) await SyncSettings.updateOne({ _id: "main" }, update);
  return { ok: true, message: "Saved." };
}

/** Starts the GitHub Action (the same one that runs every morning). */
export async function dispatchSync(dryRun: boolean): Promise<{ ok: boolean; message: string }> {
  const token = process.env.GH_SYNC_TOKEN;
  const repo = process.env.GH_SYNC_REPO;
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    return { ok: false, message: "Sync now is not set up yet: GH_SYNC_TOKEN and GH_SYNC_REPO must be added in Vercel." };
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/sync.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: process.env.GH_SYNC_REF || "main", inputs: { dry_run: dryRun ? "true" : "false" } }),
    });
    if (res.status !== 204) {
      console.error("sync dispatch failed:", res.status);
      return { ok: false, message: `GitHub did not start the sync (error ${res.status}). Check the token and repository name.` };
    }
    await connectDb();
    await SyncLog.create({ trigger: "admin", outcome: dryRun ? "test_requested" : "run_requested", reason: "Started from the admin page" });
    return { ok: true, message: dryRun ? "Test run started. It changes nothing. Check the Actions tab on GitHub for the report." : "Sync started. It takes a minute or two. Tap Refresh to see the result." };
  } catch {
    return { ok: false, message: "Could not reach GitHub. Please try again." };
  }
}

export async function publishStaged(key: string): Promise<{ ok: boolean; message: string }> {
  if (!BATCH_KEY.test(key)) return { ok: false, message: "Unknown batch." };
  try {
    await connectDb();
    configureCloudinary();
    const settings = await loadSyncSettings();
    const r = await publishBatch(key, settings.keepBatches);
    revalidateStorefront();
    const msg = `Published ${r.published} fabric(s).${r.purged ? ` ${r.purged} older batch(es) were removed from the site and Cloudinary.` : ""}`;
    await SyncLog.create({ trigger: "admin", outcome: "published", key, reason: msg });
    return { ok: true, message: msg };
  } catch (err) {
    console.error("publish failed:", err instanceof Error ? err.message : "error");
    return { ok: false, message: "That batch could not be published. Please refresh and try again." };
  }
}

export async function discardStaged(key: string): Promise<{ ok: boolean; message: string }> {
  if (!BATCH_KEY.test(key)) return { ok: false, message: "Unknown batch." };
  try {
    await connectDb();
    configureCloudinary();
    const r = await discardBatch(key);
    revalidateStorefront();
    const msg = `Discarded ${r.fabrics} fabric(s). Their photos were removed from Cloudinary.`;
    await SyncLog.create({ trigger: "admin", outcome: "discarded", key, reason: msg });
    return { ok: true, message: msg };
  } catch (err) {
    console.error("discard failed:", err instanceof Error ? err.message : "error");
    return { ok: false, message: "That batch could not be discarded. Please refresh and try again." };
  }
}
