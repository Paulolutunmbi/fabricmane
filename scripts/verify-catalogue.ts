/**
 * READ-ONLY check of the catalogue after the 4-6 Dec 2026 reset and history import. Writes nothing anywhere.
 *   npx tsx scripts/verify-catalogue.ts
 *   npx tsx scripts/verify-catalogue.ts --weeks 19,20,...,49 --purged 17 --site https://fabricmane.vercel.app
 * Prints: published fabric counts (total and per category); batches by week with status and fabric count, checked
 * against the expected live weeks and purged weeks; the newArrival weeks; the customer photos (CP-0001..); fabrics with
 * no batchKey; Cloudinary images under fabricmane/fabrics (customer photos included) against the images in the database; "newest first" (the 12
 * highest published IDs all come from the newest batch, and, with --site, each category's home page cover is its newest
 * fabric and each category page lists that category's newest fabrics first). Ends with "ALL CHECKS PASSED" or the list of problems (exit code 1).
 */
import { v2 as cloudinary } from "cloudinary";
import mongoose from "mongoose";
import { CLOUDINARY_FOLDER, requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { Fabric } from "../src/lib/Fabric";
import { SyncBatch } from "../src/lib/Sync";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const nums = (s: string) => s.split(",").map(Number).filter(Boolean).sort((a, b) => a - b);
// Expected after the 6 Dec 2026 run: the 20 history weeks minus Week 17, plus Week 49.
const EXPECTED_WEEKS = nums(flag("--weeks") ?? "19,20,22,23,27,30,31,32,33,34,35,36,37,38,43,44,45,47,48,49");
const EXPECTED_PURGED = nums(flag("--purged") ?? "17");
const site = (flag("--site") ?? "").replace(/\/$/, "");

const problems: string[] = [];
const check = (ok: boolean, text: string) => {
  console.log(`  ${ok ? "OK  " : "FAIL"} ${text}`);
  if (!ok) problems.push(text);
};

async function cloudinaryIds(prefix: string): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const res = (await cloudinary.api.resources({ type: "upload", resource_type: "image", prefix, max_results: 500, next_cursor: cursor })) as {
      resources: { public_id: string }[];
      next_cursor?: string;
    };
    ids.push(...res.resources.map((r) => r.public_id));
    cursor = res.next_cursor;
  } while (cursor);
  return ids;
}

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  configureCloudinary();
  try {
    const pub = { type: "fabric", status: "published" } as const;

    console.log("\n== Published fabrics ==");
    const total = await Fabric.countDocuments(pub);
    const byCat = (await Fabric.aggregate([{ $match: pub }, { $group: { _id: "$category", n: { $sum: 1 } } }, { $sort: { n: -1 } }])) as { _id: string | null; n: number }[];
    console.log(`  total ${total}`);
    console.log("  " + byCat.map((c) => `${c._id || "(no category)"}=${c.n}`).join(", "));
    const byStatus = (await Fabric.aggregate([{ $match: { type: "fabric" } }, { $group: { _id: "$status", n: { $sum: 1 } } }])) as { _id: string; n: number }[];
    console.log("  all fabric records by status: " + byStatus.map((s) => `${s._id}=${s.n}`).join(", "));

    console.log("\n== Batches by week ==");
    const batches = await SyncBatch.find().sort({ year: -1, week: -1, version: -1 }).lean();
    const counts = new Map(
      ((await Fabric.aggregate([{ $match: { batchKey: { $ne: null } } }, { $group: { _id: "$batchKey", n: { $sum: 1 }, published: { $sum: { $cond: [{ $eq: ["$status", "published"] }, 1, 0] } } } }])) as { _id: string; n: number; published: number }[]).map((r) => [r._id, r]),
    );
    for (const b of batches) {
      const c = counts.get(b.key);
      console.log(`  ${b.key.padEnd(12)} ${b.status.padEnd(9)} ${String(c?.n ?? 0).padStart(4)} fabric(s), ${String(c?.published ?? 0).padStart(4)} published${b.purgedAt ? `, removed ${b.purgedAt.toISOString().slice(0, 16)}` : ""}`);
    }
    const activeWeeks = [...new Set(batches.filter((b) => b.status === "live" || b.status === "archived").map((b) => b.week))].sort((a, b) => a - b);
    const purgedWeeks = [...new Set(batches.filter((b) => b.status === "purged").map((b) => b.week))].sort((a, b) => a - b);
    check(activeWeeks.join() === EXPECTED_WEEKS.join(), `live/archived weeks = ${EXPECTED_WEEKS.join(", ")} (found ${activeWeeks.join(", ") || "none"})`);
    check(purgedWeeks.join() === EXPECTED_PURGED.join(), `purged weeks = ${EXPECTED_PURGED.join(", ")} (found ${purgedWeeks.join(", ") || "none"})`);
    check(batches.filter((b) => b.status === "live").length === 1, `exactly one live batch (${batches.filter((b) => b.status === "live").map((b) => b.key).join(", ")})`);
    check(!batches.some((b) => b.status === "staged"), "no batch waiting for approval");

    console.log("\n== New arrivals ==");
    const newKeys = (await Fabric.distinct("batchKey", { newArrival: true })) as string[];
    const newest = Math.max(...EXPECTED_WEEKS);
    check(newKeys.length > 0 && newKeys.every((k) => k.includes(`-W${newest}.`)), `newArrival only in Week ${newest} (found ${newKeys.join(", ") || "none"})`);

    console.log("\n== Customer photos ==");
    const cps = await Fabric.find({ type: "customer_photo" }).select("fabricId status batchKey").sort({ fabricId: 1 }).lean();
    // CP-0001 to CP-00NN with no gaps, NN = their count (20 since 7 Dec 2026).
    const wanted = Array.from({ length: cps.length }, (_, i) => `CP-${String(i + 1).padStart(4, "0")}`);
    console.log(`  ${cps.length} record(s): ${cps.map((c) => c.fabricId).join(", ")}`);
    check(cps.length > 0 && cps.map((c) => c.fabricId).join() === wanted.join(), `customer photos are CP-0001 to ${wanted.at(-1) ?? "?"} with no gaps`);
    check(cps.every((c) => c.status === "published"), "customer photos are published (testimonials)");
    const cpInCatalogue = await Fabric.countDocuments({ ...pub, fabricId: /^CP-/ });
    check(cpInCatalogue === 0, "no CP- record counted as a catalogue fabric");

    console.log("\n== Batch keys ==");
    const noBatch = await Fabric.countDocuments({ type: { $ne: "customer_photo" }, $or: [{ batchKey: null }, { batchKey: "" }, { batchKey: { $exists: false } }] });
    check(noBatch === 0, `every non-customer fabric has a batchKey (${noBatch} without)`);

    console.log("\n== Cloudinary vs database ==");
    const cloud = new Set(await cloudinaryIds(`${CLOUDINARY_FOLDER}/`));
    const dbDocs = await Fabric.find({ imagesPurgedAt: null }).select("images.publicId").lean();
    const db = new Set(dbDocs.flatMap((d) => d.images.map((i) => i.publicId)));
    const missing = [...db].filter((id) => !cloud.has(id));
    const extra = [...cloud].filter((id) => !db.has(id));
    console.log(`  Cloudinary ${cloud.size} image(s) under ${CLOUDINARY_FOLDER}, database ${db.size} image(s) on records not purged`);
    check(cloud.size === db.size && missing.length === 0 && extra.length === 0, `same images (${missing.length} missing on Cloudinary, ${extra.length} on Cloudinary but not in the database)`);
    if (missing.length) console.log("    missing: " + missing.slice(0, 10).join(", "));
    if (extra.length) console.log("    extra: " + extra.slice(0, 10).join(", "));

    console.log("\n== Newest first ==");
    const top = await Fabric.find(pub).sort({ fabricId: -1 }).limit(12).select("fabricId batchKey").lean();
    const live = batches.find((b) => b.status === "live")?.key ?? "";
    console.log(`  12 highest published IDs: ${top.map((t) => `${t.fabricId}(${t.batchKey})`).join(", ")}`);
    check(top.length === 12 && top.every((t) => t.batchKey === live), `the 12 newest published fabrics all belong to ${live}`);

    if (site) {
      // Fabric links in page order, a card's repeated links merged. Other sections (Discover is random) can come first
      // in the HTML, so the check is that the category's newest fabrics appear together, newest first.
      const linksOf = async (path: string) => {
        const html = await (await fetch(`${site}${path}`, { headers: { "cache-control": "no-cache" } })).text();
        return [...html.matchAll(/\/f\/(FB-\d{6})/g)].map((m) => m[1]).filter((id, i, a) => id !== a[i - 1]);
      };
      const inOrder = (links: string[], want: string[]) => links.some((_, i) => want.every((id, j) => links[i + j] === id));
      // Home page "Browse by fabric" tiles and hero show each category's cover photo (no fabric ID in the HTML).
      const home = await (await fetch(`${site}/`, { headers: { "cache-control": "no-cache" } })).text();
      const cats = byCat.filter((c) => c._id).map((c) => c._id as string);
      for (const slug of cats) {
        const newest = await Fabric.find({ ...pub, category: slug }).sort({ fabricId: -1 }).limit(4).select("fabricId images.publicId").lean();
        const want = newest.map((f) => f.fabricId);
        const cover = newest[0]?.images[0]?.publicId ?? "";
        check(!!cover && home.includes(cover), `home page cover for "${slug}" is its newest fabric ${want[0]}`);
        check(inOrder(await linksOf(`/fabrics/${slug}`), want), `/fabrics/${slug} lists its newest fabrics first (${want.join(", ")})`);
      }
    } else {
      console.log("  (pass --site <address> to also check that each live category page starts with its newest fabric)");
    }

    console.log(problems.length ? `\n${problems.length} PROBLEM(S):\n  - ${problems.join("\n  - ")}` : "\nALL CHECKS PASSED");
    if (problems.length) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error("Stopped:", e instanceof Error ? e.message : e);
  process.exit(1);
});
