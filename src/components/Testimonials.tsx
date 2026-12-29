import Image from "next/image";
import { connection } from "next/server";
import { attempt } from "@/lib/attempt";
import { getTestimonials } from "@/lib/fabrics";
import { shuffle } from "@/lib/shuffle";
import { PHOTO_FRAME, PHOTO_TILE } from "./photoFrame";
import { ScrollRow } from "./ScrollRow";

const PORTRAIT = 2 / 3; // the original card shape (240 x 360 on sm and up)

/**
 * Width / height of a card. Photos within 3% of 2:3 keep exactly 2:3, so the portrait cards look exactly as before
 * (their stored sizes vary by a few pixels, e.g. 754x1136); other photos (landscape) get their own shape.
 */
function aspectOf(width: number, height: number): number {
  const a = width > 0 && height > 0 ? width / height : PORTRAIT;
  return Math.abs(a / PORTRAIT - 1) < 0.03 ? PORTRAIT : a;
}

/** `sizes` for a card of height 360 px (sm and up) or min(93vw, 390px) (phones), never wider than 85vw. */
function sizesOf(a: number): string {
  const sm = Math.round(360 * a);
  const phoneVw = Math.min(Math.round(93 * a), 85);
  return `(min-width: 640px) ${sm}px, ${phoneVw}vw`;
}

/**
 * Customer photos (type "customer_photo"). Kept apart from the catalogue; images lazy-load as the row scrolls.
 * All cards share one height (360 px on sm and up; min(62vw, 260px) x 1.5 on phones, as the old 2:3 cards) and each
 * card's width follows its photo's shape, capped at 85vw (a very wide photo is then cropped a little).
 * The photos come in a new random order on every page load: shuffled on the server after connection(), so the page
 * must render this inside <Suspense>. getTestimonials() stays cached; the shuffle works on a copy and stores nothing.
 */
export async function Testimonials() {
  await connection();
  const cached = await attempt(() => getTestimonials());
  const photos = cached ? shuffle(cached) : null;
  if (!photos?.length) return null; // optional section: skipped if it cannot load
  return (
    <section id="testimonials" aria-labelledby="testimonials-heading" className="wrap mt-20 scroll-mt-28">
      <h2 id="testimonials-heading" className="text-2xl sm:text-3xl">
        Testimonials
      </h2>
      <p className="mt-2 text-muted">Photos from our customers.</p>
      <ScrollRow label="Customer photos" autoplay loop className="mt-6">
        {photos.map((p) => {
          const a = aspectOf(p.image.width, p.image.height);
          return (
            <div
              key={p.fabricId}
              className={`h-[min(93vw,390px)] w-fit sm:h-[360px] ${PHOTO_FRAME}`}
            >
              <div className={`${PHOTO_TILE} max-w-[calc(85vw-24px)]`} style={{ aspectRatio: String(a) }}>
                <Image src={p.image.url} alt="A Fabric Mane customer" fill sizes={sizesOf(a)} className="object-cover" />
              </div>
            </div>
          );
        })}
      </ScrollRow>
    </section>
  );
}
