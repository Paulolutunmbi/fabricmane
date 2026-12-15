/** WhatsApp texts of the gift campaign. Pure (tested); links go to the campaign number in the settings. */
import { waLink } from "../whatsapp";
import { naira } from "./pricing";
import { GIFT, type DeliveryArea } from "./settings";

/** The corporate line on /gift: "Ordering 10 or more? ..." */
export function corporateEnquiryLink(bulkMinBoxes: number = GIFT.bulkMinBoxes): string {
  // WORDING: owner to confirm (covers both tiers now)
  return waLink(GIFT.whatsappNumber, `Hi Fabricmane, I'd like to order ${bulkMinBoxes} or more gift boxes.`);
}

/** The button on the confirmation page: its label and wa.me link (digits only, message encoded). */
export function confirmationWhatsApp(o: {
  ref: string;
  quantity: number;
  total: number | null;
  corporate: boolean;
  deliveryArea: DeliveryArea;
  country: string;
}): { label: string; text: string; href: string } {
  let label: string;
  let text: string;
  if (o.corporate) {
    label = "Confirm my corporate order on WhatsApp";
    text = `Hi Fabricmane, I've placed corporate order ${o.ref} for ${o.quantity} boxes. Please confirm the delivery cost.`;
    if (o.deliveryArea === "abroad") text += ` Delivery is to ${o.country}.`;
  } else if (o.deliveryArea === "abroad") {
    // WORDING: owner to confirm
    label = "Confirm my order on WhatsApp";
    text = `Hi Fabricmane, I've placed order ${o.ref} for delivery to ${o.country}. Please confirm the delivery cost.`;
  } else {
    label = "Send proof of payment on WhatsApp";
    text = `Hi Fabricmane, I've paid for order ${o.ref} — ${naira(o.total ?? 0)}.`;
  }
  return { label, text, href: waLink(GIFT.whatsappNumber, text) };
}
