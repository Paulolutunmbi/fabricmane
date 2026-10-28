import Image from "next/image";
import { attempt } from "@/lib/attempt";
import { getTestimonials } from "@/lib/fabrics";
import { ScrollRow } from "./ScrollRow";

/** Customer photos (type "customer_photo"). Kept apart from the catalogue; images lazy-load as the row scrolls. */
export async function Testimonials() {
  const photos = await attempt(() => getTestimonials());
  if (!photos?.length) return null; // optional section: skipped if it cannot load
  return (
    <section id="testimonials" aria-labelledby="testimonials-heading" className="wrap mt-20 scroll-mt-28">
      <h2 id="testimonials-heading" className="text-2xl sm:text-3xl">
        Testimonials
      </h2>
      <p className="mt-2 text-muted">Photos from our customers.</p>
      <ScrollRow label="Customer photos" autoplay className="mt-6">
        {photos.map((p) => (
          <div key={p.fabricId} className="relative aspect-[2/3] w-[62vw] max-w-[260px] overflow-hidden rounded-[14px] bg-tile sm:w-[240px]">
            <Image src={p.image.url} alt="A Fabric Mane customer" fill sizes="(min-width: 640px) 240px, 62vw" className="object-cover" />
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
