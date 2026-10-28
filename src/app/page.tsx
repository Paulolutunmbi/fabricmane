import Image from "next/image";
import Link from "next/link";
import { DiscoverSection } from "@/components/Discover";
import { Testimonials } from "@/components/Testimonials";
import { getCategoryCounts, getHeroFabrics } from "@/lib/fabrics";
import { CATEGORY_RULES } from "@/lib/taxonomy";
import { contactLink } from "@/lib/whatsapp";

async function HeroImages() {
  const fabrics = await getHeroFabrics(3);
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {fabrics.map((f, i) => (
        <Link
          key={f.fabricId}
          href={`/f/${f.fabricId}`}
          className={`group relative block aspect-[3/5] overflow-hidden rounded-[14px] bg-tile ${i === 1 ? "mt-6 sm:mt-10" : ""}`}
        >
          <Image
            src={f.image.url}
            alt={f.name || f.fabricId}
            fill
            sizes="(min-width: 1024px) 190px, 30vw"
            priority={i === 0}
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        </Link>
      ))}
    </div>
  );
}

async function BrowseByCategory() {
  const { bySlug } = await getCategoryCounts();
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {CATEGORY_RULES.filter((r) => bySlug[r.slug]).map((r) => (
        <li key={r.slug}>
          <Link
            href={`/fabrics/${r.slug}`}
            className="flex items-baseline justify-between rounded-[14px] border-[1.5px] border-line px-4 py-4 transition-colors hover:border-brand"
          >
            <span className="font-bold">{r.label}</span>
            <span className="text-sm text-muted">{bySlug[r.slug]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  const whatsapp = contactLink();
  return (
    <>
      <section className="wrap grid items-center gap-8 pt-8 sm:pt-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <div>
          <h1 className="text-[2.6rem] sm:text-6xl">
            Fabrics, <span className="text-brand">chosen with care.</span>
          </h1>
          <p className="mt-5 max-w-md text-lg text-muted">Lace, velvet, brocade, wool, silk and more. Find a fabric you like and enquire about it on WhatsApp.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/fabrics" className="rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
              View fabrics
            </Link>
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border-[1.5px] border-ink px-7 py-3 font-bold transition-colors hover:border-brand hover:text-brand"
              >
                Enquire on WhatsApp
              </a>
            )}
          </div>
        </div>
        <HeroImages />
      </section>

      <section aria-labelledby="browse-heading" className="wrap mt-16">
        <h2 id="browse-heading" className="mb-5 text-2xl sm:text-3xl">
          Browse by fabric
        </h2>
        <BrowseByCategory />
      </section>

      <DiscoverSection />
      <Testimonials />

      {whatsapp && (
        <section className="wrap mt-20">
          <div className="rounded-[14px] border-[1.5px] border-brand px-6 py-10 text-center sm:py-14">
            <h2 className="text-2xl sm:text-3xl">Found something you like?</h2>
            <p className="mx-auto mt-2 max-w-md text-muted">Open any fabric and send us its ID on WhatsApp for the details.</p>
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark"
            >
              Chat on WhatsApp
            </a>
          </div>
        </section>
      )}
    </>
  );
}
