"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SignatureView } from "@/lib/gift/signature-view";
import type { Stock } from "@/lib/gift/stock-rules";
import { StockNote } from "./StockNote";
import { draftQuantity, updateDraft, useDraft } from "./draft";

/** Every colour or pattern of one Signature. The choice is put in the order draft, then the customer is back at the form. */
export function TypePicker({ signature, others, types }: { signature: SignatureView; others: { slug: string; name: string }[]; types: Stock["types"] | null }) {
  const router = useRouter();
  const draft = useDraft();
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const quantity = draftQuantity(draft);
  const target = draft.target === "all" ? "all" : Math.min(draft.target, quantity - 1);
  const leftOf = (id: string) => (types ? (types[id] ?? 0) : undefined);
  const available = (id: string) => leftOf(id) !== 0;
  // Preselected: what this box already has, or the only type there is.
  const before = draft.gifts[target === "all" ? 0 : target];
  const preset = signature.types.find((t) => t.id === before)?.id ?? (signature.types.length === 1 ? signature.types[0].id : "");
  const wanted = picked ?? preset;
  const selected = wanted && available(wanted) ? wanted : "";

  function confirm() {
    if (!selected) return setMessage("Choose your type first.");
    const boxes = Array.from({ length: quantity }, (_, i) => (target === "all" || target === i ? selected : (draft.gifts[i] ?? "")));
    const left = leftOf(selected);
    const want = boxes.filter((g) => g === selected).length;
    if (left !== undefined && want > left) {
      return setMessage(`Only ${left} left of ${signature.types.find((t) => t.id === selected)?.name}. Please choose another for the other ${want - left === 1 ? "box" : "boxes"}.`);
    }
    updateDraft((d) => ({ ...d, gifts: boxes, values: { ...d.values, giftTier: "signature", giftOption: "" } }));
    setPicked(null);
    setMessage("");
    router.push("/gift#order");
  }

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
        <legend className="sr-only">{signature.name}: choose your type</legend>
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
              <span className="relative block aspect-[4/5] overflow-hidden rounded-[14px] bg-tile group-has-[:checked]:outline-[3px] group-has-[:checked]:outline-offset-2 group-has-[:checked]:outline-brand group-has-[:focus-visible]:outline-[3px] group-has-[:focus-visible]:outline-offset-2 group-has-[:focus-visible]:outline-ink group-has-[:disabled]:opacity-50">
                {t.photo && <Image src={t.photo} alt="" fill sizes="(min-width: 1024px) 380px, 50vw" loading={i < 4 ? "eager" : "lazy"} className="object-cover" />}
                <span aria-hidden className="absolute top-2 right-2 hidden h-8 w-8 items-center justify-center rounded-full bg-brand font-bold text-white group-has-[:checked]:flex">✓</span>
              </span>
              <span className="mt-2.5 block leading-snug font-bold">{t.name}</span>
              <StockNote left={leftOf(t.id)} className="block text-sm" />
            </label>
          ))}
        </div>
      </fieldset>

      <nav aria-label="Other Signature fabrics" className="mt-10">
        <p className="font-bold">Other Signature fabrics</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {others.map((o) => (
            <li key={o.slug}>
              <Link href={`/gift/signature/${o.slug}`} className="block rounded-full border-[1.5px] border-line px-4 py-2 text-sm font-medium transition-colors hover:border-ink">{o.name}</Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3">
        <div className="wrap max-w-2xl">
          <p role="alert" className="mb-2 text-center text-sm font-bold text-brand-dark empty:hidden">{message}</p>
          <button type="button" onClick={confirm} className="w-full rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
            Use this type
          </button>
        </div>
      </div>
    </div>
  );
}
