/** Customer-safe shapes sent to pages and client components. Plain, serialisable data only. */

export interface FabricImageData {
  url: string;
  width: number;
  height: number;
}

export interface FabricCardData {
  fabricId: string;
  name: string;
  category: string; // slug, "" when uncategorised
  categoryLabel: string; // display name of the category, "" when uncategorised
  price: number | null;
  priceUnit: string | null;
  image: FabricImageData;
}

export interface FabricDetailData extends FabricCardData {
  description: string;
  colors: string[];
}

/** One slide of the home hero carousel (an AI-generated style preview). */
export interface LookData {
  id: string;
  image: FabricImageData;
  caption: string;
  href: string; // /f/FB-xxxxxx or /fabrics/<category>
  ctaLabel: string | null; // button text for category looks
}

export interface FabricPage {
  items: FabricCardData[];
  hasMore: boolean;
}

export interface TestimonialData {
  fabricId: string;
  image: FabricImageData;
}
