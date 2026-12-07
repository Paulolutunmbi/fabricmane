/**
 * Endless-row scroll math (ScrollRow with `loop`). The row holds several identical copies of its cards; the visitor
 * is kept inside the band [copyWidth / 2, 2 * copyWidth) by jumping exactly one copy's width, which looks the same.
 * copyWidth <= 0 (not measured yet) leaves the position unchanged.
 */
export function wrapScroll(position: number, copyWidth: number): number {
  if (!(copyWidth > 0) || !Number.isFinite(position)) return position;
  let p = position;
  while (p >= 2 * copyWidth) p -= copyWidth;
  while (p < copyWidth * 0.5) p += copyWidth;
  return p;
}

/** Copies needed so the row can always scroll past 2 * copyWidth: at least 3, more when one copy is narrower than the view. */
export function loopCopies(copyWidth: number, viewWidth: number): number {
  if (!(copyWidth > 0)) return 3;
  // The row scrolls up to copies * copyWidth - gap - viewWidth; that must stay above 2 * copyWidth (16 px covers the gap).
  return 3 + Math.floor((viewWidth + 16) / copyWidth);
}
