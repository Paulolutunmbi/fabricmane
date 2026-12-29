import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { OrdersClosed, WhileOpen } from "@/components/gift/Deadline";
import { TypePicker } from "@/components/gift/TypePicker";
import { giftIsLive } from "@/lib/gift/live";
import { isGiftTierId } from "@/lib/gift/settings";
import { GIFT_FAMILIES, NO_COLOUR_GIFTS } from "@/lib/gift/signature-options";
import { giftViews } from "@/lib/gift/signature-view";
import { getStock } from "@/lib/gift/stock";

/** Selection page of one gift (/gift/59k/... or /gift/signature/...): every colour or pattern with its picture and exact name. */
type Props = { params: Promise<{ tier: string; slug: string }> };

export function generateStaticParams() {
  return GIFT_FAMILIES.map(({ tier, slug }) => ({ tier, slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tier, slug } = await params;
  const gift = GIFT_FAMILIES.find((f) => f.tier === tier && f.slug === slug);
  return { title: gift ? gift.name : "Not found", robots: { index: false } };
}

async function Picker({ params }: Props) {
  await connection(); // stock is read per visit, never baked into the page
  const { tier, slug } = await params;
  const views = isGiftTierId(tier) ? giftViews(tier) : [];
  const signature = views.find((s) => s.slug === slug);
  if (!signature) notFound();
  const heading = (
    <>
      <h1 className="mt-3 text-3xl sm:text-4xl">{signature.name}</h1>
      {signature.fabric && <p className="mt-1 font-medium">{signature.fabric}</p>}
    </>
  );
  const word = signature.tier === "59k" ? "colour" : "type";
  if (!(await giftIsLive())) return <>{heading}<OrdersClosed className="mt-4 text-xl" /></>;
  const stock = await getStock();
  return (
    <>
      {heading}
      <WhileOpen closed={<OrdersClosed className="mt-4 text-xl" />}>
        <p className="mt-2 text-muted">{signature.types.length > 1 ? `Choose your ${word}.` : `This gift comes in one ${word}.`}</p>
        <TypePicker
          key={slug}
          signature={signature}
          others={views.filter((s) => s.slug !== slug).map(({ path, name }) => ({ path, name }))}
          noColour={NO_COLOUR_GIFTS.filter((g) => g.tier === signature.tier).map(({ id, name }) => ({ id, name }))}
          types={stock?.types ?? null}
        />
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
