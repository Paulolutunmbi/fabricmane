import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { BREVO_URL, emailEnabled, sendMail } from "./mail";
import { beforeEmailsStart, sendOrderEmail, whatsappToBuyer } from "./customer-emails";
import { GiftOrder } from "./GiftOrder";

const KEYS = ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "BREVO_SENDER_NAME", "GIFT_EMAIL_REPLY_TO", "GIFT_TEST_MODE", "GIFT_TEST_EMAIL_TO", "GIFT_EMAILS_START_AT", "MONGODB_URI"];
const saved: Record<string, string | undefined> = {};
type FetchCall = { url: string; init: RequestInit };
let calls: FetchCall[] = [];

function mockFetch(status: number, body: unknown = { messageId: "<m1@brevo>" }) {
  calls = [];
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  });
}

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  for (const k of KEYS) delete process.env[k];
  process.env.BREVO_API_KEY = "xkeysib-test";
  process.env.BREVO_SENDER_EMAIL = "gifts@fabricmane.com";
  process.env.BREVO_SENDER_NAME = "The Fabric Mane";
  process.env.GIFT_EMAIL_REPLY_TO = "hello@fabricmane.com";
});
afterEach(() => {
  mock.restoreAll();
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("mail: Brevo HTTP API", () => {
  it("emailEnabled needs both BREVO_API_KEY and BREVO_SENDER_EMAIL", () => {
    assert.equal(emailEnabled(), true);
    delete process.env.BREVO_SENDER_EMAIL;
    assert.equal(emailEnabled(), false);
    process.env.BREVO_SENDER_EMAIL = "gifts@fabricmane.com";
    delete process.env.BREVO_API_KEY;
    assert.equal(emailEnabled(), false);
  });

  it("posts to Brevo with the api-key header, sender, replyTo and both bodies", async () => {
    mockFetch(201);
    const r = await sendMail({ to: "ada@example.com", subject: "Hi", text: "plain", html: "<p>html</p>" });
    assert.deepEqual(r, { ok: true, provider: "brevo", messageId: "<m1@brevo>" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, BREVO_URL);
    assert.equal(calls[0].init.method, "POST");
    assert.equal((calls[0].init.headers as Record<string, string>)["api-key"], "xkeysib-test");
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
      sender: { email: "gifts@fabricmane.com", name: "The Fabric Mane" },
      to: [{ email: "ada@example.com" }],
      replyTo: { email: "hello@fabricmane.com" },
      subject: "Hi",
      textContent: "plain",
      htmlContent: "<p>html</p>",
    });
  });

  it("a Brevo error is returned, never thrown", async () => {
    mockFetch(401, { message: "Key not found" });
    assert.deepEqual(await sendMail({ to: "a@b.co", subject: "s", text: "t" }), { ok: false, error: "Brevo 401" });
  });

  it("with email off nothing is fetched", async () => {
    mockFetch(201);
    delete process.env.BREVO_API_KEY;
    const r = await sendMail({ to: "a@b.co", subject: "s", text: "t" });
    assert.equal(r.ok, false);
    assert.equal(calls.length, 0);
  });
});

describe("sendOrderEmail with a mocked Brevo and database", () => {
  const order = {
    _id: "o1", ref: "GIFT-0999", isTest: false, buyerName: "Ada Obi", buyerEmail: "ada@example.com", buyerPhone: "+2348012345678",
    giftTier: "59k", giftOption: "The Grace", quantity: 1, total: 59_000, quoteNeeded: false, paymentStatus: "Awaiting payment",
    createdAt: new Date("2026-12-10T10:00:00Z"), deliveryArea: "lagos", state: "Lagos", preferredDeliveryDate: "2026-12-20",
    confirmationEmailSentAt: null as Date | null, emailError: null,
  };
  let updates: Record<string, unknown>[] = [];

  function mockDb() {
    process.env.MONGODB_URI = "mongodb://test.invalid/x";
    (globalThis as { mongooseConn?: Promise<typeof mongoose> }).mongooseConn = Promise.resolve(mongoose);
    updates = [];
    const lean = <T,>(v: T) => ({ lean: async () => v });
    mock.method(GiftOrder, "findById", () => lean({ ...order }));
    mock.method(GiftOrder, "findOneAndUpdate", (_f: unknown, u: { $set: Record<string, unknown> }) => lean({ ...order, ...u.$set }));
    mock.method(GiftOrder, "updateOne", async (_f: unknown, u: { $set: Record<string, unknown> }) => {
      updates.push(u.$set);
      return { acknowledged: true };
    });
  }

  it("a failed send resets the sent-at field and stores the error", async () => {
    mockDb();
    mockFetch(500);
    assert.equal(await sendOrderEmail("o1", "confirmation"), "failed");
    assert.equal(calls.length, 1);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].confirmationEmailSentAt, null);
    assert.match(String(updates[0].emailError), /confirmation: Brevo 500/);
  });

  it("email off: skipped before anything is stamped or fetched", async () => {
    mockDb();
    mockFetch(201);
    delete process.env.BREVO_SENDER_EMAIL;
    assert.equal(await sendOrderEmail("o1", "reminder"), "skipped");
    assert.equal(calls.length, 0);
    assert.equal((GiftOrder.findOneAndUpdate as unknown as { mock: { callCount(): number } }).mock.callCount(), 0);
  });

  it("emailsStartAt: orders placed before the cut-off get no email", async () => {
    mockDb();
    mockFetch(201);
    process.env.GIFT_EMAILS_START_AT = "2026-12-12T00:00:00+01:00";
    assert.equal(await sendOrderEmail("o1", "received"), "skipped");
    assert.equal(calls.length, 0);
    assert.equal(beforeEmailsStart(new Date("2026-12-13T00:00:00Z"), new Date("2026-12-12T00:00:00Z")), false);
    process.env.GIFT_EMAILS_START_AT = "not a date";
    assert.equal(await sendOrderEmail("o1", "received"), "skipped", "an unreadable cut-off blocks email");
  });

  it("test mode sends only to GIFT_TEST_EMAIL_TO", async () => {
    mockDb();
    mockFetch(201);
    process.env.GIFT_TEST_MODE = "1";
    process.env.GIFT_TEST_EMAIL_TO = "tester@example.com";
    mock.method(GiftOrder, "findById", () => ({ lean: async () => ({ ...order, isTest: true }) }));
    assert.equal(await sendOrderEmail("o1", "received"), "sent");
    assert.deepEqual(JSON.parse(String(calls[0].init.body)).to, [{ email: "tester@example.com" }]);
  });
});

describe("WhatsApp fallback while email is off", () => {
  it("opens a chat with the buyer, prefilled with the email's words", () => {
    const o = { ref: "GIFT-0999", isTest: false, buyerName: "Ada", buyerEmail: "a@b.co", giftTier: "59k", giftOption: "The Grace", quantity: 1, total: 59_000, quoteNeeded: false, createdAt: new Date("2026-12-10T10:00:00Z"), deliveryDates: ["2026-12-20"], deliveryArea: "lagos" } as Parameters<typeof whatsappToBuyer>[2];
    const link = whatsappToBuyer("0801 234 5678", "reminder", o)!;
    assert.match(link, /^https:\/\/wa\.me\/2348012345678\?text=/);
    assert.ok(decodeURIComponent(link.split("text=")[1]).includes("GIFT-0999"));
    assert.equal(whatsappToBuyer("12", "reminder", o), null);
  });
});
