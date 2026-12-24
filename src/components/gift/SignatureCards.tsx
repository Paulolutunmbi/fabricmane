"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SignatureView } from "@/lib/gift/signature-view";
import type { Stock } from "@/lib/gift/stock-rules";
import { StockNote } from "./StockNote";
import { draftQuantity, updateDraft } from "./draft";

/** The Signature Gift's cards. Each opens a pop-up with that Signature's pictures and video, then its selection page. */
export function SignatureCards({ signatures, types }: { signatures: SignatureView[]; types: Stock["types"] | null }) {
  const [open, setOpen] = useState<SignatureView | null>(null);
  // Next.js keeps this page alive when the customer goes to a selection page: close the pop-up (and stop its video).
  useLayoutEffect(() => () => setOpen(null), []);
  const leftOf = (s: SignatureView) => (types ? s.types.reduce((n, t) => n + (types[t.id] ?? 0), 0) : undefined);
  return (
    <>
      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-5">
        {signatures.map((s) => (
          <li key={s.slug} className="flex">
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen(s)} className="group flex w-full flex-col text-left">
              <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-[14px] bg-tile">
                {s.types[0].photo && (
                  <Image src={s.types[0].photo} alt="" fill sizes="(min-width: 1024px) 220px, 50vw" className="object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                )}
              </span>
              <span className="mt-3 block flex-1 text-lg leading-snug font-extrabold tracking-tight">{s.name}</span>
              <StockNote left={leftOf(s)} className="mt-1 block text-sm" />
              <span className="mt-3 block w-full rounded-full border-[1.5px] border-brand px-4 py-2.5 text-center text-sm font-bold text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                View this gift
              </span>
            </button>
          </li>
        ))}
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
  const prepare = () =>
    updateDraft((d) => {
      const boxes = Array.from({ length: draftQuantity(d) }, (_, i) => d.gifts[i] ?? "");
      return { ...d, target: Math.max(0, boxes.indexOf("")) };
    });

  const soldOut = types !== null && s.types.every((t) => (types[t.id] ?? 0) === 0);
  const frame = "relative shrink-0 snap-center overflow-hidden rounded-[14px] bg-tile";
  return (
    <dialog
      ref={ref}
      aria-labelledby="signature-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto max-h-[92dvh] w-[min(100%-1.5rem,44rem)] overflow-hidden rounded-[18px] bg-white p-0 text-ink backdrop:bg-black/60"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6">
          <h2 id="signature-title" className="text-2xl">{s.name}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl hover:bg-tile">
            <span aria-hidden>×</span>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {/* The video element exists only while the pop-up is open: nothing loads before, and closing stops it. */}
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6" tabIndex={0} role="group" aria-label={`${s.name}: video and pictures`}>
            {s.video && (
              <div className={`${frame} ${s.video.shape === "portrait" ? "aspect-[9/16] h-[min(46dvh,26rem)]" : "aspect-video w-[min(100%,34rem)] self-center"}`}>
                <video src={s.video.src} poster={s.video.poster} muted playsInline controls preload="metadata" aria-label={`Video of ${s.name}`} className="h-full w-full object-contain" />
              </div>
            )}
            {s.images.map((i) => (
              <div key={i.url} className={`${frame} aspect-[3/4] h-[min(46dvh,26rem)]`}>
                <Image src={i.url} alt={i.alt} fill sizes="320px" className="object-cover" />
              </div>
            ))}
            {s.types.map((t) =>
              t.photo ? (
                <div key={t.id} className={`${frame} aspect-[3/4] h-[min(46dvh,26rem)]`}>
                  <Image src={t.photo} alt={t.name} fill sizes="320px" className="object-cover" />
                </div>
              ) : null,
            )}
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
            <Link href={`/gift/signature/${s.slug}`} onClick={prepare} className="block rounded-full bg-brand px-7 py-3 text-center font-bold text-white transition-colors hover:bg-brand-dark">
              Choose your type
            </Link>
          )}
        </div>
      </div>
    </dialog>
  );
}
