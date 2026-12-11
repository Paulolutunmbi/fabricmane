/**
 * The fabric options of "The Signature Gift", in display order. THIS is the file to edit when the real names, photos
 * and fabric IDs arrive: replace each entry below and nothing else (the page, the order form, the server check and
 * the Sheet all read this list).
 *
 *  name ......... shown on the card and saved EXACTLY like this in the order and the Sheet column "Gift option".
 *                 Must not repeat a name used by The ₦59K Gift options (settings.ts).
 *  slug ......... short unique id (letters, numbers, dashes), used only inside the page.
 *  fabricId ..... PLACEHOLDER IDs FB-S1..FB-S4 for now. A real ID looks like FB-000123 and links to /f/<id> while
 *                 that fabric is published.
 *  description .. one short sentence under the card ("" shows nothing).
 *  photo ........ Cloudinary public ID (e.g. "fabricmane/gift/signature-1"), or null for the plain placeholder tile.
 *
 * Safe to import from browser and server code.
 */
import type { GiftOption } from "./settings";

export const SIGNATURE_OPTIONS: GiftOption[] = [
  { name: "Signature 1", slug: "signature-1", fabricId: "FB-S1", description: "", photo: null },
  { name: "Signature 2", slug: "signature-2", fabricId: "FB-S2", description: "", photo: null },
  { name: "Signature 3", slug: "signature-3", fabricId: "FB-S3", description: "", photo: null },
  { name: "Signature 4", slug: "signature-4", fabricId: "FB-S4", description: "", photo: null },
];
