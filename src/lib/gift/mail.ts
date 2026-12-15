/**
 * The one mail module. Server-side only. Brevo's transactional email HTTP API, called with fetch (no SDK, no SMTP):
 *   POST https://api.brevo.com/v3/smtp/email, header "api-key: BREVO_API_KEY".
 * Sender: BREVO_SENDER_EMAIL (a sender verified in Brevo) and BREVO_SENDER_NAME (default "The Fabric Mane").
 * Reply-To: GIFT_EMAIL_REPLY_TO (left out when empty).
 * Email is ON only when BREVO_API_KEY and BREVO_SENDER_EMAIL are both set (emailEnabled). When it is off nothing is sent,
 * the admin page shows WhatsApp buttons instead, and orders still expire on time.
 * sendMail never throws: it returns { ok: false, error } and the caller stores the error on the order.
 */
export interface Mail {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
}

export type MailResult = { ok: true; provider: "brevo"; messageId: string | null } | { ok: false; error: string };

export const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const env = (k: string) => (process.env[k] ?? "").trim();

export function emailEnabled(): boolean {
  return Boolean(env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL"));
}

export function replyToAddress(): string {
  return env("GIFT_EMAIL_REPLY_TO");
}

export async function sendMail(mail: Mail): Promise<MailResult> {
  if (!emailEnabled()) return { ok: false, error: "Email is off (set BREVO_API_KEY and BREVO_SENDER_EMAIL)" };
  const to = (Array.isArray(mail.to) ? mail.to : [mail.to]).map((email) => ({ email }));
  const replyTo = replyToAddress();
  try {
    const res = await fetch(BREVO_URL, {
      method: "POST",
      headers: { "api-key": env("BREVO_API_KEY"), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { email: env("BREVO_SENDER_EMAIL"), name: env("BREVO_SENDER_NAME") || "The Fabric Mane" },
        to,
        ...(replyTo ? { replyTo: { email: replyTo } } : {}),
        subject: mail.subject,
        textContent: mail.text,
        ...(mail.html ? { htmlContent: mail.html } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ok: false, error: `Brevo ${res.status}` };
    const data = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { ok: true, provider: "brevo", messageId: data.messageId ?? null };
  } catch (err) {
    return { ok: false, error: (err instanceof Error ? err.message : "mail error").slice(0, 200) };
  }
}
