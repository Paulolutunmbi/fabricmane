import Image from "next/image";

/** The border and even space around every gift picture and video. */
export const FRAME = "rounded-[14px] border-[1.5px] border-line bg-white p-2 sm:p-2.5";

/** A gift picture inside its border: always whole, never cropped or stretched. `className` gives the shape. */
export function GiftFrame({ src, alt = "", sizes, eager = false, className = "" }: { src: string | null; alt?: string; sizes: string; eager?: boolean; className?: string }) {
  return (
    <span className={`block ${FRAME} ${className}`}>
      <span className="relative block h-full w-full">
        {src && <Image src={src} alt={alt} fill sizes={sizes} loading={eager ? "eager" : "lazy"} className="object-contain" />}
      </span>
    </span>
  );
}
