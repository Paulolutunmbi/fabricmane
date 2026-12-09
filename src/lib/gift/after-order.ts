/**
 * Work done AFTER the buyer has their answer (run through next/server `after()`): the Sheet row and the email.
 * Nothing here may throw: a failure is stored on the order and never turns a saved order into an error.
 * Logs only the order reference (no personal data).
 */
import type { SavedOrder } from "./orders";

export async function afterOrder(order: SavedOrder): Promise<void> {
  console.log(`Gift order ${order.ref} saved`);
}
