/**
 * Fisher-Yates shuffle. Returns a new array and never touches the input, which matters for cached ("use cache")
 * results that are shared between requests. `random` must return a number in [0, 1); it is swappable for checks.
 */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
