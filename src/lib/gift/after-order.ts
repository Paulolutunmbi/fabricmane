/**
 * Work done AFTER the buyer has their answer (run through next/server `after()`): the Sheet row and the email.
 * Nothing here may throw: a failure is stored on the order and never turns a saved order into an error.
 * Logs only the order reference (no personal data).
 */
import type { SavedOrder } from "./orders";
import { syncOrderToSheet, syncUnsentOrders } from "./sheets";

/** Older orders that missed the Sheet are retried with every new order, at most this many at a time. */
const CATCH_UP = 5;

export async function afterOrder(order: SavedOrder): Promise<void> {
  console.log(`Gift order ${order.ref} saved`);
  try {
    await syncUnsentOrders(CATCH_UP, order.id); // older unsent orders first, so the Sheet stays in order
    await syncOrderToSheet(order.id);
  } catch (err) {
    console.error(`Gift order ${order.ref}: Sheet step failed: ${err instanceof Error ? err.message : "error"}`);
  }
}
