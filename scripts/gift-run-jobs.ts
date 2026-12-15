/**
 * Runs the hourly gift job locally (same code as POST /api/gift/jobs).
 *   npx tsx scripts/gift-run-jobs.ts --dry-run    prints what it would do, changes nothing
 *   npx tsx scripts/gift-run-jobs.ts              does it
 * Real orders only; with GIFT_TEST_MODE=1 test orders only.
 */
import "./lib/config";
import mongoose from "mongoose";
import { liveDeps, runJobs } from "../src/lib/gift/jobs";

const dryRun = process.argv.includes("--dry-run");
runJobs(liveDeps(), { dryRun })
  .then((s) => {
    console.log(dryRun ? "DRY RUN (nothing changed):" : "Done:");
    for (const a of s.actions) console.log(`  ${a}`);
    const counts: Partial<typeof s> = { ...s };
    delete counts.actions;
    console.log(JSON.stringify(counts));
  })
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
