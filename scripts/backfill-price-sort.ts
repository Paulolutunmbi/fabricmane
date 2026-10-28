/**
 * Backfills `priceSort` (the per-yard price used only for "Price: low to high / high to low" sorting).
 *
 *   npm run pricesort:dry        # distribution + counts only, writes nothing (default)
 *   npm run pricesort:apply      # performs the writes
 *
 * Rule (src/lib/price.ts, pricePerYard): 5 yards => price / 5, 4 yards => price / 4, per yard => as is.
 * Sets and "Enquire for Price" get null and always sort last. Only type "fabric" records are considered; only
 * records whose stored value differs are written. Nothing else is changed (no timestamps, no other fields).
 */
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { Fabric } from "../src/lib/Fabric";
import { pricePerYard } from "../src/lib/price";

const apply = process.argv.slice(2).includes("--apply");

const money = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false); // never create/alter indexes from this script
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15_000 });

  const docs = await Fabric.find({ type: "fabric" }).select("fabricId name status price priceUnit priceSort").lean();

  const ops: Parameters<typeof Fabric.bulkWrite>[0] = [];
  const byBasis: Record<string, number> = {};
  const values: { id: string; name: string; v: number; basis: string; price: number }[] = [];
  const byStatus: Record<string, { withValue: number; last: number }> = {};
  let noPrice = 0;
  let sets = 0;
  let unknownBasis = 0;

  for (const d of docs) {
    const v = pricePerYard(d.price ?? null, d.priceUnit ?? null);
    const s = (byStatus[d.status] ??= { withValue: 0, last: 0 });
    if (v === null) {
      s.last++;
      if (d.price == null) noPrice++;
      else if (d.priceUnit === "set") sets++;
      else unknownBasis++;
    } else {
      s.withValue++;
      const basis = d.priceUnit as string;
      byBasis[basis] = (byBasis[basis] ?? 0) + 1;
      values.push({ id: d.fabricId, name: d.name, v, basis, price: d.price as number });
    }
    if ((d.priceSort ?? null) !== v) {
      ops.push({ updateOne: { filter: { _id: d._id, type: "fabric" }, update: { $set: { priceSort: v } } } });
    }
  }

  console.log(`Fabric records considered: ${docs.length}`);
  console.log("\nPer status (with a per-yard value / sorted last):");
  for (const [k, v] of Object.entries(byStatus)) console.log(`  ${k.padEnd(13)} ${String(v.withValue).padStart(5)} / ${v.last}`);

  console.log("\nWill get a per-yard value, by price basis:");
  for (const [k, n] of Object.entries(byBasis)) console.log(`  ${k.padEnd(8)} ${String(n).padStart(5)}   (${k === "yard" ? "as is" : "price / " + k.replace("yards", "")})`);
  console.log(`  total    ${String(values.length).padStart(5)}`);

  console.log("\nGet NO value (always sorted last):");
  console.log(`  Enquire for Price (no price)  ${noPrice}`);
  console.log(`  Per set                       ${sets}`);
  if (unknownBasis) console.log(`  Other / unknown basis         ${unknownBasis}`);

  if (values.length) {
    const sorted = values.map((x) => x.v).sort((a, b) => a - b);
    console.log("\nPer-yard price distribution:");
    console.log(`  lowest ${money(sorted[0])} | 25% ${money(pct(sorted, 0.25))} | median ${money(pct(sorted, 0.5))} | 75% ${money(pct(sorted, 0.75))} | highest ${money(sorted[sorted.length - 1])}`);
    const buckets: [string, number, number][] = [
      ["under ₦10,000", 0, 10_000],
      ["₦10,000 - ₦19,999", 10_000, 20_000],
      ["₦20,000 - ₦29,999", 20_000, 30_000],
      ["₦30,000 - ₦39,999", 30_000, 40_000],
      ["₦40,000 and over", 40_000, Infinity],
    ];
    for (const [label, lo, hi] of buckets) {
      const n = sorted.filter((v) => v >= lo && v < hi).length;
      console.log(`  ${label.padEnd(20)} ${String(n).padStart(5)}  ${"#".repeat(Math.round((n / sorted.length) * 40))}`);
    }
    const asc = [...values].sort((a, b) => a.v - b.v);
    console.log("\nFirst 3 in 'low to high' / first 3 in 'high to low':");
    for (const x of asc.slice(0, 3)) console.log(`  ${x.id}  ${money(x.v)}/yard  (${money(x.price)} ${x.basis})  ${x.name.slice(0, 40)}`);
    console.log("  ...");
    for (const x of asc.slice(-3).reverse()) console.log(`  ${x.id}  ${money(x.v)}/yard  (${money(x.price)} ${x.basis})  ${x.name.slice(0, 40)}`);
  }

  console.log(`\nRecords to update: ${ops.length}`);

  if (!apply) {
    console.log("DRY RUN: nothing was written. Re-run with --apply to perform these changes.");
  } else if (ops.length) {
    const res = await Fabric.bulkWrite(ops, { ordered: false, timestamps: false });
    console.log(`Applied. matched=${res.matchedCount} modified=${res.modifiedCount}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("\nAborted:", err instanceof Error ? err.name : "error");
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
