/**
 * The one mail module. Server-side only. Two providers, chosen from the environment:
 *   1. Resend, when RESEND_API_KEY and a VERIFIED sender GIFT_FROM_EMAIL are set (an address ending in @resend.dev is
 *      the shared test sender: it can only reach the Resend account owner, so it does not count as verified);
 *   2. Gmail SMTP through nodemailer, when GMAIL_USER and GMAIL_APP_PASSWORD are set (no domain needed).
 * Reply-To is the campaign contact (GIFT_REPLY_TO, else the first GIFT_NOTIFY_EMAIL, else GMAIL_USER).
 * sendMail never throws: it returns { ok: false, error } and the caller stores the error on the order.
 */
import nodemailer from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type MailResult = { ok: true; provider: "resend" | "gmail" } | { ok: false; error: string };

const env = (k: string) => (process.env[k] ?? "").trim();

export function mailProvider(): "resend" | "gmail" | null {
  const from = env("GIFT_FROM_EMAIL");
  if (env("RESEND_API_KEY") && from && !/@resend\.dev>?$/i.test(from)) return "resend";
  if (env("GMAIL_USER") && env("GMAIL_APP_PASSWORD")) return "gmail";
  return null;
}

export function replyToAddress(): string {
  return env("GIFT_REPLY_TO") || env("GIFT_NOTIFY_EMAIL").split(",")[0]?.trim() || env("GMAIL_USER");
}

const BRAND = "The Fabric Mane";

export async function sendMail(mail: Mail): Promise<MailResult> {
  const provider = mailProvider();
  const replyTo = replyToAddress() || undefined;
  try {
    if (provider === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env("GIFT_FROM_EMAIL"), to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html, reply_to: replyTo }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, error: `Resend ${res.status}` };
      return { ok: true, provider };
    }
    if (provider === "gmail") {
      const transport = nodemailer.createTransport({ service: "gmail", auth: { user: env("GMAIL_USER"), pass: env("GMAIL_APP_PASSWORD") }, connectionTimeout: 10_000, socketTimeout: 15_000 });
      await transport.sendMail({ from: `"${BRAND}" <${env("GMAIL_USER")}>`, to: mail.to, replyTo, subject: mail.subject, text: mail.text, html: mail.html });
      return { ok: true, provider };
    }
    return { ok: false, error: "No mail provider configured (set GMAIL_USER and GMAIL_APP_PASSWORD, or RESEND_API_KEY and a verified GIFT_FROM_EMAIL)" };
  } catch (err) {
    return { ok: false, error: (err instanceof Error ? err.message : "mail error").slice(0, 200) };
  }
}
