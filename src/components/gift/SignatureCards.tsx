"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SignatureView } from "@/lib/gift/signature-view";
import type { Stock } from "@/lib/gift/stock-rules";
import { Frame, GiftFrame } from "./GiftFrame";
import { GIFT_NAME } from "./giftName";
import { StockNote } from "./StockNote";
import { nextBox, updateDraft } from "./draft";

/**
 * The cards of one gift tier. Each opens a pop-up with that gift's pictures and videos, then its selection page.
 * `details`: extra lines under a card's name, by slug. `order` and `others`: the display order by slug, and the cards in
 * it that have no colours and so no pop-up.
 */
export function SignatureCards({
  signatures,
  types,
  details = {},
  order = signatures.map((s) => s.slug),
  others = {},
}: {
  signatures: SignatureView[];
  types: Stock["types"] | null;
  details?: Record<string, React.ReactNode>;
  order?: string[];
  others?: Record<string, React.ReactNode>;
}) {
  const [open, setOpen] = useState<SignatureView | null>(null);
  // Next.js keeps this page alive when the customer goes to a selection page: close the pop-up (and stop its video).
  useLayoutEffect(() => () => setOpen(null), []);
  const leftOf = (s: SignatureView) => (types ? s.types.reduce((n, t) => n + (types[t.id] ?? 0), 0) : undefined);
  return (
    <>
      <ul className={`mt-5 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 ${order.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}>
        {order.map((slug) => {
          const s = signatures.find((x) => x.slug === slug);
          if (!s) return <li key={slug} className="flex flex-col">{others[slug]}</li>;
          return (
            <li key={slug} className="group relative flex flex-col">
              <div className="aspect-[4/5] w-full">
                {s.types[0].photo && <GiftFrame src={s.types[0].photo} ratio={s.types[0].ratio} sizes="(min-width: 1024px) 280px, 50vw" className="h-full w-full" />}
              </div>
              <h4 className={GIFT_NAME}>{s.name}</h4>
              {s.fabric && <p className="text-sm font-medium">{s.fabric}</p>}
              <div className="flex-1">{details[slug]}</div>
              <StockNote left={leftOf(s)} className="mt-1 block text-sm" />
              {/* The button's ::after covers the card, so a tap anywhere on it opens the pop-up. */}
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setOpen(s)}
                className="mt-3 block w-full rounded-full border-[1.5px] border-brand px-4 py-2.5 text-center text-sm font-bold text-brand transition-colors group-hover:bg-brand group-hover:text-white after:absolute after:inset-0"
              >
                View this gift<span className="sr-only">: {s.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && <SignatureDialog signature={open} types={types} onClose={() => setOpen(null)} />}
    </>
  );
}

function SignatureDialog({ signature: s, types, onClose }: { signature: SignatureView; types: Stock["types"] | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = "hidden"; // the page behind does not scroll
    return () => {
      document.documentElement.style.overflow = overflow;
      dialog?.close();
    };
  }, []);

  /** From a card, the choice goes to the first box that has none yet. */
  const prepare = () => updateDraft((d) => ({ ...d, target: nextBox(d, s.tier) }));

  const soldOut = types !== null && s.types.every((t) => (types[t.id] ?? 0) === 0);
  // Landscape media take the pop-up's width, the rest its height.
  const slot = (ratio: number) => `shrink-0 snap-center self-center ${ratio > 1.2 ? "w-[min(100%,34rem)]" : "h-[min(46dvh,26rem)] max-w-full"}`;
  const video = { portrait: 9 / 16, landscape: 16 / 9 };
  return (
    <dialog
      ref={ref}
      aria-labelledby="signature-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto max-h-[92dvh] w-[min(100%-1.5rem,44rem)] overflow-hidden rounded-[18px] bg-white p-0 text-ink"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6">
          <div>
            <h2 id="signature-title" className="text-2xl">{s.name}</h2>
            {s.fabric && <p className="text-sm font-medium">{s.fabric}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl hover:bg-tile">
            <span aria-hidden>×</span>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {/* The video element exists only while the pop-up is open: nothing loads before, and closing stops it. */}
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6" tabIndex={0} role="group" aria-label={`${s.name}: video and pictures`}>
            {s.videos.map((v) => (
              <div key={v.src} className={slot(video[v.shape])} style={{ aspectRatio: video[v.shape] }}>
                <Frame ratio={video[v.shape]} className="h-full w-full">
                <video src={v.src} poster={v.poster} muted playsInline controls preload="metadata" aria-label={`Video of ${s.name}`} className="absolute inset-0 h-full w-full object-contain" />
                </Frame>
              </div>
            ))}
            {s.images.map((i) => (
              <div key={i.url} className={slot(i.ratio)} style={{ aspectRatio: i.ratio }}>
                <GiftFrame src={i.url} ratio={i.ratio} alt={i.alt} sizes="320px" className="h-full w-full" />
              </div>
            ))}
            {s.types.map((t) => t.photo && (
              <div key={t.id} className={slot(t.ratio)} style={{ aspectRatio: t.ratio }}>
                <GiftFrame src={t.photo} ratio={t.ratio} alt={t.name} sizes={t.ratio > 1.2 ? "(min-width: 640px) 544px, 100vw" : "(min-width: 640px) 416px, 100vw"} className="h-full w-full" />
              </div>
            ))}
          </div>
          <ul className="mt-3 divide-y divide-line">
            {s.types.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="font-medium">{t.name}</span>
                <StockNote left={types ? (types[t.id] ?? 0) : undefined} className="shrink-0 text-sm" />
              </li>
            ))}
          </ul>
        </div>
        <div className="border-t border-line p-4 sm:px-6">
          {soldOut ? (
            <p className="rounded-full bg-tile px-7 py-3 text-center font-bold text-muted">Sold out</p>
          ) : (
            <Link href={s.path} onClick={prepare} className="block rounded-full bg-brand px-7 py-3 text-center font-bold text-white transition-colors hover:bg-brand-dark">
              Choose your {s.tier === "59k" ? "colour" : "type"}
            </Link>
          )}
        </div>
      </div>
    </dialog>
  );
}
