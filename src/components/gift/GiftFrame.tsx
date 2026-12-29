import Image from "next/image";

/**
 * The border around every gift picture and video: a brand-red line, then the same white gap on all four sides. `className`
 * gives the space it may use; the frame takes the shape of its content (`ratio`, width / height), as large as fits and
 * centred, so nothing is cropped or stretched. `frameClassName` is for the bordered box itself,
 * `lineClassName` for its colour (near-black on the selection pages, where red marks the chosen option).
 */
export function Frame({ ratio, className = "", frameClassName = "", lineClassName = "border-brand", small = false, children }: { ratio: number; className?: string; frameClassName?: string; lineClassName?: string; small?: boolean; children: React.ReactNode }) {
  return (
    <span className={`flex items-center justify-center [container-type:size] ${small ? "[--gap:3px] [--line:1.5px]" : "[--gap:8px] [--line:2px] sm:[--gap:12px]"} ${className}`}>
      <span
        className={`relative block shrink-0 bg-white ${small ? "rounded-md" : "rounded-xl"} ${lineClassName} ${frameClassName}`}
        style={{ borderWidth: "var(--line)", padding: "var(--gap)", width: `min(100cqw, (100cqh - 2 * (var(--gap) + var(--line))) * ${ratio} + 2 * (var(--gap) + var(--line)))` }}
      >
        <span className="relative block w-full" style={{ aspectRatio: ratio }}>{children}</span>
      </span>
    </span>
  );
}

/** A gift picture in its frame; `children` go on top of the picture. */
export function GiftFrame({ src, ratio, alt = "", sizes, eager = false, children, ...frame }: { src: string; ratio: number; alt?: string; sizes: string; eager?: boolean; className?: string; frameClassName?: string; lineClassName?: string; small?: boolean; children?: React.ReactNode }) {
  return (
    <Frame ratio={ratio} {...frame}>
      <Image src={src} alt={alt} fill sizes={sizes} loading={eager ? "eager" : "lazy"} className="object-contain" />
      {children}
    </Frame>
  );
}
