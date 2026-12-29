"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import type { SignatureView } from "@/lib/gift/signature-view";
import type { Stock } from "@/lib/gift/stock-rules";
import { GiftFrame } from "./GiftFrame";
import { StockNote } from "./StockNote";
import { draftBoxes, draftQuantity, updateDraft, useDraft } from "./draft";

/** Every colour or pattern of one gift (`noColour`: the gifts of the same tier that are chosen directly). The choice is put in the order draft, then the customer is back at the form. */
export function TypePicker({ signature, others, noColour, types }: { signature: SignatureView; others: { path: string; name: string }[]; noColour: { id: string; name: string }[]; types: Stock["types"] | null }) {
  const router = useRouter();
  const draft = useDraft();
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  // Next.js keeps this page alive when the customer leaves it: a tap that was never confirmed is forgotten, so on return
  // the red one is always the choice in the order.
  useLayoutEffect(() => () => setPicked(null), []);

  const quantity = draftQuantity(draft);
  const target = draft.target === "all" ? "all" : Math.min(draft.target, quantity - 1);
  const leftOf = (id: string) => (types ? (types[id] ?? 0) : undefined);
  const available = (id: string) => leftOf(id) !== 0;
  // Preselected: what this box already has, or the only type there is.
  const { tier } = signature;
  const word = tier === "59k" ? "colour" : "type";
  const current = draftBoxes(draft, tier);
  const before = current[target === "all" ? 0 : target];
  const preset = signature.types.find((t) => t.id === before)?.id ?? (signature.types.length === 1 ? signature.types[0].id : "");
  const wanted = picked ?? preset;
  const selected = wanted && available(wanted) ? wanted : "";

  function choose(id: string) {
    updateDraft((d) => ({ ...d, gifts: current.map((g, i) => (target === "all" || target === i ? id : g)), values: { ...d.values, giftTier: tier } }));
    setPicked(null);
    setMessage("");
    router.push("/gift#order");
  }

  function confirm() {
    if (!selected) return setMessage(`Choose your ${word} first.`);
    const boxes = current.map((g, i) => (target === "all" || target === i ? selected : g));
    const left = leftOf(selected);
    const want = boxes.filter((g) => g === selected).length;
    if (left !== undefined && want > left) {
      return setMessage(`Only ${left} left of ${signature.types.find((t) => t.id === selected)?.name}. Please choose another for the other ${want - left === 1 ? "box" : "boxes"}.`);
    }
    choose(selected);
  }

  const pill = "block rounded-full border-[1.5px] border-line px-4 py-2 text-sm font-medium transition-colors hover:border-ink";
  // Every picture gets the space the tallest one needs with its border (at most 4:5), so names line up and little is left empty.
  const space = Math.max(4 / 5, 0.9 * Math.min(...signature.types.map((t) => t.ratio)));
  return (
    <div className="pb-28">
      {quantity > 1 && (
        <div className="mt-5 max-w-xs">
          <label htmlFor="picker-box" className="block font-bold">Choosing for</label>
          <select
            id="picker-box"
            value={String(target)}
            onChange={(e) => {
              const v = e.target.value;
              updateDraft((d) => ({ ...d, target: v === "all" ? "all" : Number(v) }));
              setPicked(null);
              setMessage("");
            }}
            className="mt-1.5 block w-full rounded-xl border-[1.5px] border-line bg-white px-3.5 py-3 text-base"
          >
            {Array.from({ length: quantity }, (_, i) => (
              <option key={i} value={i}>Box {i + 1}</option>
            ))}
            <option value="all">All {quantity} boxes</option>
          </select>
        </div>
      )}
      <fieldset className="mt-6">
        <legend className="sr-only">{signature.name}: choose your {word}</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-3">
          {signature.types.map((t, i) => (
            <label key={t.id} className="group relative block cursor-pointer has-[:disabled]:cursor-not-allowed">
              <input
                type="radio"
                name="signature-type"
                value={t.id}
                checked={selected === t.id}
                disabled={!available(t.id)}
                onChange={() => {
                  setPicked(t.id);
                  setMessage("");
                }}
                className="sr-only"
              />
              <span className="relative block group-has-[:disabled]:opacity-50" style={{ aspectRatio: space }}>
                {t.photo && (
                  <GiftFrame
                    src={t.photo}
                    ratio={t.ratio}
                    sizes="(min-width: 1024px) 380px, 50vw"
                    eager={i < 4}
                    className="h-full w-full"
                    lineClassName="border-ink group-has-[:checked]:border-brand"
                    frameClassName="group-has-[:focus-visible]:outline-[3px] group-has-[:focus-visible]:outline-offset-2 group-has-[:focus-visible]:outline-ink"
                  >
                    <span aria-hidden className="absolute top-1.5 right-1.5 hidden rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-white group-has-[:checked]:block">✓ Selected</span>
                  </GiftFrame>
                )}
              </span>
              <span className="mt-2.5 block leading-snug font-bold">{t.name}</span>
              <StockNote left={leftOf(t.id)} className="block text-sm" />
            </label>
          ))}
        </div>
      </fieldset>

      <nav aria-label={tier === "59k" ? "Other ₦59K gifts" : "Other Signature fabrics"} className="mt-10">
        <p className="font-bold">{tier === "59k" ? "Other ₦59K gifts" : "Other Signature fabrics"}</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {others.map((o) => (
            <li key={o.path}>
              <Link href={o.path} className={pill}>{o.name}</Link>
            </li>
          ))}
          {noColour.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => choose(g.id)} className={pill}>Use {g.name}</button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3">
        <div className="wrap max-w-2xl">
          <p role="alert" className="mb-2 text-center text-sm font-bold text-brand-dark empty:hidden">{message}</p>
          <button type="button" onClick={confirm} className="w-full rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
            Use this {word}
          </button>
        </div>
      </div>
    </div>
  );
}
