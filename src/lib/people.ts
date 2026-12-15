import { Fabric } from "./Fabric";
import { PersonFlag } from "./PersonFlag";

/**
 * Holding a fabric photo with a person in it. The record is never deleted; it gets:
 *  - hasPerson: true (the storefront and publishBatch skip it);
 *  - status "archived" and batchKey null, with the old values kept in personPrevStatus / personPrevBatchKey.
 * Why archived + no batchKey: the older sync code still on main publishes only status "draft" records of a staged
 * batch, and retires (decommissions) records by batchKey. A held record matches neither, so it is never decommissioned
 * and a returning photo is seen as "already on site" and skipped: the old code cannot re-publish it.
 */
export interface HoldableFabric {
  status: string;
  batchKey?: string | null;
  hasPerson?: boolean;
  personPrevStatus?: string | null;
  personPrevBatchKey?: string | null;
}

/** The $set that holds a record. Idempotent: an already-held record keeps its saved previous values. */
export function heldFields(d: HoldableFabric): Record<string, unknown> {
  const alreadyHeld = d.hasPerson === true && d.status === "archived" && (d.batchKey ?? null) === null;
  return {
    hasPerson: true,
    personCleared: false,
    status: "archived",
    batchKey: null,
    personPrevStatus: alreadyHeld ? (d.personPrevStatus ?? "draft") : d.hasPerson && d.personPrevStatus ? d.personPrevStatus : d.status,
    personPrevBatchKey: alreadyHeld ? (d.personPrevBatchKey ?? null) : (d.personPrevBatchKey ?? d.batchKey ?? null),
  };
}

/** The $set that puts a held record back as it was. */
export function restoredFields(d: HoldableFabric): Record<string, unknown> {
  return { hasPerson: false, personCleared: true, status: d.personPrevStatus || "draft", batchKey: d.personPrevBatchKey ?? null, personPrevStatus: null, personPrevBatchKey: null };
}

export interface FlagLike {
  fabricId: string;
  driveFileId?: string | null;
  contentHash?: string | null;
  clearedAt?: Date | null;
}

/** Is this photo flagged (by fabric ID, Drive file ID or photo hash)? Cleared flags do not count. */
export function matchesFlag(p: { fabricId?: string | null; driveFileId?: string | null; contentHash?: string | null }, flags: readonly FlagLike[]): boolean {
  return flags.some(
    (f) =>
      !f.clearedAt &&
      ((p.fabricId && f.fabricId === p.fabricId) || (p.driveFileId && f.driveFileId === p.driveFileId) || (p.contentHash && f.contentHash === p.contentHash)),
  );
}

/** Active flags for a photo (for the sync, before it creates or restocks a record). */
export async function findFlags(p: { fabricId?: string | null; driveFileId?: string | null; contentHash?: string | null }): Promise<FlagLike[]> {
  const or = [
    p.fabricId ? { fabricId: p.fabricId } : null,
    p.driveFileId ? { driveFileId: p.driveFileId } : null,
    p.contentHash ? { contentHash: p.contentHash } : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);
  if (!or.length) return [];
  return PersonFlag.find({ $or: or, clearedAt: null }).lean();
}

/** Fabric IDs with an active flag (publishBatch leaves them out). */
export async function flaggedFabricIds(ids: readonly string[]): Promise<Set<string>> {
  const rows = await PersonFlag.find({ fabricId: { $in: ids }, clearedAt: null }).select("fabricId").lean();
  return new Set(rows.map((r) => r.fabricId));
}

/** Holds one fabric record and records the flag. Returns false when there is no such fabric. */
export async function holdFabric(fabricId: string, source: "detect" | "manual"): Promise<boolean> {
  const d = await Fabric.findOne({ fabricId, type: "fabric" })
    .select("fabricId status batchKey hasPerson personPrevStatus driveFileId images.contentHash images.publicId")
    .lean();
  if (!d) return false;
  await Fabric.updateOne({ _id: d._id }, { $set: heldFields(d as unknown as HoldableFabric) });
  await PersonFlag.updateOne(
    { fabricId },
    {
      $set: { driveFileId: d.driveFileId ?? null, contentHash: d.images[0]?.contentHash ?? null, publicId: d.images[0]?.publicId ?? null, source, clearedAt: null },
      $setOnInsert: { flaggedAt: new Date() },
    },
    { upsert: true },
  );
  return true;
}

/** Puts a held record back and clears its flag. */
export async function releaseFabric(fabricId: string): Promise<string | null> {
  const d = await Fabric.findOne({ fabricId, hasPerson: true }).select("status batchKey hasPerson personPrevStatus personPrevBatchKey").lean();
  if (!d) return null;
  const set = restoredFields(d as unknown as HoldableFabric);
  await Fabric.updateOne({ _id: d._id }, { $set: set });
  await PersonFlag.updateOne({ fabricId }, { $set: { clearedAt: new Date() } });
  return String(set.status);
}
