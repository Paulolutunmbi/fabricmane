"use client";

import { Children, cloneElement, isValidElement, useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactElement } from "react";
import { loopCopies, wrapScroll } from "@/lib/scroll";

interface Props {
  children: React.ReactNode;
  /** Accessible name for the scrolling region. */
  label: string;
  /** Slow automatic movement (testimonials). Off for prefers-reduced-motion. Keeps moving while the mouse is over it; pauses for touch, keyboard focus, off-screen, a hidden tab and briefly after an arrow click. */
  autoplay?: boolean;
  /**
   * Endless row (testimonials): the cards are repeated and the scroll position wraps by one copy's width, so the row never
   * ends and never jumps back visibly. Copies after the first are aria-hidden and inert. Off for prefers-reduced-motion.
   */
  loop?: boolean;
  className?: string;
}

const SPEED = 28; // px per second: slow on purpose
const END_HOLD_MS = 2200; // rest at the end before gliding back (not in loop mode)
const RESUME_AFTER_TOUCH_MS = 2500;
const ARROW_PAUSE_MS = 4000;

function ArrowIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

/**
 * Sideways scroller: native swipe/scroll/keyboard, left and right arrows that show only when there is more
 * in that direction, soft fading edges, and (optionally) slow autoplay that keeps moving under the mouse and pauses on touch and keyboard focus.
 * No animation library; autoplay is a tiny requestAnimationFrame loop and does not run for reduced motion.
 */
export function ScrollRow({ children, label, autoplay = false, loop = false, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [reduced, setReduced] = useState(false);
  const holdRef = useRef(false); // keyboard focus / touch currently pausing autoplay
  const resumeAtRef = useRef(0);
  const [copies, setCopies] = useState(3);
  const copyWidthRef = useRef(0); // width of one copy of the cards, gap included (loop mode; 0 until measured)
  const looping = loop && !reduced;
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<HTMLAttributes<HTMLElement>>[];
  const itemCount = items.length;

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [update]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Loop mode: measure one copy (first card of copy 1 to first card of copy 2), start in the middle copy, and keep the
  // position inside [copy / 2, 2 copies) on every scroll (swipe, trackpad, keyboard, arrows) by jumping one copy.
  useEffect(() => {
    const el = ref.current;
    copyWidthRef.current = 0;
    if (!looping || !el || itemCount === 0) return;
    let started = false;
    const measure = () => {
      const kids = el.children;
      if (kids.length < 2 * itemCount) return;
      const w = kids[itemCount].getBoundingClientRect().left - kids[0].getBoundingClientRect().left;
      if (!(w > 0)) return;
      copyWidthRef.current = w;
      setCopies(loopCopies(w, el.clientWidth));
      if (!started) {
        started = true;
        el.scrollLeft = w;
      } else {
        const next = wrapScroll(el.scrollLeft, w);
        if (next !== el.scrollLeft) el.scrollLeft = next;
      }
    };
    const onScroll = () => {
      const w = copyWidthRef.current;
      const next = wrapScroll(el.scrollLeft, w);
      if (next !== el.scrollLeft) el.scrollLeft = next;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, [looping, itemCount]);

  // Autoplay loop.
  useEffect(() => {
    const el = ref.current;
    if (!autoplay || reduced || !el) return;

    let raf = 0;
    let last = 0;
    let pos = el.scrollLeft;
    let lastSeen = Math.round(el.scrollLeft); // where the row was at the end of our last frame
    let visible = true;
    let endAt = 0;
    let holdUntil = 0;

    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting), { threshold: 0.1 });
    io.observe(el);

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(t - last, 64) : 0;
      last = t;
      const now = performance.now();
      if (holdRef.current || !visible || document.hidden || now < resumeAtRef.current || t < holdUntil) {
        pos = el.scrollLeft; // follow the visitor's own scrolling
        lastSeen = Math.round(el.scrollLeft);
        return;
      }
      // Anything else moved the row since our last frame (keyboard, scrollbar, a script): yield and follow it.
      if (Math.abs(el.scrollLeft - lastSeen) > 2) {
        pos = el.scrollLeft;
        endAt = 0;
      }
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0 || dt === 0) {
        lastSeen = Math.round(el.scrollLeft);
        return;
      }
      if (looping) {
        // Endless: move on and wrap by one copy when needed; pos jumps with the row, so the motion carries on smoothly.
        const w = copyWidthRef.current;
        if (!w) {
          lastSeen = Math.round(el.scrollLeft);
          return; // not measured yet
        }
        pos = wrapScroll(pos + (SPEED * dt) / 1000, w);
        const target = Math.round(pos);
        if (target !== Math.round(el.scrollLeft)) el.scrollLeft = target;
        lastSeen = Math.round(el.scrollLeft);
        return;
      }
      if (pos >= max - 1) {
        if (!endAt) endAt = t;
        if (t - endAt > END_HOLD_MS) {
          el.scrollTo({ left: 0, behavior: "smooth" });
          pos = 0;
          endAt = 0;
          holdUntil = t + 2200; // let the glide back finish
        }
        lastSeen = Math.round(el.scrollLeft);
        return;
      }
      pos += (SPEED * dt) / 1000;
      const target = Math.round(pos);
      if (target !== Math.round(el.scrollLeft)) el.scrollLeft = target;
      lastSeen = Math.round(el.scrollLeft);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [autoplay, reduced, looping]);

  /** One screen of cards, keeping one card of context (always at least one card). Phones: one card. */
  function scrollByPage(dir: 1 | -1) {
    const el = ref.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const step = first.getBoundingClientRect().width + gap;
    const cards = Math.max(1, Math.floor(el.clientWidth / step) - 1);
    // Autoplay must not fight the smooth scroll: give it a few seconds to finish before moving on.
    resumeAtRef.current = performance.now() + ARROW_PAUSE_MS;
    let delta = dir * cards * step;
    const w = looping ? copyWidthRef.current : 0;
    if (w) {
      // Move by one copy first (looks identical) so the whole glide stays inside the wrap band and is never cut short.
      // The step is capped at half a copy, which only matters for a row with very few cards.
      delta = dir * Math.min(Math.abs(delta), w / 2);
      const target = el.scrollLeft + delta;
      if (target >= 2 * w) el.scrollLeft -= w;
      else if (target < w / 2) el.scrollLeft += w;
    }
    el.scrollBy({ left: delta, behavior: reduced ? "auto" : "smooth" });
  }

  const startHold = () => {
    holdRef.current = true;
  };
  const endHold = () => {
    holdRef.current = false;
  };
  // Only keyboard focus pauses; a mouse click on an arrow leaves focus there but must not freeze autoplay.
  const onFocusIn = (e: React.FocusEvent<HTMLElement>) => {
    if (e.target.matches(":focus-visible")) holdRef.current = true;
  };
  const endTouch = () => {
    holdRef.current = false;
    resumeAtRef.current = performance.now() + RESUME_AFTER_TOUCH_MS;
  };

  // Loop mode: there is always more in both directions.
  const showLeft = looping || canLeft;
  const showRight = looping || canRight;

  const arrow =
    "absolute top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-ink shadow-sm transition-[opacity,color,border-color] duration-200 hover:border-brand hover:text-brand sm:h-10 sm:w-10";

  return (
    // Pause handlers sit on the wrapper, so touching or keyboard-focusing the arrows pauses autoplay too. Hover never pauses.
    <div
      className={`relative ${className}`}
      onFocus={onFocusIn}
      onBlur={endHold}
      onTouchStart={startHold}
      onTouchEnd={endTouch}
      onTouchCancel={endTouch}
    >
      <div
        ref={ref}
        role="group"
        aria-label={label}
        tabIndex={0}
        className="snap-row"
        style={autoplay ? { scrollSnapType: "none" } : undefined}
      >
        {looping
          ? Array.from({ length: copies }, (_, copy) =>
              copy === 0
                ? items
                : items.map((item) => cloneElement(item, { key: `${item.key ?? ""}~copy${copy}`, "aria-hidden": true, inert: true })),
            )
          : children}
      </div>

      {/* Soft fading edges: only on a side that has more to show. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-10 transition-opacity duration-200 sm:w-14"
        style={{ opacity: showLeft ? 1 : 0, background: "linear-gradient(to right, #fff, rgba(255,255,255,0))" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-10 transition-opacity duration-200 sm:w-14"
        style={{ opacity: showRight ? 1 : 0, background: "linear-gradient(to left, #fff, rgba(255,255,255,0))" }}
      />

      <button
        type="button"
        aria-label={`Scroll ${label} left`}
        onClick={() => scrollByPage(-1)}
        tabIndex={showLeft ? 0 : -1}
        aria-hidden={!showLeft}
        className={`${arrow} left-1 ${showLeft ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <ArrowIcon dir="left" />
      </button>
      <button
        type="button"
        aria-label={`Scroll ${label} right`}
        onClick={() => scrollByPage(1)}
        tabIndex={showRight ? 0 : -1}
        aria-hidden={!showRight}
        className={`${arrow} right-1 ${showRight ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <ArrowIcon dir="right" />
      </button>
    </div>
  );
}
