/**
 * Quick Google Drive check: prints the service account, the folder DRIVE_ROOT_FOLDER_ID points at, the Week folders inside it,
 * and everything else the service account can see.
 *   npx tsx scripts/check-drive.ts
 * It shows the REAL error when Drive cannot be read (the admin page only says "Could not read the Drive folders").
 */
import { requireEnv } from "./lib/config";
import { FOLDER_MIME, collectImages, getFileInfo, listChildren, listSharedWithMe } from "./lib/drive";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const kind = (mime: string) => (mime === FOLDER_MIME ? "folder" : mime);

async function main(): Promise<void> {
  const env = requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON", "DRIVE_ROOT_FOLDER_ID"]);
  const rootId = env.DRIVE_ROOT_FOLDER_ID.trim();

  try {
    const raw = env.GOOGLE_SERVICE_ACCOUNT_JSON.trim();
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const key = JSON.parse(json) as { client_email?: string; private_key?: string };
    console.log("Service account email :", key.client_email ?? "(missing)");
    console.log("Private key present   :", Boolean(key.private_key?.includes("BEGIN PRIVATE KEY")), "\n");
  } catch (e) {
    console.error("GOOGLE_SERVICE_ACCOUNT_JSON could not be read as JSON:", message(e));
    console.error("\nCommon cause: the JSON was pasted into .env.local in double quotes, so its \\n characters broke it.");
    console.error("Fix: base64-encode the key file and paste THAT as the value, or wrap the JSON in single quotes.");
    process.exit(1);
  }

  try {
    const info = await getFileInfo(rootId);
    console.log(`DRIVE_ROOT_FOLDER_ID points at: "${info.name}" (${kind(info.mimeType)})`);
    if (info.mimeType !== FOLDER_MIME) console.log("  !! That is NOT a folder. Use the ID of the folder that contains Week 49, Week 50...");

    const root = await listChildren(rootId);
    const folders = root.filter((f) => f.mimeType === FOLDER_MIME);
    console.log(`\nInside it: ${root.length} item(s), ${folders.length} folder(s)`);
    for (const f of root) {
      if (f.mimeType !== FOLDER_MIME) {
        console.log(`  - ${f.name} (${kind(f.mimeType)}, ignored)`);
        continue;
      }
      const scan = await collectImages(f.id);
      console.log(`  - ${f.name}: ${scan.images.length} photo(s), ${scan.skippedVideos} video(s) ignored, ${scan.skippedOther.length} other file(s) ignored`);
      for (const o of scan.skippedOther.slice(0, 5)) console.log(`        ignored: ${o}`);
    }

    const shared = await listSharedWithMe();
    console.log(`\nShared directly with this service account (${shared.length}):`);
    for (const f of shared) console.log(`  - "${f.name}" (${kind(f.mimeType)})  id=${f.id}${f.id === rootId ? "   <-- this is your root ID" : ""}`);

    if (folders.length === 0) {
      console.log("\nNo folders were found inside the root folder.");
      console.log("Check: (1) the ID is of the folder that directly contains Week 49-52, (2) it is not a different or empty folder,");
      console.log("       (3) if a Week folder appears in the list above with another id, use THAT parent's ID or share the parent folder.");
    } else console.log("\nDrive access works.");
  } catch (e) {
    const m = message(e);
    console.error("Drive said:", m, "\n");
    if (m.includes("404")) console.error("404 = the folder ID is wrong, OR the folder is not shared with the service account email above (share it as Viewer).");
    else if (m.includes("403")) console.error("403 = the Google Drive API is not enabled in the Google Cloud project, or the service account has no access to this folder.");
    else if (m.includes("401") || m.toLowerCase().includes("token") || m.includes("invalid_grant")) console.error("The key was rejected. Download a fresh JSON key for the service account and use that.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(message(e));
  process.exit(1);
});
