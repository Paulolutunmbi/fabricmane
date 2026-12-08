import { z } from "zod";
import { connectDb } from "../db";
import { Fabric } from "../Fabric";
import { formatPrice } from "../price";
import { SyncBatch, SyncLog, SyncSettings, loadSyncSettings, lagosToday, isoWeek } from "../Sync";
import { configureCloudinary } from "../../../scripts/lib/cloudinary";
import { discardBatch, publishBatch, publishCounts, publishMessage } from "../../../scripts/lib/batches";
import { FOLDER_MIME, listChildren } from "../../../scripts/lib/drive";
import { revalidateStorefront } from "./fabric-ops";

/** Server logic behind the admin "Stock sync" panel. Every function here runs only after guardAdminApi() passed. */

export const BATCH_KEY = /^\d{4}-W\d{1,2}(\.\d+)?$/; // "2026-W49.1" (a plain "2026-W49" also matches)
const HOLD_KEY = /^\d{4}-W\d{1,2}$/; // "2026-W49"

export interface SyncStatus {
  settings: { requireApproval: boolean; minImages: number; minRatio: number; keepBatches: number; holdWeeks: string[] };
  weeks: { key: string; label: string; held: boolean }[]; // upcoming "Week N" folders found in Drive (from their titles)
  weeksNote: string; // why the list is empty, if it is
  fetchedWeeks: string[]; // weeks that already have a batch (any status): never offered for a hold
  staged: null | {
    key: string;
    createdAt: string;
    fabrics: number;
    ready: number; // will go live
    needsReview: number; // no name / unclear price: stay hidden for review
    willRemove: number; // older weeks that publishing will retire
    willRemoveKeys: string[]; // the batches of those weeks
    previews: { fabricId: string; name: string; price: string; status: string; image: string }[];
  };
  batches: { key: string; week: string; status: string; fabrics: number; images: number; at: string }[]; // newest week first
  weeksOnSite: number; // distinct weeks that are live or archived
  removed: { key: string; at: string; fabrics: number; images: number }[]; // last purged batches, newest first
  logs: { at: string; trigger: string; outcome: string; key: string; reason: string; counts: Record<string, number> }[];
  runConfigured: boolean;
}

/**
 * The week numbers come from the Drive folder TITLES ("Week 49"), never from the calendar. Past weeks are not listed,
 * and neither is a week already fetched (it has a batch in any status), so only weeks still to come can be held.
 */
async function driveWeeks(fetched: Set<string>): Promise<{ weeks: { key: string; label: string }[]; note: string }> {
  const root = process.env.DRIVE_ROOT_FOLDER_ID;
  if (!root || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return { weeks: [], note: "Add GOOGLE_SERVICE_ACCOUNT_JSON and DRIVE_ROOT_FOLDER_ID in Vercel to list your Drive weeks here." };
  }
  try {
    const { year, week: current } = isoWeek(lagosToday());
    const numbers = new Set<number>();
    for (const f of await listChildren(root)) {
      const n = Number(/^week\s*0?(\d+)\b/i.exec(f.name)?.[1]);
      if (f.mimeType === FOLDER_MIME && n > 0) numbers.add(n);
    }
    const weeks = [...numbers]
      .filter((n) => n >= current && !fetched.has(`${year}-W${n}`))
      .sort((a, b) => a - b)
      .map((n) => ({ key: `${year}-W${n}`, label: `Week ${n}` }));
    return { weeks, note: weeks.length ? "" : "No upcoming Week folders to fetch in Drive." };
  } catch {
    return { weeks: [], note: "Could not read the Drive folders right now." };
  }
}

const thumb = (url: string) => (url.includes("/upload/") ? url.replace("/upload/", "/upload/c_fill,w_240,h_300,q_auto,f_auto/") : url);

export async function getSyncStatus(): Promise<SyncStatus> {
  await connectDb();
  const settings = await loadSyncSettings();
  const fetchedWeeks = (await SyncBatch.distinct("weekKey")) as string[]; // any status: staged, live, archived, purged

  const [stagedDoc, activeDocs, batchDocs, purgedDocs, logDocs, drive] = await Promise.all([
    SyncBatch.findOne({ status: "staged" }).sort({ createdAt: -1 }).lean(),
    SyncBatch.find({ status: { $in: ["live", "archived"] } }).select("key weekKey publishedAt").sort({ publishedAt: -1 }).lean(),
    SyncBatch.find({ status: { $ne: "purged" } }).sort({ year: -1, week: -1, version: -1 }).limit(60).lean(),
    SyncBatch.find({ status: "purged" }).sort({ purgedAt: -1 }).limit(6).lean(),
    SyncLog.find().sort({ at: -1 }).limit(10).lean(),
    driveWeeks(new Set(fetchedWeeks)),
  ]);

  // Fabric and image counts per batch, from the fabric records themselves.
  const shownKeys = [...batchDocs, ...purgedDocs].map((b) => b.key);
  const perBatch = new Map(
    (
      (await Fabric.aggregate([
        { $match: { batchKey: { $in: shownKeys } } },
        { $group: { _id: "$batchKey", fabrics: { $sum: 1 }, images: { $sum: { $size: { $ifNull: ["$images", []] } } } } },
      ])) as { _id: string; fabrics: number; images: number }[]
    ).map((r) => [r._id, r]),
  );
  const activeWeeks: string[] = [];
  for (const b of activeDocs) if (!activeWeeks.includes(b.weekKey)) activeWeeks.push(b.weekKey);

  let staged: SyncStatus["staged"] = null;
  if (stagedDoc) {
    const fabrics = await Fabric.find({ fabricId: { $in: stagedDoc.fabricIds } }).select("fabricId name price priceUnit status images.url").limit(500).lean();
    // Same rule as pruneBatches: the newly published week comes first, then the weeks already on the site, newest first.
    const afterPublish = [stagedDoc.weekKey, ...activeWeeks.filter((w) => w !== stagedDoc.weekKey)];
    const dropWeeks = new Set(afterPublish.slice(settings.keepBatches));
    staged = {
      key: stagedDoc.key,
      createdAt: stagedDoc.createdAt.toISOString(),
      fabrics: fabrics.length,
      ready: fabrics.filter((f) => f.status === "draft").length,
      needsReview: fabrics.filter((f) => f.status === "needs_review").length,
      willRemove: dropWeeks.size,
      willRemoveKeys: activeDocs.filter((b) => dropWeeks.has(b.weekKey)).map((b) => b.key),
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
    settings: { requireApproval: settings.requireApproval, minImages: settings.minImages, minRatio: settings.minRatio, keepBatches: settings.keepBatches, holdWeeks: settings.holdWeeks },
    weeks: drive.weeks.map((w) => ({ ...w, held: settings.holdWeeks.includes(w.key) })),
    weeksNote: drive.note,
    fetchedWeeks,
    staged,
    batches: batchDocs.map((b) => ({
      key: b.key,
      week: `Week ${b.week}`,
      status: b.status,
      fabrics: perBatch.get(b.key)?.fabrics ?? b.fabricIds.length,
      images: perBatch.get(b.key)?.images ?? 0,
      at: (b.publishedAt ?? b.createdAt).toISOString(),
    })),
    weeksOnSite: activeWeeks.length,
    removed: purgedDocs.map((b) => ({
      key: b.key,
      at: (b.purgedAt ?? b.createdAt).toISOString(),
      fabrics: b.purgedFabrics ?? perBatch.get(b.key)?.fabrics ?? b.fabricIds.length,
      images: b.purgedImages ?? perBatch.get(b.key)?.images ?? 0,
    })),
    logs: logDocs.map((l) => ({ at: l.at.toISOString(), trigger: l.trigger, outcome: l.outcome, key: l.key, reason: l.reason, counts: l.counts ?? {} })),
    runConfigured: Boolean(process.env.GH_SYNC_TOKEN && process.env.GH_SYNC_REPO),
  };
}

const patchSchema = z
  .object({
    requireApproval: z.boolean().optional(),
    minImages: z.number().int().min(1).max(200).optional(),
    minRatio: z.number().min(0).max(1).optional(),
    keepBatches: z.number().int().min(1).max(52).optional(), // the history import sets 20
    hold: z.object({ key: z.string().regex(HOLD_KEY), on: z.boolean() }).optional(),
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
    update[hold.on ? "$addToSet" : "$pull"] = { holdWeeks: hold.key };
  }
  if (Object.keys(update).length) await SyncSettings.updateOne({ _id: "main" }, update);
  return { ok: true, message: "Saved." };
}

/** Starts the GitHub Action (the same one that runs every Tuesday at 12:00 noon Lagos time). */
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
    return { ok: true, message: dryRun ? "Test run started. It changes nothing. Check the Actions tab on GitHub for the report." : "Sync started. This page checks for the result by itself and shows it here and under Recent runs (about a minute or two)." };
  } catch {
    return { ok: false, message: "Could not reach GitHub. Please try again." };
  }
}

/** Empties the "Recent runs" list: deletes the SyncLog documents only (batches, settings and fabrics are untouched). */
export async function clearSyncLogs(): Promise<{ ok: boolean; message: string }> {
  try {
    await connectDb();
    const r = await SyncLog.deleteMany({});
    return { ok: true, message: `Cleared ${r.deletedCount} log line(s).` };
  } catch (err) {
    console.error("clear logs failed:", err instanceof Error ? err.message : "error");
    return { ok: false, message: "The log could not be cleared. Please try again." };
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
    const msg = publishMessage(r);
    await SyncLog.create({ trigger: "admin", outcome: "published", key, reason: msg, counts: publishCounts(r) });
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
