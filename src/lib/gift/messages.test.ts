/** Run: npm run test:gift */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { confirmationWhatsApp, corporateEnquiryLink } from "./messages";
import { checkFormStart, hashIp, signFormStart } from "./spam";
import { waLink } from "../whatsapp";

process.env.GIFT_SECRET = "test-secret-for-node-test-only";

const decode = (href: string) => decodeURIComponent(href.split("?text=")[1]);

describe("WhatsApp messages", () => {
  it("wa.me links use digits only, no plus sign", () => {
    assert.equal(waLink("+234 813 047 3996", "Hi & bye"), "https://wa.me/2348130473996?text=Hi%20%26%20bye");
  });

  it("normal order", () => {
    const r = confirmationWhatsApp({ ref: "GIFT-0001", quantity: 1, total: 59_000, corporate: false, deliveryArea: "lagos", country: "" });
    assert.equal(r.label, "Send proof of payment on WhatsApp");
    assert.equal(r.text, "Hi Fabricmane, I've paid for order GIFT-0001 — ₦59,000.");
    assert.ok(r.href.startsWith("https://wa.me/2348130473996?text="));
    assert.equal(decode(r.href), r.text);
  });

  it("corporate order", () => {
    const r = confirmationWhatsApp({ ref: "GIFT-0001", quantity: 10, total: null, corporate: true, deliveryArea: "lagos", country: "" });
    assert.equal(r.label, "Confirm my corporate order on WhatsApp");
    assert.equal(r.text, "Hi Fabricmane, I've placed corporate order GIFT-0001 for 10 boxes. Please confirm the delivery cost.");
  });

  it("abroad, fewer than 10", () => {
    const r = confirmationWhatsApp({ ref: "GIFT-0002", quantity: 1, total: null, corporate: false, deliveryArea: "abroad", country: "United Kingdom" });
    assert.equal(r.label, "Confirm my order on WhatsApp");
    assert.equal(r.text, "Hi Fabricmane, I've placed order GIFT-0002 for delivery to United Kingdom. Please confirm the delivery cost.");
  });

  it("corporate and abroad", () => {
    const r = confirmationWhatsApp({ ref: "GIFT-0003", quantity: 12, total: null, corporate: true, deliveryArea: "abroad", country: "Ghana" });
    assert.equal(r.text, "Hi Fabricmane, I've placed corporate order GIFT-0003 for 12 boxes. Please confirm the delivery cost. Delivery is to Ghana.");
  });

  it("corporate enquiry on /gift", () => {
    assert.equal(decode(corporateEnquiryLink()), "Hi Fabricmane, I'd like to order 10 or more ₦59K Gift boxes.");
  });
});

describe("spam stamp", () => {
  const t0 = Date.parse("2026-12-10T10:00:00Z");
  it("refuses a form sent under 3 seconds, accepts after", () => {
    const stamp = signFormStart(t0);
    assert.equal(checkFormStart(stamp, t0 + 2_999), "too-fast");
    assert.equal(checkFormStart(stamp, t0 + 3_000), "ok");
  });
  it("refuses a forged or missing stamp", () => {
    const [ms, sig] = signFormStart(t0).split(".");
    assert.equal(checkFormStart(`${Number(ms) - 60_000}.${sig}`, t0), "invalid");
    assert.equal(checkFormStart(undefined, t0), "invalid");
    assert.equal(checkFormStart("abc", t0), "invalid");
  });
  it("IP hash is stable and is not the IP", () => {
    assert.equal(hashIp("1.2.3.4"), hashIp("1.2.3.4"));
    assert.notEqual(hashIp("1.2.3.4"), hashIp("1.2.3.5"));
    assert.ok(!hashIp("1.2.3.4").includes("1.2.3.4"));
  });
});
