/**
 * Tells the live site to drop its cached fabric pages, counts and covers, so a new catalogue shows at once.
 *   npx tsx scripts/refresh-site.ts
 *   npx tsx scripts/refresh-site.ts --site https://www.fabricmane.com
 * Needs REVALIDATE_SECRET in .env.local (the same value as on Vercel). Without --site it uses NEXT_PUBLIC_SITE_URL,
 * which is often http://localhost:3000 on your PC: pass the real address then.
 */
import { requireEnv } from "./lib/config";

const argv = process.argv.slice(2);
const i = argv.indexOf("--site");
const site = (i >= 0 ? argv[i + 1] : process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");

async function main(): Promise<void> {
  const { REVALIDATE_SECRET } = requireEnv(["REVALIDATE_SECRET"]);
  if (!site) throw new Error("Pass the live address: --site https://your-site");
  const res = await fetch(`${site}/api/revalidate`, { method: "POST", headers: { "x-revalidate-secret": REVALIDATE_SECRET } });
  console.log(res.ok ? `Refreshed ${site}` : `Refresh failed: ${res.status} ${res.statusText}`);
  if (!res.ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
