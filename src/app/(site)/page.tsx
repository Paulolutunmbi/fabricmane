import Image from "next/image";
import Link from "next/link";
import { HeroCarousel } from "@/components/HeroCarousel";
import { DiscoverSection } from "@/components/Discover";
import { ErrorState } from "@/components/ErrorState";
import { SocialLinks } from "@/components/SocialLinks";
import { Testimonials } from "@/components/Testimonials";
import { attempt } from "@/lib/attempt";
import { getCategoryCounts, getCategoryCovers, getHeroFabrics, getLooks } from "@/lib/fabrics";
import { CATEGORY_RULES } from "@/lib/taxonomy";
import { contactLink } from "@/lib/whatsapp";

const BRAND_WORDS = ["The", "Fabric", "Mane"];

/** Fabric photos that fade into each other, one every 3 seconds. CSS only; the first photo is the LCP image. */
async function HeroSlideshow() {
  const fabrics = await attempt(() => getHeroFabrics());
  if (!fabrics?.length) return null; // decorative: the page works without it
  const animate = fabrics.length === 4; // the keyframes are written for four photos
  return (
    <div aria-hidden className="relative mx-auto aspect-[4/5] w-full max-w-sm overflow-hidden rounded-[14px] bg-tile lg:max-w-none">
      {fabrics.map((f, i) => (
        <Image
          key={f.fabricId}
          src={f.image.url}
          alt=""
          fill
          sizes="(min-width: 1024px) 460px, (min-width: 640px) 384px, 92vw"
          loading={i === 0 ? "eager" : "lazy"}
          fetchPriority={i === 0 ? "high" : "auto"}
          className={`object-cover ${animate ? "hero-slide" : i === 0 ? "" : "hidden"}`}
          style={animate ? ({ "--i": i } as React.CSSProperties) : undefined}
        />
      ))}
    </div>
  );
}

async function BrowseByCategory() {
  const data = await attempt(() => Promise.all([getCategoryCounts(), getCategoryCovers()]));
  if (!data) return <ErrorState compact title="We could not load the fabric types just now" />;
  const [{ bySlug }, covers] = data;
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
      {CATEGORY_RULES.filter((r) => bySlug[r.slug]).map((r) => {
        const cover = covers[r.slug];
        return (
          <li key={r.slug}>
            <Link href={`/fabrics/${r.slug}`} className="group block">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[14px] bg-tile outline outline-[1.5px] outline-transparent transition-[outline-color] duration-300 group-hover:outline-brand">
                {cover && (
                  <Image
                    src={cover.image.url}
                    alt={`${r.label} fabric: ${cover.name || cover.fabricId}`}
                    fill
                    sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw"
                    className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                )}
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <span className="text-[17px] font-extrabold tracking-tight transition-colors group-hover:text-brand">{r.label}</span>
                <span className="text-sm text-muted">{bySlug[r.slug]}</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Brand text, tagline and buttons. `onImage` = white text over the carousel (pointer-transparent except the buttons). */
function HeroIntro({ onImage = false }: { onImage?: boolean }) {
  const whatsapp = contactLink();
  return (
    <div className={onImage ? "wrap pointer-events-none pt-8 sm:pt-14 lg:pt-20" : undefined}>
      <h1
        aria-label="The Fabric Mane"
        className={`text-[2.9rem] sm:text-7xl ${onImage ? "text-white [text-shadow:0_2px_18px_rgb(0_0_0/0.45)]" : ""}`}
      >
        {BRAND_WORDS.map((w, i) => (
          <span key={w} aria-hidden className="brand-word mr-[0.24em]" style={{ "--w": i } as React.CSSProperties}>
            {w}
          </span>
        ))}
      </h1>
      <span aria-hidden className="brand-line mt-4 block h-[3px] w-24 bg-brand sm:w-36" />
      <p className={`mt-6 max-w-md text-lg ${onImage ? "text-white/90" : "text-muted"}`}>
        Lace, velvet, brocade, wool, silk and more. Find a fabric you like and enquire about it on WhatsApp.
      </p>
      <div className={`mt-7 flex flex-wrap gap-3 ${onImage ? "pointer-events-auto" : ""}`}>
        {!onImage && (
          <Link href="/fabrics/all" className="rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
            View fabrics
          </Link>
        )}
        {whatsapp && (
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={`rounded-full border-[1.5px] px-7 py-3 font-bold transition-colors hover:border-brand hover:text-brand ${onImage ? "border-white text-white" : "border-ink"}`}
          >
            Enquire on WhatsApp
          </a>
        )}
      </div>
    </div>
  );
}

async function Hero() {
  const looks = await attempt(() => getLooks());
  if (looks?.length) {
    return (
      <HeroCarousel looks={looks}>
        <HeroIntro onImage />
      </HeroCarousel>
    );
  }
  // No looks yet (or the database is down): the original intro beside the fabric slideshow
  return (
    <section className="wrap grid items-center gap-8 pt-8 sm:pt-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
      <HeroIntro />
      <HeroSlideshow />
    </section>
  );
}

export default function Home() {
  const whatsapp = contactLink();
  return (
    <>
      <Hero />

      <section aria-labelledby="browse-heading" className="wrap mt-16">
        <h2 id="browse-heading" className="mb-5 text-2xl sm:text-3xl">
          Browse by fabric
        </h2>
        <BrowseByCategory />
      </section>

      <DiscoverSection />
      <Testimonials />

      <section className="wrap mt-20" aria-labelledby="contact-heading">
        <div className="rounded-[14px] border-[1.5px] border-brand px-6 py-10 text-center sm:py-14">
          <h2 id="contact-heading" className="text-2xl sm:text-3xl">
            Found something you like?
          </h2>
          <p className="mx-auto mt-2 max-w-md text-muted">Open any fabric and send us its ID on WhatsApp for the details.</p>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark"
            >
              Chat on WhatsApp
            </a>
          )}
          <SocialLinks className="mt-6 justify-center" />
        </div>
      </section>
    </>
  );
}
