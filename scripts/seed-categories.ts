/**
 * Seeds the Category collection with the 13 categories from src/lib/taxonomy.ts.
 *
 *   npm run seed-categories:dry     # shows what would be written, writes NOTHING (default)
 *   npm run seed-categories:apply   # creates the missing categories
 *
 * Safe to re-run: existing categories (matched by slug) are left alone, so a renamed label is never overwritten.
 * Until this has run, the admin assistant and the storefront fall back to taxonomy.ts, so nothing breaks.
 */
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { Category } from "../src/lib/admin/models";
import { CATEGORY_RULES } from "../src/lib/taxonomy";

const apply = process.argv.includes("--apply");

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const existing = new Set((await Category.find().select("slug").lean()).map((c) => c.slug));
  const missing = CATEGORY_RULES.map((r, i) => ({ slug: r.slug, label: r.label, order: i + 1 })).filter((c) => !existing.has(c.slug));
  console.log(`Database: ${mongoose.connection.name}   existing categories: ${existing.size}   to create: ${missing.length}\n`);
  for (const c of missing) console.log(`  ${String(c.order).padStart(2)}. ${c.slug}  ->  "${c.label}"`);
  if (!apply) {
    console.log("\nDRY RUN: nothing was written. Re-run with --apply to create them.");
  } else if (missing.length) {
    // the unique index on slug is created here (the web app never builds indexes)
    await Category.createIndexes();
    await Category.insertMany(missing);
    console.log(`\nCreated ${missing.length} categories.`);
  } else {
    console.log("\nNothing to do.");
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("\nAborted:", err instanceof Error ? err.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "<uri>") : "error");
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
