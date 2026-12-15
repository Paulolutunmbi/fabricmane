import { JWT } from "google-auth-library";
import { requireEnv } from "./config";

/** Minimal Google Drive client (REST + fetch) for a service account. Read-only. */
export const FOLDER_MIME = "application/vnd.google-apps.folder";
export const SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
/** Same formats the original importer accepts (see IMAGE_EXTENSIONS in config.ts). */
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const API = "https://www.googleapis.com/drive/v3";

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  md5Checksum?: string;
  size?: string;
  parents?: string[];
  shortcutDetails?: { targetId: string; targetMimeType?: string }; // Drive shortcuts only (listChildrenOfMany)
}
export interface DriveImage extends DriveFile {
  pathNames: string[]; // folder names between the starting folder and the file
}
export interface DriveScan {
  images: DriveImage[];
  skippedVideos: number;
  skippedOther: string[]; // unsupported image formats (e.g. HEIC) and other files, reported so nothing is lost silently
}

let auth: JWT | null = null;

function credentials(): { client_email?: string; private_key?: string } {
  const raw = requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON"]).GOOGLE_SERVICE_ACCOUNT_JSON.trim();
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"); // plain JSON or base64 of it
  return JSON.parse(json) as { client_email?: string; private_key?: string };
}

async function token(): Promise<string> {
  if (!auth) {
    const c = credentials();
    auth = new JWT({ email: c.client_email, key: c.private_key, scopes: ["https://www.googleapis.com/auth/drive.readonly"] });
  }
  const { token: t } = await auth.getAccessToken();
  if (!t) throw new Error("Could not get a Google access token (check GOOGLE_SERVICE_ACCOUNT_JSON)");
  return t;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function driveFetch(url: string, attempts = 3): Promise<Response> {
  let last = "";
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await token()}` } });
    if (res.ok) return res;
    last = `${res.status} ${res.statusText}`;
    if (res.status !== 429 && res.status < 500) break; // not worth retrying (403, 404...)
    await sleep(1000 * 2 ** i);
  }
  throw new Error(`Google Drive request failed: ${last}`);
}

export async function listChildren(parentId: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${parentId}' in parents and trashed=false`,
      fields: "nextPageToken, files(id,name,mimeType,md5Checksum,size)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const data = (await (await driveFetch(`${API}/files?${params}`)).json()) as { files: DriveFile[]; nextPageToken?: string };
    out.push(...data.files);
    pageToken = data.nextPageToken ?? "";
  } while (pageToken);
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Every supported IMAGE below a folder, at any depth. Videos are never collected, only counted. */
export async function collectImages(folderId: string, pathNames: string[] = [], scan: DriveScan = { images: [], skippedVideos: 0, skippedOther: [] }): Promise<DriveScan> {
  if (pathNames.length > 6) return scan; // safety: absurdly deep trees
  for (const f of await listChildren(folderId)) {
    if (f.mimeType === FOLDER_MIME) {
      // "Edited images_videos" holds logo-branded copies of the day-folder photos and edited videos: never imported.
      if (/edited/i.test(f.name)) continue;
      await collectImages(f.id, [...pathNames, f.name], scan);
    }
    else if (f.mimeType.startsWith("video/")) scan.skippedVideos++;
    else if (IMAGE_MIMES.has(f.mimeType)) scan.images.push({ ...f, pathNames });
    else scan.skippedOther.push([...pathNames, f.name].join("/") + ` (${f.mimeType})`);
  }
  return scan;
}

export async function downloadFile(fileId: string): Promise<Buffer> {
  const res = await driveFetch(`${API}/files/${fileId}?alt=media&supportsAllDrives=true`);
  return Buffer.from(await res.arrayBuffer());
}

/** Name and type of one file/folder (used by scripts/check-drive.ts to confirm the root folder ID points where you think). */
export async function getFileInfo(fileId: string): Promise<{ id: string; name: string; mimeType: string; size?: string }> {
  const params = new URLSearchParams({ fields: "id,name,mimeType,size", supportsAllDrives: "true" });
  return (await (await driveFetch(`${API}/files/${fileId}?${params}`)).json()) as { id: string; name: string; mimeType: string; size?: string };
}

/** Everything that has been shared directly with the service account (so you can see what it can really reach). */
export async function listSharedWithMe(): Promise<DriveFile[]> {
  const params = new URLSearchParams({
    q: "sharedWithMe=true and trashed=false",
    fields: "files(id,name,mimeType)",
    pageSize: "100",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  return ((await (await driveFetch(`${API}/files?${params}`)).json()) as { files: DriveFile[] }).files;
}

/**
 * Children of MANY folders in few requests (30 folders per query, 4 queries at a time). Each file carries `parents`, so the
 * caller can tell which folder it came from. Used by scripts/inspect-drive.ts to read a whole year of folders quickly.
 */
export async function listChildrenOfMany(parentIds: string[]): Promise<DriveFile[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < parentIds.length; i += 30) chunks.push(parentIds.slice(i, i + 30));

  async function one(chunk: string[]): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    const q = `(${chunk.map((id) => `'${id}' in parents`).join(" or ")}) and trashed=false`;
    let pageToken = "";
    do {
      const params = new URLSearchParams({
        q,
        fields: "nextPageToken, files(id,name,mimeType,md5Checksum,size,parents,shortcutDetails(targetId,targetMimeType))",
        pageSize: "1000",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const data = (await (await driveFetch(`${API}/files?${params}`)).json()) as { files: DriveFile[]; nextPageToken?: string };
      out.push(...data.files);
      pageToken = data.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }

  const all: DriveFile[] = [];
  for (let i = 0; i < chunks.length; i += 4) {
    for (const part of await Promise.all(chunks.slice(i, i + 4).map(one))) all.push(...part);
  }
  return all;
}
