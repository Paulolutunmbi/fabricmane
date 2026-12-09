"use client";

import type { GiftOptionName } from "@/lib/gift/settings";

export const CHOOSE_GIFT_EVENT = "gift:choose";

/**
 * "Choose this gift" on a gift card: selects the option in the order form and scrolls to it. Without JavaScript it
 * is a plain link to the form.
 */
export function ChooseGiftButton({ name }: { name: GiftOptionName }) {
  return (
    <a
      href="#order"
      onClick={(e) => {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent<GiftOptionName>(CHOOSE_GIFT_EVENT, { detail: name }));
      }}
      className="mt-3 block rounded-full bg-brand px-4 py-2.5 text-center text-sm font-bold text-white transition-colors hover:bg-brand-dark"
    >
      Choose this gift<span className="sr-only">: {name}</span>
    </a>
  );
}
