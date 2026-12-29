/**
 * The text of what is in an order's boxes. Pure (tested); safe in browser and server code.
 *
 * Saved in orders, the Sheet ("Gift option") and the owner's email, always with the Signature number and exact name:
 *   all boxes the same ........ "Signature 1: Merino Premium Wool Ash Grey"             (the count is in "Quantity")
 *   different boxes ........... "Signature 1: Merino Premium Wool Ash Grey × 2; Signature 2: Premium Damask Ice Mint × 1"
 *   and several addresses ..... "Address 1: Signature 1: ... × 1; Address 2: Signature 2: ... × 1"   (for packing)
 * The ₦59K Gift the same way, with the gift's name and colour: "The Matriarch: Blush Pink", "The Celebrant".
 * Customers see the same text without "Signature 1: ".
 */
import { GIFT_CHOICES, giftChoice } from "./signature-options";

const TIMES = " × ";

/** `gifts`: the choice id of each box in order. `boxAddress`: the address number of each box in order. */
export function giftOptionText(gifts: string[], boxAddress: number[] = []): string {
  const labels = gifts.map((id) => giftChoice(id)?.label ?? id);
  if (new Set(labels).size <= 1) return labels[0] ?? "";
  const several = new Set(boxAddress).size > 1;
  const counts = new Map<string, number>();
  labels.forEach((label, i) => {
    const key = several ? `Address ${boxAddress[i] ?? 1}: ${label}` : label;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  const lines = [...counts].map(([key, n]) => `${key}${TIMES}${n}`);
  return (several ? lines.sort((a, b) => a.localeCompare(b, "en", { numeric: true })) : lines).join("; ");
}

/** What the customer reads: the same text without the internal Signature number. */
export const customerGiftText = (text: string): string => text.replace(/Signature \d+: /g, "");

/** "The Grace × 2", or the mixed text as it is (its counts are already in it). */
export const giftWithQuantity = (text: string, quantity: number): string => (text.includes(TIMES) ? text : `${text}${TIMES}${quantity}`);

/** Boxes per type id read back from a "Gift option" text (so the owner's edits in the Sheet count). Unknown text gives {}. */
export function unitsFromText(text: string, quantity: number): Record<string, number> {
  const parts = text.split(";").map((p) => p.trim()).filter(Boolean);
  const out: Record<string, number> = {};
  for (const part of parts) {
    const choice = GIFT_CHOICES.find((c) => part.toLowerCase().includes(c.label.toLowerCase()));
    if (!choice) continue;
    const m = /[×x]\s*(\d+)\s*$/.exec(part);
    const n = m ? Number(m[1]) : parts.length === 1 ? quantity : 1;
    if (Number.isFinite(n) && n > 0) out[choice.id] = (out[choice.id] ?? 0) + n;
  }
  return out;
}
