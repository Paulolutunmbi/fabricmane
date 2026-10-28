import Image from "next/image";
import Link from "next/link";
import type { FabricCardData } from "@/lib/fabric-types";
import { formatPrice } from "@/lib/price";

/** Sizes match the grid: 2 columns on phones, 3 on tablets, 4 on desktop. */
export const CARD_SIZES = "(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw";

/** Works in Server and Client Components (no server-only imports). `eager` only for the first row (above the fold). */
export function FabricCard({ fabric, eager = false, sizes = CARD_SIZES }: { fabric: FabricCardData; eager?: boolean; sizes?: string }) {
  const name = fabric.name || fabric.fabricId;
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
      <div className="mt-2.5 space-y-0.5">
        <p className="text-xs font-bold text-brand">{fabric.fabricId}</p>
        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug tracking-normal">{name}</h3>
        <p className="text-sm text-muted">{formatPrice(fabric.price, fabric.priceUnit)}</p>
      </div>
    </Link>
  );
}
