import { v2 as cloudinary } from "cloudinary";

/**
 * Cloudinary's built-in face detection (the `faces` option of the Upload API `explicit` call: not an add-on, and not
 * counted against the hourly Admin API limit). Returns the number of faces found. Cloudinary leaves `faces` out of the
 * response when it finds none. Retries rate limits (420/429) and server errors with backoff; other errors throw.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function faceCount(res: object | null | undefined): number {
  const faces = (res as { faces?: unknown } | null | undefined)?.faces;
  return Array.isArray(faces) ? faces.length : 0;
}

export async function detectFaces(publicId: string, attempts = 5): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      return faceCount(await cloudinary.uploader.explicit(publicId, { type: "upload", faces: true }));
    } catch (err) {
      const code = (err as { http_code?: number; error?: { http_code?: number } }).http_code ?? (err as { error?: { http_code?: number } }).error?.http_code ?? 0;
      const retry = code === 420 || code === 429 || code >= 500 || code === 0;
      if (!retry || i >= attempts - 1) throw err instanceof Error ? err : new Error(JSON.stringify(err));
      await sleep(code === 420 || code === 429 ? 60_000 : 2000 * 2 ** i);
    }
  }
}
