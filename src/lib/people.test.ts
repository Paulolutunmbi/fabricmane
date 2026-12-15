import { test } from "node:test";
import assert from "node:assert/strict";
import { heldFields, matchesFlag, restoredFields, type HoldableFabric } from "./people";

// The filters of the OLDER code still on main (src/lib/batches.ts there), written out so a change is noticed:
// publishBatch publishes { fabricId in batch, status: "draft" }; purgeBatches retires { batchKey in retired keys }
// (and only a retired record is ever restocked and re-published by main's sync).
const mainPublishes = (d: HoldableFabric) => d.status === "draft";
const mainRetires = (d: HoldableFabric, keys: string[]) => keys.includes(d.batchKey ?? "");

const flaggedDraft: HoldableFabric = { status: "draft", batchKey: "2026-W48.1", hasPerson: true, personPrevStatus: "published" };

test("a held record can never be published or retired (then restocked) by main's sync", () => {
  const held = { ...flaggedDraft, ...heldFields(flaggedDraft) } as HoldableFabric;
  assert.equal(held.status, "archived");
  assert.equal(held.batchKey, null);
  assert.equal(mainPublishes(held), false);
  assert.equal(mainRetires(held, ["2026-W48.1", "2026-W49.1"]), false);
  assert.equal(held.personPrevStatus, "published", "the original status survives the move from the older hold");
  assert.equal(held.personPrevBatchKey, "2026-W48.1");
});

test("holding twice changes nothing, and restore puts status and batch back", () => {
  const once = { ...flaggedDraft, ...heldFields(flaggedDraft) } as HoldableFabric;
  const twice = { ...once, ...heldFields(once) } as HoldableFabric;
  assert.deepEqual(twice, once);
  const back = { ...twice, ...restoredFields(twice) } as HoldableFabric & { hasPerson: boolean };
  assert.equal(back.status, "published");
  assert.equal(back.batchKey, "2026-W48.1");
  assert.equal(back.hasPerson, false);
});

test("a manual flag on a published record keeps 'published' to restore", () => {
  const held = heldFields({ status: "published", batchKey: "2026-W49.1" });
  assert.equal(held.personPrevStatus, "published");
  assert.equal(held.status, "archived");
});

test("the sync respects flags by Drive file ID, photo hash or fabric ID; cleared flags do not count", () => {
  const flags = [
    { fabricId: "FB-000010", driveFileId: "drive-a", contentHash: "hash-a" },
    { fabricId: "FB-000011", driveFileId: "drive-b", contentHash: "hash-b", clearedAt: new Date() },
  ];
  assert.equal(matchesFlag({ driveFileId: "drive-a", contentHash: "new-hash" }, flags), true, "edited photo, same Drive file");
  assert.equal(matchesFlag({ driveFileId: "other", contentHash: "hash-a" }, flags), true, "same photo, new Drive file");
  assert.equal(matchesFlag({ fabricId: "FB-000010" }, flags), true);
  assert.equal(matchesFlag({ driveFileId: "drive-b", contentHash: "hash-b" }, flags), false, "owner put it back");
  assert.equal(matchesFlag({ driveFileId: "x", contentHash: "y" }, flags), false);
});
