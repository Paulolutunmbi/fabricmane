import Image from "next/image";
import Link from "next/link";
import type { FabricCardData } from "@/lib/fabric-types";
import { formatPrice } from "@/lib/price";
import { categoryLabel } from "@/lib/taxonomy";

/** Sizes match the grid: 2 columns on phones, 3 on tablets, 4 on desktop. */
export const CARD_SIZES = "(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw";

/** Works in Server and Client Components (no server-only imports). `eager` only for the first row (above the fold). */
export function FabricCard({ fabric, eager = false, sizes = CARD_SIZES }: { fabric: FabricCardData; eager?: boolean; sizes?: string }) {
  const name = fabric.name || fabric.fabricId;
  const category = fabric.category ? categoryLabel(fabric.category) : "";
  return (
    <Link href={`/f/${fabric.fabricId}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden rounded-[14px] bg-tile outline outline-[1.5px] outline-transparent transition-[outline-color] duration-300 group-hover:outline-brand">
        <Image
          src={fabric.image.url}
          alt={name}
          fill
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />
      </div>
      <div className="mt-4 space-y-1">
        {category && <p className="small-caps text-[13px] font-bold text-brand">{category}</p>}
        <h3 className="line-clamp-2 text-[14px] font-bold leading-tight tracking-normal transition-colors group-hover:text-brand">{name}</h3>
        <p className="text-sm text-muted">{formatPrice(fabric.price, fabric.priceUnit)}</p>
      </div>
    </Link>
  );
}
