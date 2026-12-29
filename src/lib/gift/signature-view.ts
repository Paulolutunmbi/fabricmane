/** The gifts of one tier (those with colours or patterns) with ready-made media URLs, for the browser. Server-side only (the cloud name comes from the env). */
import { photoRatio } from "./photo-sizes";
import { giftPhotoUrl, giftVideoUrls } from "./photos";
import type { GiftTierId } from "./settings";
import { familiesOf, familyPath, type SignatureVideo } from "./signature-options";

export interface SignatureView {
  tier: GiftTierId;
  slug: string;
  /** Its selection page. */
  path: string;
  name: string;
  fabric: string | null;
  types: { id: string; name: string; photo: string | null; ratio: number }[];
  images: { url: string; alt: string; ratio: number }[];
  videos: { src: string; poster: string; shape: SignatureVideo["shape"] }[];
}

export function giftViews(tier: GiftTierId): SignatureView[] {
  return familiesOf(tier).map((s) => {
    return {
      tier: s.tier,
      slug: s.slug,
      path: familyPath(s),
      name: s.name,
      fabric: s.fabric ?? null,
      types: s.types.map((t) => ({ id: t.id, name: t.short ?? t.name, photo: giftPhotoUrl(t.photo), ratio: photoRatio(t.photo) })),
      images: s.images.flatMap((i) => {
        const url = giftPhotoUrl(i.publicId);
        return url ? [{ url, alt: i.alt, ratio: photoRatio(i.publicId) }] : [];
      }),
      videos: s.videos.flatMap((v) => {
        const urls = giftVideoUrls(v);
        return urls ? [{ ...urls, shape: v.shape }] : [];
      }),
    };
  });
}
