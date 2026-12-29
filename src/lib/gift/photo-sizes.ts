/**
 * Width and height of every gift photo as it is shown (Cloudinary public ID), so its border fits it exactly with the
 * same white gap on all sides. Add a line here with every new or replaced photo (a test fails when one is missing).
 */
const S = "fabricmane/signature";
const K = "fabricmane/gift-59k";

const SIZES: Record<string, [number, number]> = {
  [`${K}/matriarch-black`]: [2048, 1152],
  [`${K}/matriarch-blush-pink`]: [2160, 928],
  [`${K}/matriarch-butter-yellow`]: [2048, 1152],
  [`${K}/matriarch-pearl-silver`]: [2048, 1152],
  [`${K}/grace-white`]: [1152, 2048],
  [`${K}/new-dawn-cream`]: [4, 3],
  [`${K}/new-dawn-white`]: [3, 4],
  [`${S}/merino-premium-wool-ash-grey`]: [3, 4],
  [`${S}/merino-premium-wool-burgundy`]: [3, 4],
  [`${S}/merino-premium-wool-camel`]: [3, 4],
  [`${S}/merino-premium-wool-charcoal-grey`]: [3, 4],
  [`${S}/merino-premium-wool-deep-teal-green`]: [3, 4],
  [`${S}/merino-premium-wool-stone-beige`]: [3, 4],
  [`${S}/premium-damask-ice-mint`]: [1200, 1067],
  [`${S}/premium-damask-emerald-on-black`]: [4, 5],
  [`${S}/premium-damask-purple-on-black`]: [4, 5],
  [`${S}/premium-damask-gold-glazed-purple`]: [1200, 1118],
  [`${S}/premium-wax-gold-glazed-bright-colours`]: [1, 1],
  [`${S}/premium-wax-gold-glazed-on-orange`]: [1, 1],
  [`${S}/premium-wax-gold-glazed-on-red`]: [1, 1],
  [`${S}/premium-wax-gold-glazed-on-yellow`]: [1, 1],
  [`${S}/premium-wax-gold-glazed-poker-on-white`]: [1, 1],
  [`${S}/premium-wax-gold-glazed-red`]: [1, 1],
  [`${S}/premium-wax-packaging`]: [3, 4],
  [`${S}/drift-luxe-italian-crepe-cream`]: [4, 3],
};

export const hasPhotoSize = (publicId: string): boolean => publicId in SIZES;

/** Width divided by height (4:5 when unknown: the picture is still shown whole). */
export function photoRatio(publicId: string | null): number {
  const [w, h] = (publicId && SIZES[publicId]) || [4, 5];
  return w / h;
}
