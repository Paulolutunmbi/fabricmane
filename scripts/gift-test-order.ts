/**
 * Creates one TEST order (needs GIFT_TEST_MODE=1) through the same code as the website, then sends it to the Sheet.
 *   npx tsx scripts/gift-test-order.ts [--tier signature|59k] [--qty 2] [--area lagos|outside-lagos|abroad] [--age-hours 30]
 * --age-hours moves createdAt back, to try the reminder and expiry rules. Delete with scripts/gift-clear-tests.ts --yes.
 */
import "./lib/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectDb } from "../src/lib/db";
import { GiftOrder, giftTestMode } from "../src/lib/gift/GiftOrder";
import { saveGiftOrder } from "../src/lib/gift/orders";
import { syncOrderToSheet } from "../src/lib/gift/sheets";
import { TIER_LIST } from "../src/lib/gift/settings";
import { SIGNATURE_CHOICES } from "../src/lib/gift/signature-options";
import { orderSchema } from "../src/lib/gift/validation";

const arg = (n: string, d: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};

async function main() {
  if (!giftTestMode()) throw new Error("GIFT_TEST_MODE=1 is required");
  const tier = arg("tier", "signature") as "59k" | "signature";
  const area = arg("area", "outside-lagos");
  const option = TIER_LIST.find((t) => t.id === tier)!.options[0].name;
  // --addrs lagos,outside-lagos : one box per address (quantity is raised to the number of addresses)
  const addrs = arg("addrs", "").split(",").filter(Boolean);
  const more = addrs.slice(1).map((a) => ({
    recipientName: "Second Recipient", recipientPhone: "08011112222", deliveryAddress: "5 Another Road, Somewhere", deliveryArea: a,
    state: a === "lagos" ? "Lagos" : "FCT (Abuja)", country: a === "abroad" ? "Ghana" : "", preferredDeliveryDate: "2026-12-30",
  }));
  const parsed = orderSchema().parse({
    otherAddresses: more, boxAddress: addrs.length > 1 ? Array.from({ length: Math.max(Number(arg("qty", "2")), addrs.length) }, (_, i) => Math.min(i + 1, addrs.length)) : undefined,
    buyerName: "Test Buyer", buyerPhone: "08012345678", buyerEmail: process.env.GIFT_TEST_EMAIL_TO || "test@example.com",
    giftTier: tier, giftOption: option, quantity: Math.max(Number(arg("qty", "2")), addrs.length),
    gifts: tier === "signature" ? Array.from({ length: Math.max(Number(arg("qty", "2")), addrs.length) }, () => SIGNATURE_CHOICES[0].id) : undefined,
    recipientName: "Test Recipient", recipientPhone: "08098765432", deliveryAddress: "12 Example Street, Ibadan",
    deliveryArea: addrs[0] ?? area, state: (addrs[0] ?? area) === "lagos" ? "Lagos" : "Oyo", preferredDeliveryDate: "2026-12-30", cardMessage: "Test card",
  });
  await connectDb();
  const saved = await saveGiftOrder(parsed, { submissionId: randomUUID(), ipHash: "test" });
  const age = Number(arg("age-hours", "0"));
  // raw collection write: createdAt is immutable in Mongoose
  if (age) await GiftOrder.collection.updateOne({ _id: new mongoose.Types.ObjectId(saved.id) }, { $set: { createdAt: new Date(Date.now() - age * 3600_000) } });
  console.log(saved.ref, await syncOrderToSheet(saved.id));
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => mongoose.disconnect());
