/**
 * Backfills the `category` slug on fabrics from their names (see src/lib/taxonomy.ts).
 *
 *   npm run categories:dry       # counts only, writes nothing (default)
 *   npm run categories:apply     # performs the writes
 *
 * Rules:
 *  - only type "fabric" records with a name are considered (customer photos and unnamed records are never touched);
 *  - only records whose category is still empty are set; a category that is already set is never overwritten;
 *  - names with no category word stay uncategorised (category ""), published, and are not changed;
 *  - nothing is deleted or unpublished, and `updatedAt` is not touched.
 */
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { Fabric } from "../src/lib/Fabric";
import { CATEGORY_RULES, categoryOf } from "../src/lib/taxonomy";

const apply = process.argv.slice(2).includes("--apply");

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false); // never create/alter indexes from this script
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });

  const docs = await Fabric.find({ type: "fabric" }).select("fabricId name category status").lean();

  const perCategory: Record<string, { published: number; needsReview: number }> = {};
  const bump = (slug: string, status: string) => {
    perCategory[slug] ??= { published: 0, needsReview: 0 };
    perCategory[slug][status === "published" ? "published" : "needsReview"]++;
  };

  const ops: Parameters<typeof Fabric.bulkWrite>[0] = [];
  let skippedUnnamed = 0;
  let alreadySet = 0;
  const uncategorised = { published: 0, needsReview: 0 };

  for (const d of docs) {
    if (!d.name) {
      skippedUnnamed++;
      continue;
    }
    if (d.category) {
      alreadySet++;
      bump(d.category, d.status);
      continue;
    }
    const slug = categoryOf(d.name);
    if (!slug) {
      uncategorised[d.status === "published" ? "published" : "needsReview"]++;
      continue;
    }
    bump(slug, d.status);
    ops.push({
      updateOne: {
        filter: { _id: d._id, type: "fabric", category: "" },
        update: { $set: { category: slug } },
      },
    });
  }

  console.log("Per category (after backfill):");
  for (const r of CATEGORY_RULES) {
    const c = perCategory[r.slug] ?? { published: 0, needsReview: 0 };
    console.log(`  ${r.label.padEnd(18)} ${String(c.published).padStart(4)} published${c.needsReview ? `, ${c.needsReview} needs_review` : ""}`);
  }
  console.log(`Uncategorised (named, published): ${uncategorised.published}${uncategorised.needsReview ? `, needs_review: ${uncategorised.needsReview}` : ""}`);
  console.log(`Skipped, no name (stay needs_review, hidden): ${skippedUnnamed}`);
  console.log(`Category already set (left alone): ${alreadySet}`);
  console.log(`Records to update: ${ops.length}`);

  if (!apply) {
    console.log("\nDRY RUN: nothing was written. Re-run with --apply to perform these changes.");
  } else {
    const res = await Fabric.bulkWrite(ops, { ordered: false, timestamps: false });
    console.log(`\nApplied. matched=${res.matchedCount} modified=${res.modifiedCount}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("\nAborted:", err instanceof Error ? err.name : "error");
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
