"use client";

import { useSyncExternalStore } from "react";
import type { DeliveryArea, GiftTierId } from "@/lib/gift/settings";
import { giftChoice } from "@/lib/gift/signature-options";

/**
 * What the customer has typed and chosen so far, shared by the order form and the fabric selection pages, so going to
 * a selection page and back (or reloading) loses nothing. Kept in this browser tab only (sessionStorage) and cleared
 * when the order is placed.
 */
export type Values = {
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  giftTier: GiftTierId | "";
  quantity: string;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  deliveryArea: DeliveryArea | "";
  state: string;
  country: string;
  preferredDeliveryDate: string;
  cardMessage: string;
  ambassadorCode: string;
};

/** One extra delivery address (addresses 2, 3, ...). */
export type Other = { recipientName: string; recipientPhone: string; deliveryAddress: string; deliveryArea: DeliveryArea | ""; state: string; country: string; preferredDeliveryDate: string };

export interface Draft {
  values: Values;
  /** The choice id of each box ("" = not chosen yet). May be longer than the quantity: read it with draftBoxes. */
  gifts: string[];
  /** The box a selection page is choosing for (0-based), or "all". */
  target: number | "all";
  sameAddress: boolean;
  boxAddr: number[];
  others: Other[];
}

const EMPTY_DRAFT: Draft = {
  values: {
    buyerName: "", buyerPhone: "", buyerEmail: "", giftTier: "", quantity: "1", recipientName: "", recipientPhone: "",
    deliveryAddress: "", deliveryArea: "", state: "", country: "", preferredDeliveryDate: "", cardMessage: "", ambassadorCode: "",
  },
  gifts: [],
  target: 0,
  sameAddress: true,
  boxAddr: [],
  others: [],
};

const KEY = "fabricmane:gift-order";
let current: Draft | null = null;
const listeners = new Set<() => void>();

function read(): Draft {
  if (current) return current;
  current = EMPTY_DRAFT;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Draft> | null;
    if (saved?.values) current = { ...EMPTY_DRAFT, ...saved, values: { ...EMPTY_DRAFT.values, ...saved.values } };
  } catch {
    /* no storage (private mode) or unreadable: start empty */
  }
  return current;
}

function write(next: Draft): void {
  current = next;
  try {
    if (next === EMPTY_DRAFT) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: the draft still lives in memory */
  }
  listeners.forEach((l) => l());
}

export const updateDraft = (change: (d: Draft) => Draft): void => write(change(read()));
export const clearDraft = (): void => write(EMPTY_DRAFT);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useDraft = (): Draft => useSyncExternalStore(subscribe, read, () => EMPTY_DRAFT);

/** The number of boxes in the draft (1 while the field is empty or invalid). */
export function draftQuantity(d: Draft): number {
  const n = Number(d.values.quantity);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** The choice of each box, "" where there is none yet or it belongs to the other gift. */
export function draftBoxes(d: Draft, tier: GiftTierId, quantity: number = draftQuantity(d)): string[] {
  return Array.from({ length: quantity }, (_, i) => (giftChoice(d.gifts[i] ?? "")?.tier === tier ? d.gifts[i] : ""));
}

/** Where a choice made from a card goes: the first box that has none yet, or box 1. */
export const nextBox = (d: Draft, tier: GiftTierId): number => Math.max(0, draftBoxes(d, tier).indexOf(""));
