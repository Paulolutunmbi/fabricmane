/**
 * READ-ONLY dry run of the one-off history import. Reads Google Drive only: no database, no Cloudinary, no writes.
 *   npx tsx scripts/plan-bootstrap.ts
 *   npx tsx scripts/plan-bootstrap.ts --include-unnamed     (unnamed photos would come in as needs_review)
 *   npx tsx scripts/plan-bootstrap.ts --start 48 --weeks 20 --folder <folderId>
 *   npx tsx scripts/plan-bootstrap.ts --no-look-alikes      (skip the look-alike check: no photo downloads)
 * The look-alike check downloads every candidate photo once (cached in node_modules/.cache), so the first run is slower.
 * Uses DRIVE_BOOTSTRAP_FOLDER_ID from .env.local. Prints the summary and saves the full report (every folder and
 * what it would become) to reports/bootstrap-plan.txt.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { requireEnv } from "./lib/config";
import { buildPlan } from "./lib/bootstrap";
import { categoryLabel } from "../src/lib/taxonomy";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

async function main(): Promise<void> {
  requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON"]);
  const rootId = (flag("--folder") ?? process.env.DRIVE_BOOTSTRAP_FOLDER_ID ?? "").trim();
  if (!rootId) throw new Error("Set DRIVE_BOOTSTRAP_FOLDER_ID in .env.local (or pass --folder <id>)");
  const plan = await buildPlan({
    rootId,
    start: Number(flag("--start") ?? 48),
    count: Number(flag("--weeks") ?? 20),
    includeUnnamed: argv.includes("--include-unnamed"),
    skipWeeks: flag("--skip") ? flag("--skip")!.split(",").map(Number).filter(Boolean) : undefined,
    lookAlikes: !argv.includes("--no-look-alikes"),
  });

  const out: string[] = [];
  const p = (...s: string[]) => out.push(...(s.length ? s : [""]));
  const perWeek = new Map<number, { photos: number; bytes: number }>();
  for (const it of plan.items) {
    const w = perWeek.get(it.week) ?? { photos: 0, bytes: 0 };
    w.photos++;
    w.bytes += it.size;
    perWeek.set(it.week, w);
  }
  const totalBytes = plan.items.reduce((s, i) => s + i.size, 0);

  p(`PLAN for "${plan.rootName}" (nothing was changed anywhere)`);
  p(`Weeks to import (${plan.chosen.length}, newest first): ${plan.chosen.join(", ")}`);
  p(`Skipped weeks: ${plan.skippedWeeks.map((s) => `${s.week} (${s.reason})`).join("; ") || "none"}`);
  p(`Week numbers with no folder: ${plan.noFolder.join(", ") || "none"}`);
  p(`Photos to import: ${plan.items.length}   Total size: ${mb(totalBytes)}`);
  p("");
  p("week | photos | size");
  for (const w of plan.chosen) p(`${String(w).padStart(4)} | ${String(perWeek.get(w)?.photos ?? 0).padStart(6)} | ${mb(perWeek.get(w)?.bytes ?? 0)}`);

  const cats = new Map<string, number>();
  for (const it of plan.items) cats.set(it.desc.category ? categoryLabel(it.desc.category) : "(no category)", (cats.get(it.desc.category ? categoryLabel(it.desc.category) : "(no category)") ?? 0) + 1);
  p("", "By category: " + [...cats].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}=${n}`).join(", "));

  const ok = plan.items.filter((i) => i.kind === "ok");
  const review = plan.items.filter((i) => i.kind === "review");
  const noPrice = ok.filter((i) => i.desc.price == null);
  const big = plan.items.filter((i) => i.oversize);
  p(`Photos over 10 MB, shrunk before upload (originals untouched): ${big.length}${big.length ? " (" + big.map((b) => `Week ${b.week}/${b.path.join("/")}`).join("; ") + ")" : ""}`);
  p(`Published with a price: ${ok.length - noPrice.length}`);
  p(`Published with no price (Enquire for Price): ${noPrice.length}`);
  p(`Waiting as needs_review (only with --include-unnamed, or an unclear price): ${review.length}`);
  const inherited = plan.items.filter((i) => i.inheritedFrom);
  p(`Photos whose details came from the same photo in another named folder: ${inherited.length}`);

  p("", "=== NOT IMPORTED (chosen weeks) ===");
  const byReason = (r: string) => plan.excluded.filter((e) => e.reason === r);
  p(`Unnamed (no name in any folder level): ${byReason("unnamed").length}`);
  p(`Customer-looking folders: ${byReason("customer").length}`);
  p(`Adverts and model posts (not stock): ${byReason("promo").length}`);
  const lookAlikes = byReason("duplicate").filter((e) => e.lookAlike).length;
  p(`Duplicates of a photo in a newer week: ${byReason("duplicate").length} (${byReason("duplicate").length - lookAlikes} identical files, ${lookAlikes} look-alikes: same photo saved again)`);
  p(`Edited folders ignored: ${plan.ignored.editedImages} image(s), ${plan.ignored.editedVideos} video(s)`);
  p(`Other videos ignored: ${plan.ignored.videos}`);
  p(`HEIC / unsupported files: ${plan.ignored.unsupported.length}`);

  const group = (r: string) => {
    const m = new Map<string, number>();
    for (const e of byReason(r)) {
      const folder = e.where.split("/").slice(0, -1).join("/") || "(loose in week folder)";
      m.set(`Week ${e.week}/${folder}`, (m.get(`Week ${e.week}/${folder}`) ?? 0) + 1);
    }
    return [...m];
  };
  for (const [title, reason] of [["Unnamed folders", "unnamed"], ["Customer-looking folders", "customer"], ["Adverts and model posts", "promo"]] as const) {
    const g = group(reason);
    if (g.length) {
      p("", `--- ${title} (${g.length}) ---`);
      for (const [k, n] of g) p(`  ${k} [${n} photo(s)]`);
    }
  }
  const dups = new Map<string, number>();
  for (const e of byReason("duplicate")) {
    const folder = e.where.split("/").slice(0, -1).join("/") || "(loose in week folder)";
    const k = `Week ${e.week}/${folder}  =  ${e.lookAlike ? "look-alike of" : "copy of"} ${e.of ?? "?"}`;
    dups.set(k, (dups.get(k) ?? 0) + 1);
  }
  if (dups.size) {
    p("", `--- Duplicates (${dups.size} folder(s)): kept once, from the newer week ---`);
    for (const [k, n] of dups) p(`  ${k} [${n} photo(s)]`);
  }
  if (plan.ignored.unsupported.length) {
    p("", "--- HEIC / unsupported ---");
    for (const u of plan.ignored.unsupported.slice(0, 30)) p("  " + u);
  }
  if (review.length) {
    p("", "--- needs_review ---");
    const m = new Map<string, number>();
    for (const r of review) m.set(`Week ${r.week}/${r.path.join("/")} => ${r.desc.name || "(no name)"} ${r.desc.flags.join(",")}`, (m.get(`Week ${r.week}/${r.path.join("/")} => ${r.desc.name || "(no name)"} ${r.desc.flags.join(",")}`) ?? 0) + 1);
    for (const [k, n] of m) p(`  ${k} [${n} photo(s)]`);
  }

  const summary = out.join("\n");
  const table = ["", "=== EVERY FOLDER THAT WOULD BE IMPORTED: folder => name | price | category ===", ...plan.folders.map((f) => `Week ${f.week}/${f.path} [${f.photos}] => ${f.result}`)];
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/bootstrap-plan.txt", summary + "\n" + table.join("\n") + "\n");
  console.log("\n" + summary);
  console.error("\nFull table of folders saved to reports/bootstrap-plan.txt (nothing was changed in Drive, Cloudinary or MongoDB).");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
