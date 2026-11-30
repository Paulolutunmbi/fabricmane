/**
 * Quick Google Drive check: prints the service account, the Week folders it can see, and how many photos/videos are in each.
 *   npx tsx scripts/check-drive.ts
 * It shows the REAL error when Drive cannot be read (the admin page only says "Could not read the Drive folders").
 */
import { requireEnv } from "./lib/config";
import { FOLDER_MIME, collectImages, listChildren } from "./lib/drive";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function main(): Promise<void> {
  const env = requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON", "DRIVE_ROOT_FOLDER_ID"]);

  try {
    const raw = env.GOOGLE_SERVICE_ACCOUNT_JSON.trim();
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const key = JSON.parse(json) as { client_email?: string; private_key?: string };
    console.log("Service account email :", key.client_email ?? "(missing)");
    console.log("Private key present   :", Boolean(key.private_key?.includes("BEGIN PRIVATE KEY")));
    console.log("Root folder ID        :", env.DRIVE_ROOT_FOLDER_ID, "\n");
  } catch (e) {
    console.error("GOOGLE_SERVICE_ACCOUNT_JSON could not be read as JSON:", message(e));
    console.error("\nCommon cause: the JSON was pasted into .env.local in double quotes, so its \\n characters broke it.");
    console.error("Fix: base64-encode the key file and paste THAT as the value (see the chat), or wrap the JSON in single quotes.");
    process.exit(1);
  }

  try {
    const root = await listChildren(env.DRIVE_ROOT_FOLDER_ID);
    const folders = root.filter((f) => f.mimeType === FOLDER_MIME);
    console.log(`Drive root has ${folders.length} folder(s):`);
    for (const f of folders) {
      const scan = await collectImages(f.id);
      console.log(`  ${f.name}: ${scan.images.length} photo(s), ${scan.skippedVideos} video(s) ignored, ${scan.skippedOther.length} other file(s) ignored`);
    }
    if (root.length - folders.length > 0) console.log(`(${root.length - folders.length} loose file(s) in the root are ignored)`);
    console.log("\nDrive access works.");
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
