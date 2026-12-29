/**
 * Lists every file and subfolder of the Signature Gift media folder (SIGNATURE_DRIVE_FOLDER_ID), or with --59k of The
 * ₦59K Gift's (GIFT_59K_DRIVE_FOLDER_ID). Never changes Drive.
 *   npx tsx scripts/signature-inspect.ts [--59k] [--download]
 * --download saves them in assets-local/signature/ or assets-local/gift-59k/ (git-ignored); Google Docs are only listed.
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { requireEnv } from "./lib/config";
import { downloadFile, FOLDER_MIME, listChildren } from "./lib/drive";

const is59k = process.argv.includes("--59k");
const OUT = join("assets-local", is59k ? "gift-59k" : "signature");
const FOLDER_ENV = is59k ? "GIFT_59K_DRIVE_FOLDER_ID" : "SIGNATURE_DRIVE_FOLDER_ID";
const download = process.argv.includes("--download");
const safe = (name: string) => name.replace(/[<>:"/\\|?*]/g, "_").replace(/[. ]+$/, "");

async function walk(id: string, path: string[]): Promise<void> {
  const kids = await listChildren(id);
  if (!kids.length) console.log(`${path.join("/")}/ (empty)`);
  for (const f of kids) {
    if (f.mimeType === FOLDER_MIME) {
      await walk(f.id, [...path, f.name]);
      continue;
    }
    console.log([[...path, f.name].join("/"), f.mimeType, `${(Number(f.size ?? 0) / 1e6).toFixed(1)}MB`, f.md5Checksum ?? "-"].join(" | "));
    if (!download || f.mimeType.startsWith("application/vnd.google-apps.")) continue;
    const to = join(OUT, ...path.map(safe), safe(f.name));
    if (existsSync(to) && statSync(to).size === Number(f.size)) continue;
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, await downloadFile(f.id));
  }
}

walk(requireEnv([FOLDER_ENV])[FOLDER_ENV].trim(), []).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
