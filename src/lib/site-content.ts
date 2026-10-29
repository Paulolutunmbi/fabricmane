import { cacheLife, cacheTag } from "next/cache";
import { connectDb } from "./db";
import { SiteContent } from "./admin/models";
import { SOCIAL } from "./whatsapp";

/** Owner-editable site content (see src/lib/admin/site-ops.ts for the allowed keys). Storefront side, read-only. */
async function loadAll(): Promise<Record<string, string>> {
  "use cache";
  cacheLife("hours");
  cacheTag("site-content");
  await connectDb();
  const docs = await SiteContent.find().lean();
  return Object.fromEntries(docs.map((d) => [d.key, d.value]));
}

/** Never throws: if the database is down the built-in defaults are used. */
export async function getSiteContent(): Promise<Record<string, string>> {
  try {
    return await loadAll();
  } catch {
    return {};
  }
}

export async function getAnnouncement(): Promise<string> {
  return ((await getSiteContent()).announcement ?? "").trim();
}

export async function getSocialLinks(): Promise<{ instagram: string; threads: string }> {
  const c = await getSiteContent();
  return { instagram: c["social.instagram"] || SOCIAL.instagram, threads: c["social.threads"] || SOCIAL.threads };
}
