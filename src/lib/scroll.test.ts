import { test } from "node:test";
import assert from "node:assert/strict";
import { loopCopies, wrapScroll } from "./scroll";

/** One copy of the testimonial cards: n cards of `card` px plus a 16 px gap each. */
const copyOf = (n: number, card = 260) => n * (card + 16);

for (const n of [20, 19]) {
  test(`testimonials loop seamlessly with ${n} photos (no gap, no restart jump)`, () => {
    const w = copyOf(n);
    for (const view of [360, 1280, 4000]) {
      const copies = loopCopies(w, view);
      assert.ok(copies >= 3);
      assert.ok(copies * w - 16 - view > 2 * w, "the row can always scroll past the wrap point, so no empty gap shows");
    }
    // Moving forward past the end lands on the same picture one copy earlier: same offset inside a copy, never a jump.
    for (let p = 0; p < 3 * w; p += 37) {
      const q = wrapScroll(p, w);
      assert.ok(q >= w / 2 && q < 2 * w);
      assert.equal(((q % w) + w) % w, p % w);
    }
  });
}

test("one fewer photo changes only the copy width", () => {
  assert.equal(copyOf(20) - copyOf(19), 276);
  assert.equal(wrapScroll(2 * copyOf(19), copyOf(19)), copyOf(19));
});
