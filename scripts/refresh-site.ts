/**
 * Tells the live site to drop its cached fabric pages, counts and covers, so a new catalogue shows at once.
 *   npx tsx scripts/refresh-site.ts
 *   npx tsx scripts/refresh-site.ts --site https://www.fabricmane.com
 * Needs REVALIDATE_SECRET in .env.local (the same value as on Vercel). Without --site it uses NEXT_PUBLIC_SITE_URL,
 * which is often http://localhost:3000 on your PC: pass the real address then.
 */
import { refreshSite } from "./lib/refreshSite";

const argv = process.argv.slice(2);
const i = argv.indexOf("--site");
const site = (i >= 0 ? argv[i + 1] : process.env.NEXT_PUBLIC_SITE_URL ?? "") ?? "";

refreshSite(site)
  .then((ok) => {
    if (!ok) process.exitCode = 1;
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
