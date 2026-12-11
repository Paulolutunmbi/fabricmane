/**
 * Work done AFTER the buyer has their answer (run through next/server `after()`): the Sheet row and the email, side
 * by side. Nothing here may throw: a failure is stored on the order (sheetError) or logged, and never turns a saved
 * order into an error. Logs only the order reference (no personal data).
 */
import { connectDb } from "../db";
import { GiftOrder } from "./GiftOrder";
import { sendOrderEmail } from "./customer-emails";
import { notifyNewOrder } from "./notify";
import type { SavedOrder } from "./orders";
import { syncOrderToSheet, syncUnsentOrders } from "./sheets";

/** Older orders that missed the Sheet are retried with every new order, at most this many at a time. */
const CATCH_UP = 5;

async function sheetStep(order: SavedOrder): Promise<void> {
  await syncUnsentOrders(CATCH_UP, order.id); // older unsent orders first, so the Sheet stays in order
  await syncOrderToSheet(order.id);
}

async function emailStep(order: SavedOrder): Promise<void> {
  await connectDb();
  const doc = await GiftOrder.findById(order.id).lean();
  if (doc) await notifyNewOrder(doc);
  await sendOrderEmail(order.id, "received"); // the customer's "order received" email (never throws)
}

export async function afterOrder(order: SavedOrder): Promise<void> {
  console.log(`Gift order ${order.ref} saved`);
  const results = await Promise.allSettled([sheetStep(order), emailStep(order)]);
  for (const r of results) {
    if (r.status === "rejected") console.error(`Gift order ${order.ref}: follow-up step failed (${r.reason instanceof Error ? r.reason.message : "error"})`);
  }
}
