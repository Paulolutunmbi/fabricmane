import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { OrdersClosed, WhileOpen } from "@/components/gift/Deadline";
import { TypePicker } from "@/components/gift/TypePicker";
import { giftIsLive } from "@/lib/gift/live";
import { signatureBySlug, SIGNATURES } from "@/lib/gift/signature-options";
import { signatureViews } from "@/lib/gift/signature-view";
import { getStock } from "@/lib/gift/stock";

/** Selection page of one Signature: every colour or pattern with its picture and exact name. */
type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return SIGNATURES.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const signature = signatureBySlug((await params).slug);
  return { title: signature ? signature.name : "Not found", robots: { index: false } };
}

async function Picker({ params }: Props) {
  await connection(); // stock is read per visit, never baked into the page
  const { slug } = await params;
  const views = signatureViews();
  const signature = views.find((s) => s.slug === slug);
  if (!signature) notFound();
  const heading = <h1 className="mt-3 text-3xl sm:text-4xl">{signature.name}</h1>;
  if (!(await giftIsLive())) return <>{heading}<OrdersClosed className="mt-4 text-xl" /></>;
  const stock = await getStock();
  return (
    <>
      {heading}
      <WhileOpen closed={<OrdersClosed className="mt-4 text-xl" />}>
        <p className="mt-2 text-muted">{signature.types.length > 1 ? "Choose your type." : "This gift comes in one type."}</p>
        <TypePicker key={slug} signature={signature} others={views.filter((s) => s.slug !== slug).map(({ slug, name }) => ({ slug, name }))} types={stock?.types ?? null} />
      </WhileOpen>
    </>
  );
}

export default function SignaturePage({ params }: Props) {
  return (
    <div className="wrap max-w-4xl pt-6 sm:pt-10">
      <Link href="/gift" className="text-sm font-bold text-brand underline-offset-4 hover:underline">← Back to the gifts</Link>
      <Suspense fallback={<div role="status" aria-label="Loading" className="mt-4 h-96 animate-pulse rounded-[14px] bg-tile" />}>
        <Picker params={params} />
      </Suspense>
    </div>
  );
}
