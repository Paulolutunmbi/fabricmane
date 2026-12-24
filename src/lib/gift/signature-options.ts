/**
 * The fabrics of "The Signature Gift", in display order. THIS is the one file to edit: the cards, the pop-up, the
 * selection pages, the order form, the server check, the stock count, the emails and the Sheet all read this list.
 *
 *  number ....... the Signature number (1 to 5). Never shown to customers; saved next to the name in orders and the Sheet.
 *  slug ......... the selection page address: /gift/signature/<slug>.
 *  name ......... shown on the card. For a Signature with several colours or patterns this is only the parent name.
 *  images ....... extra pictures in the pop-up besides the types' own (Cloudinary public IDs).
 *  video ........ Cloudinary public ID (resource type "video"), its shape and the second its poster is taken from.
 *  types ........ every colour or pattern:
 *    id ......... saved with each box. Never change or reuse an id once orders exist.
 *    name ....... the exact name (taken from the Drive file names), shown to customers and saved in the order.
 *                 No name may be the beginning of another name (the stock count reads names back from the Sheet).
 *    photo ...... Cloudinary public ID.
 *    stock ...... boxes available in total (from the Drive folder names). Orders are subtracted automatically.
 *
 * The media is uploaded by scripts/signature-upload.ts. Safe to import from browser and server code.
 */
import type { GiftOption } from "./settings";

export interface SignatureType {
  id: string;
  name: string;
  photo: string;
  stock: number;
}

export interface SignatureVideo {
  publicId: string;
  shape: "portrait" | "landscape";
  posterSecond: number;
}

export interface Signature {
  number: number;
  slug: string;
  name: string;
  images: { publicId: string; alt: string }[];
  video: SignatureVideo;
  types: SignatureType[];
}

const DIR = "fabricmane/signature";
/** Signatures 2 and 3 share one video (one upload). */
const DAMASK_VIDEO: SignatureVideo = { publicId: `${DIR}/premium-damask-video`, shape: "portrait", posterSecond: 5 };

const type = (id: string, name: string, stock: number): SignatureType => ({ id, name, photo: `${DIR}/${id}`, stock });

export const SIGNATURES: Signature[] = [
  {
    number: 1,
    slug: "merino-premium-wool",
    name: "Merino Premium Wool",
    images: [],
    video: { publicId: `${DIR}/merino-premium-wool-video`, shape: "portrait", posterSecond: 9 },
    types: [
      type("merino-premium-wool-ash-grey", "Merino Premium Wool Ash Grey", 5),
      type("merino-premium-wool-burgundy", "Merino Premium Wool Burgundy", 5),
      type("merino-premium-wool-camel", "Merino Premium Wool Camel", 5),
      type("merino-premium-wool-charcoal-grey", "Merino Premium Wool Charcoal Grey", 5),
      type("merino-premium-wool-deep-teal-green", "Merino Premium Wool Deep Teal Green", 5),
      type("merino-premium-wool-stone-beige", "Merino Premium Wool Stone Beige", 5),
    ],
  },
  {
    number: 2,
    slug: "premium-damask",
    name: "Premium Damask",
    images: [],
    video: DAMASK_VIDEO,
    types: [
      type("premium-damask-emerald-on-black", "Premium Damask Emerald on Black", 1),
      type("premium-damask-ice-mint", "Premium Damask Ice Mint", 1),
      type("premium-damask-purple-on-black", "Premium Damask Purple on Black", 1),
    ],
  },
  {
    number: 3,
    slug: "premium-damask-gold-glazed-purple",
    name: "Premium Damask Gold Glazed Purple",
    images: [],
    video: DAMASK_VIDEO,
    types: [type("premium-damask-gold-glazed-purple", "Premium Damask Gold Glazed Purple", 1)],
  },
  {
    number: 4,
    slug: "premium-wax",
    name: "Premium Wax",
    images: [{ publicId: `${DIR}/premium-wax-packaging`, alt: "Gift packaging" }],
    video: { publicId: `${DIR}/premium-wax-video`, shape: "landscape", posterSecond: 4 },
    types: [
      type("premium-wax-gold-glazed-bright-colours", "Premium Wax Gold Glazed Bright Colours", 1),
      type("premium-wax-gold-glazed-on-orange", "Premium Wax Gold Glazed on Orange", 1),
      type("premium-wax-gold-glazed-on-red", "Premium Wax Gold Glazed on Red", 1),
      type("premium-wax-gold-glazed-on-yellow", "Premium Wax Gold Glazed on Yellow", 1),
      type("premium-wax-gold-glazed-poker-on-white", "Premium Wax Gold Glazed Poker on White", 1),
      type("premium-wax-gold-glazed-red", "Premium Wax Gold Glazed Red", 1),
    ],
  },
  {
    number: 5,
    slug: "drift-luxe-italian-crepe",
    name: "Drift Luxe Italian Crepe",
    images: [],
    video: { publicId: `${DIR}/drift-luxe-italian-crepe-video`, shape: "portrait", posterSecond: 5 },
    types: [type("drift-luxe-italian-crepe-cream", "Drift Luxe Italian Crepe Cream", 3)],
  },
];

/** A type with its Signature. `label` ("Signature 1: Merino Premium Wool Ash Grey") is what orders, the Sheet and the owner see. */
export interface SignatureChoice extends SignatureType {
  signature: number;
  slug: string;
  label: string;
}

export const SIGNATURE_CHOICES: SignatureChoice[] = SIGNATURES.flatMap((s) =>
  s.types.map((t) => ({ ...t, signature: s.number, slug: s.slug, label: `Signature ${s.number}: ${t.name}` })),
);

const BY_ID = new Map(SIGNATURE_CHOICES.map((c) => [c.id, c]));
export const signatureChoice = (id: string): SignatureChoice | undefined => BY_ID.get(id);
export const signatureBySlug = (slug: string): Signature | undefined => SIGNATURES.find((s) => s.slug === slug);

/** The same list in the shape every gift tier uses; `name` is the saved text, Signature number included. */
export const SIGNATURE_OPTIONS: GiftOption[] = SIGNATURE_CHOICES.map((c) => ({ name: c.label, slug: c.id, fabricId: "", description: "", photo: c.photo }));
