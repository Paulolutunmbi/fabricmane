/**
 * The fabrics of both gifts, in display order: SIGNATURES (The Signature Gift) and GIFTS_59K (The ₦59K Gift). THIS is
 * the one file to edit: the cards, the pop-up, the selection pages, the order form, the server check, the stock count,
 * the emails and the Sheet all read these lists.
 *
 *  number ....... the Signature number (1 to 5). Never shown to customers; saved next to the name in orders and the Sheet.
 *  slug ......... the selection page address: /gift/<tier>/<slug>, e.g. /gift/signature/premium-wax, /gift/59k/matriarch.
 *  name ......... shown on the card. For a Signature with several colours or patterns this is only the parent name.
 *  images ....... extra pictures in the pop-up besides the types' own (Cloudinary public IDs).
 *  fabric ....... The ₦59K Gift: the fabric and length, shown under the name.
 *  videos ....... Cloudinary public ID (resource type "video"), its shape and the second its poster is taken from.
 *  types ........ every colour or pattern (the first one is the cover picture on the card):
 *    id ......... saved with each box. Never change or reuse an id once orders exist.
 *    name ....... the exact name (taken from the Drive file names), shown to customers and saved in the order.
 *                 No name may be the beginning of another name (the stock count reads names back from the Sheet).
 *    short ...... The ₦59K Gift: the colour alone, shown where the gift's name is already on the page.
 *    photo ...... Cloudinary public ID. `wide` for a landscape picture (the pop-up gives it a wide frame).
 *    stock ...... boxes available in total (from the Drive folder names). Orders are subtracted automatically.
 *
 * The Celebrant (The ₦59K Gift) has no colours and no limit: see NO_COLOUR_GIFTS.
 * The media is uploaded by scripts/signature-upload.ts. Safe to import from browser and server code.
 */
import type { GiftOption, GiftTierId } from "./settings";

export interface SignatureType {
  id: string;
  name: string;
  photo: string;
  stock: number;
  short?: string;
  wide?: boolean;
}

export interface SignatureVideo {
  publicId: string;
  shape: "portrait" | "landscape";
  posterSecond: number;
}

/** One card: a parent gift with its media and its colours or patterns. */
export interface GiftFamily {
  tier: GiftTierId;
  slug: string;
  name: string;
  fabric?: string;
  images: { publicId: string; alt: string }[];
  videos: SignatureVideo[];
  types: SignatureType[];
}

export interface Signature extends GiftFamily {
  number: number;
}

const DIR = "fabricmane/signature";
/** Signatures 2 and 3 share one video (one upload). */
const DAMASK_VIDEO: SignatureVideo = { publicId: `${DIR}/premium-damask-video`, shape: "portrait", posterSecond: 5 };

const type = (id: string, name: string, stock: number): SignatureType => ({ id, name, photo: `${DIR}/${id}`, stock });

const SIGNATURE_LIST: Omit<Signature, "tier">[] = [
  {
    number: 1,
    slug: "merino-premium-wool",
    name: "Merino Premium Wool",
    images: [],
    videos: [{ publicId: `${DIR}/merino-premium-wool-video`, shape: "portrait", posterSecond: 9 }],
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
    videos: [DAMASK_VIDEO],
    types: [
      type("premium-damask-ice-mint", "Premium Damask Ice Mint", 1),
      type("premium-damask-emerald-on-black", "Premium Damask Emerald on Black", 1),
      type("premium-damask-purple-on-black", "Premium Damask Purple on Black", 1),
    ],
  },
  {
    number: 3,
    slug: "premium-damask-gold-glazed-purple",
    name: "Premium Damask Gold Glazed Purple",
    images: [],
    videos: [DAMASK_VIDEO],
    types: [type("premium-damask-gold-glazed-purple", "Premium Damask Gold Glazed Purple", 1)],
  },
  {
    number: 4,
    slug: "premium-wax",
    name: "Premium Wax",
    images: [{ publicId: `${DIR}/premium-wax-packaging`, alt: "Gift packaging" }],
    videos: [{ publicId: `${DIR}/premium-wax-video`, shape: "landscape", posterSecond: 4 }],
    types: [
      type("premium-wax-gold-glazed-bright-colours", "Premium Wax Gold Glazed Bright Colours", 1),
      type("premium-wax-gold-glazed-on-orange", "Premium Wax Gold Glazed on Orange", 1),
      type("premium-wax-gold-glazed-on-red", "Premium Wax Gold Glazed on Red", 1),
      type("premium-wax-gold-glazed-on-yellow", "Premium Wax Gold Glazed on Yellow", 1),
      type("premium-wax-gold-glazed-poker-on-white", "Premium Wax Gold Glazed Polka on White", 1),
      type("premium-wax-gold-glazed-red", "Premium Wax Gold Glazed Red", 1),
    ],
  },
  {
    number: 5,
    slug: "drift-luxe-italian-crepe",
    name: "Drift Luxe Italian Crepe",
    images: [],
    videos: [{ publicId: `${DIR}/drift-luxe-italian-crepe-video`, shape: "portrait", posterSecond: 5 }],
    types: [type("drift-luxe-italian-crepe-cream", "Drift Luxe Italian Crepe Cream", 3)],
  },
];

export const SIGNATURES: Signature[] = SIGNATURE_LIST.map((s) => ({ ...s, tier: "signature" }));

const DIR_59K = "fabricmane/gift-59k";
const colour = (gift: string, name: string, short: string, stock: number, wide = false): SignatureType => {
  const id = `${gift}-${short.toLowerCase().replace(/ /g, "-")}`;
  return { id, name: `${name}: ${short}`, short, photo: `${DIR_59K}/${id}`, stock, wide };
};

/** The ₦59K Gift's fabrics with colours. Names are the parent names in settings.ts; the order there is the display order. */
export const GIFTS_59K: GiftFamily[] = [
  {
    tier: "59k",
    slug: "matriarch",
    name: "The Matriarch",
    fabric: "Damask",
    images: [],
    videos: [{ publicId: `${DIR_59K}/matriarch-video`, shape: "landscape", posterSecond: 4 }],
    types: [
      colour("matriarch", "The Matriarch", "Black", 5, true),
      colour("matriarch", "The Matriarch", "Blush Pink", 5, true),
      colour("matriarch", "The Matriarch", "Butter Yellow", 5, true),
      colour("matriarch", "The Matriarch", "Pearl Silver", 5, true),
    ],
  },
  {
    tier: "59k",
    slug: "grace",
    name: "The Grace",
    fabric: "Swiss Lace, 5 yards",
    images: [],
    videos: [{ publicId: `${DIR_59K}/grace-video`, shape: "portrait", posterSecond: 15 }],
    types: [colour("grace", "The Grace", "White", 5)],
  },
  {
    tier: "59k",
    slug: "new-dawn",
    name: "The New Dawn",
    fabric: "4 yards",
    images: [],
    videos: [
      { publicId: `${DIR_59K}/new-dawn-video`, shape: "portrait", posterSecond: 20 },
      { publicId: `${DIR_59K}/new-dawn-colours-video`, shape: "landscape", posterSecond: 4 },
    ],
    types: [colour("new-dawn", "The New Dawn", "Cream", 10, true), colour("new-dawn", "The New Dawn", "White", 10)],
  },
];

/** Gifts without colours: chosen straight from the card, never sold out and not part of any "left" number. */
export const NO_COLOUR_GIFTS: { tier: GiftTierId; id: string; name: string }[] = [{ tier: "59k", id: "celebrant", name: "The Celebrant" }];

/** What one box can hold. `label` ("Signature 1: Merino Premium Wool Ash Grey", "The Matriarch: Black") is what orders, the Sheet and the owner see. */
export interface GiftChoice {
  id: string;
  tier: GiftTierId;
  name: string;
  label: string;
  photo: string | null;
  /** null: no limit. */
  stock: number | null;
  /** The selection page it is on; null when it has none. */
  slug: string | null;
}

export interface SignatureChoice extends GiftChoice {
  photo: string;
  stock: number;
  slug: string;
  signature: number;
}

export const SIGNATURE_CHOICES: SignatureChoice[] = SIGNATURES.flatMap((s) =>
  s.types.map((t) => ({ id: t.id, name: t.name, photo: t.photo, stock: t.stock, tier: s.tier, signature: s.number, slug: s.slug, label: `Signature ${s.number}: ${t.name}` })),
);

/** Every choice of both gifts. */
export const GIFT_CHOICES: (GiftChoice & { signature?: number })[] = [
  ...SIGNATURE_CHOICES,
  ...GIFTS_59K.flatMap((g) => g.types.map((t) => ({ id: t.id, name: t.name, label: t.name, photo: t.photo, stock: t.stock, tier: g.tier, slug: g.slug }))),
  ...NO_COLOUR_GIFTS.map((g) => ({ ...g, label: g.name, photo: null, stock: null, slug: null })),
];

const BY_ID = new Map(GIFT_CHOICES.map((c) => [c.id, c]));
export const giftChoice = (id: string) => BY_ID.get(id);

export const GIFT_FAMILIES: GiftFamily[] = [...GIFTS_59K, ...SIGNATURES];
export const familiesOf = (tier: GiftTierId): GiftFamily[] => GIFT_FAMILIES.filter((f) => f.tier === tier);
export const familyPath = (f: { tier: GiftTierId; slug: string }): string => `/gift/${f.tier}/${f.slug}`;

/** The same list in the shape every gift tier uses; `name` is the saved text, Signature number included. */
export const SIGNATURE_OPTIONS: GiftOption[] = SIGNATURE_CHOICES.map((c) => ({ name: c.label, slug: c.id, fabricId: "", description: "", photo: c.photo }));
