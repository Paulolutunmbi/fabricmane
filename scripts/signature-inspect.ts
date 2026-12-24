/**
 * Lists every file and subfolder of the Signature Gift media folder (SIGNATURE_DRIVE_FOLDER_ID). Never changes Drive.
 *   npx tsx scripts/signature-inspect.ts [--download]     --download saves them in assets-local/signature/ (git-ignored)
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { requireEnv } from "./lib/config";
import { downloadFile, FOLDER_MIME, listChildren } from "./lib/drive";

const OUT = join("assets-local", "signature");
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
    if (!download) continue;
    const to = join(OUT, ...path.map(safe), safe(f.name));
    if (existsSync(to) && statSync(to).size === Number(f.size)) continue;
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, await downloadFile(f.id));
  }
}

walk(requireEnv(["SIGNATURE_DRIVE_FOLDER_ID"]).SIGNATURE_DRIVE_FOLDER_ID.trim(), []).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
