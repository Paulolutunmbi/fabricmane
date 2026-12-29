"use client";

import type { GiftTierId } from "@/lib/gift/settings";
import { draftBoxes, nextBox, updateDraft } from "./draft";

export const CHOOSE_GIFT_EVENT = "gift:choose";

/**
 * "Choose this gift" on the card of a gift without colours: puts it in the order form (the first box that has no gift
 * yet) and scrolls to it. Without JavaScript it is a plain link to the form.
 */
export function ChooseGiftButton({ id, tier, name }: { id: string; tier: GiftTierId; name: string }) {
  return (
    <a
      href="#order"
      onClick={(e) => {
        e.preventDefault();
        updateDraft((d) => {
          const box = nextBox(d, tier);
          return { ...d, gifts: draftBoxes(d, tier).map((g, i) => (i === box ? id : g)), values: { ...d.values, giftTier: tier } };
        });
        window.dispatchEvent(new Event(CHOOSE_GIFT_EVENT));
      }}
      className="mt-3 block rounded-full bg-brand px-4 py-2.5 text-center text-sm font-bold text-white transition-colors hover:bg-brand-dark"
    >
      Choose this gift<span className="sr-only">: {name}</span>
    </a>
  );
}
