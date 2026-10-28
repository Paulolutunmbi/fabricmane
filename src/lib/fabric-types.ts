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
  price: number | null;
  priceUnit: string | null;
  image: FabricImageData;
}

export interface FabricDetailData extends FabricCardData {
  description: string;
  colors: string[];
}

export interface FabricPage {
  items: FabricCardData[];
  hasMore: boolean;
}

export interface TestimonialData {
  fabricId: string;
  image: FabricImageData;
}
