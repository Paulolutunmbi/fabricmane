/** The Signatures with ready-made media URLs, for the browser. Server-side only (the cloud name comes from the env). */
import { giftPhotoUrl, giftVideoUrls } from "./photos";
import { SIGNATURES, type SignatureVideo } from "./signature-options";

export interface SignatureView {
  slug: string;
  name: string;
  types: { id: string; name: string; photo: string | null }[];
  images: { url: string; alt: string }[];
  video: { src: string; poster: string; shape: SignatureVideo["shape"] } | null;
}

export function signatureViews(): SignatureView[] {
  return SIGNATURES.map((s) => {
    const video = giftVideoUrls(s.video);
    return {
      slug: s.slug,
      name: s.name,
      types: s.types.map((t) => ({ id: t.id, name: t.name, photo: giftPhotoUrl(t.photo) })),
      images: s.images.flatMap((i) => {
        const url = giftPhotoUrl(i.publicId);
        return url ? [{ url, alt: i.alt }] : [];
      }),
      video: video && { ...video, shape: s.video.shape },
    };
  });
}
