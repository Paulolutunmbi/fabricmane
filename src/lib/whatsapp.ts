/**
 * WhatsApp enquiry links. The number and site URL come from the environment (never hard-coded):
 * WHATSAPP_NUMBER is international format without "+". Server-side only.
 */
function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

function base(): string | null {
  const n = (process.env.WHATSAPP_NUMBER ?? "").replace(/\D/g, "");
  return n ? `https://wa.me/${n}` : null;
}

/** General contact link (header, footer). Null when WHATSAPP_NUMBER is not configured. */
export function contactLink(): string | null {
  const b = base();
  return b ? `${b}?text=${encodeURIComponent("Hi Fabricmane, I'd like to make an enquiry.")}` : null;
}

/** Enquiry for one fabric: includes its ID, name and permanent URL. Everything is URL-encoded. */
export function enquiryLink(fabric: { fabricId: string; name: string }): string | null {
  const b = base();
  if (!b) return null;
  const label = fabric.name ? `${fabric.fabricId} (${fabric.name})` : fabric.fabricId;
  const text = `Hi Fabricmane, I'm interested in fabric ${label}. Please share more details about this fabric.\n${siteUrl()}/f/${fabric.fabricId}`;
  return `${b}?text=${encodeURIComponent(text)}`;
}

/**
 * A wa.me link to any number with a pre-filled message. The number may be written with spaces or a plus sign; the
 * link uses digits only (wa.me rejects "+"). The message is URL-encoded. Used by the gift campaign's own number.
 */
export function waLink(number: string, text: string): string {
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

export function fabricUrl(fabricId: string): string {
  return `${siteUrl()}/f/${fabricId}`;
}

export const SOCIAL = { handle: "@thefabricmane", instagram: "https://www.instagram.com/thefabricmane", threads: "https://www.threads.net/@thefabricmane" };
