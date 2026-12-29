import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { ErrorState } from "@/components/ErrorState";
import { FabricCard } from "@/components/FabricCard";
import { PHOTO_FRAME, PHOTO_TILE } from "@/components/photoFrame";
import { GRID_CLASS, GridSkeleton, CardSkeleton } from "@/components/Skeletons";
import { attempt } from "@/lib/attempt";
import { getFabric, getRelatedFabrics } from "@/lib/fabrics";
import { formatPrice } from "@/lib/price";
import { enquiryLink, fabricUrl } from "@/lib/whatsapp";

type Props = { params: Promise<{ fabricId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { fabricId } = await params;
  const fabric = await attempt(() => getFabric(fabricId));
  if (fabric === undefined) return { title: "Fabric" };
  if (!fabric) return { title: "Fabric not found" };
  return { title: fabric.name ? `${fabric.name} (${fabric.fabricId})` : fabric.fabricId, openGraph: { images: [fabric.image.url] } };
}

async function Related({ category, categoryLabel, fabricId }: { category: string; categoryLabel: string; fabricId: string }) {
  const related = await attempt(() => getRelatedFabrics(category, fabricId, 4));
  if (!related?.length) return null; // optional section
  return (
    <section aria-labelledby="related-heading" className="wrap mt-16">
      <h2 id="related-heading" className="mb-5 text-2xl sm:text-3xl">
        More {categoryLabel.toLowerCase()}
      </h2>
      <div className={GRID_CLASS}>
        {related.map((f) => (
          <FabricCard key={f.fabricId} fabric={f} />
        ))}
      </div>
    </section>
  );
}

async function Detail({ params }: Props) {
  const { fabricId } = await params;
  const fabric = await attempt(() => getFabric(fabricId));
  if (fabric === undefined) {
    return (
      <div className="wrap pt-10">
        <ErrorState title="We could not load this fabric just now" />
      </div>
    );
  }
  if (!fabric) notFound();

  const enquiry = enquiryLink(fabric);
  return (
    <>
      <nav aria-label="Breadcrumb" className="wrap pt-4 text-sm text-muted sm:pt-6">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <li>
            <Link href="/fabrics/all" className="transition-colors hover:text-brand">
              Fabrics
            </Link>
          </li>
          {fabric.category && (
            <li className="flex items-center gap-2">
              <span aria-hidden>/</span>
              <Link href={`/fabrics/${fabric.category}`} className="transition-colors hover:text-brand">
                {fabric.categoryLabel}
              </Link>
            </li>
          )}
          <li className="flex items-center gap-2" aria-current="page">
            <span aria-hidden>/</span>
            <span className="text-ink">{fabric.fabricId}</span>
          </li>
        </ol>
      </nav>
      <article className="wrap grid gap-6 pt-4 sm:pt-6 lg:grid-cols-2 lg:gap-14">
        <div className={`aspect-[4/5] ${PHOTO_FRAME}`}>
          <div className={PHOTO_TILE}>
          <Image src={fabric.image.url} alt={fabric.name || fabric.fabricId} fill sizes="(min-width: 1024px) 560px, 100vw" loading="eager" fetchPriority="high" className="object-cover" />
          </div>
        </div>

        <div className="lg:pt-4">
          <p className="text-sm font-bold text-brand">{fabric.fabricId}</p>
          <h1 className="mt-1 text-3xl sm:text-4xl">{fabric.name || fabric.fabricId}</h1>
          <p className="mt-3 text-xl font-bold">{formatPrice(fabric.price, fabric.priceUnit)}</p>

          <dl className="mt-6 space-y-2 text-sm">
            {fabric.category && (
              <div className="flex gap-3">
                <dt className="w-20 text-muted">Type</dt>
                <dd>
                  <Link href={`/fabrics/${fabric.category}`} className="font-medium underline-offset-4 transition-colors hover:text-brand hover:underline">
                    {fabric.categoryLabel}
                  </Link>
                </dd>
              </div>
            )}
            {fabric.colors.length > 0 && (
              <div className="flex gap-3">
                <dt className="w-20 text-muted">Colours</dt>
                <dd>{fabric.colors.join(", ")}</dd>
              </div>
            )}
          </dl>

          {fabric.description && <p className="mt-6 max-w-prose text-muted">{fabric.description}</p>}

          <div className="mt-8 flex flex-wrap gap-3">
            {enquiry && (
              <a
                href={enquiry}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark"
              >
                Enquire on WhatsApp
              </a>
            )}
            <CopyLinkButton url={fabricUrl(fabric.fabricId)} />
          </div>
        </div>
      </article>

      <Suspense
        fallback={
          <div className="wrap mt-16">
            <GridSkeleton count={4} />
          </div>
        }
      >
        <Related category={fabric.category} categoryLabel={fabric.categoryLabel} fabricId={fabric.fabricId} />
      </Suspense>
    </>
  );
}

export default function FabricPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <div className="wrap grid gap-8 pt-6 sm:pt-10 lg:grid-cols-2 lg:gap-14" role="status" aria-label="Loading fabric">
          <div className="aspect-[4/5] animate-pulse rounded-[14px] bg-tile" />
          <div className="max-w-sm">
            <CardSkeleton />
          </div>
        </div>
      }
    >
      <Detail params={params} />
    </Suspense>
  );
}
