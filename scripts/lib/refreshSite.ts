import { requireEnv } from "./config";

/**
 * Tells the live site to drop its cached fabric pages, counts, covers and hero slides (POST /api/revalidate).
 * Needs REVALIDATE_SECRET (the same value as on Vercel). Returns true when the site answered OK.
 */
export async function refreshSite(siteUrl: string): Promise<boolean> {
  const { REVALIDATE_SECRET } = requireEnv(["REVALIDATE_SECRET"]);
  const site = siteUrl.trim().replace(/\/$/, "");
  if (!site) throw new Error("Pass the live address: --site https://your-site");
  const res = await fetch(`${site}/api/revalidate`, { method: "POST", headers: { "x-revalidate-secret": REVALIDATE_SECRET } });
  console.log(res.ok ? `Refreshed ${site}` : `Refresh failed: ${res.status} ${res.statusText}`);
  return res.ok;
}
