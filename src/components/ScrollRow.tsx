"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Props {
  children: React.ReactNode;
  /** Accessible name for the scrolling region. */
  label: string;
  /** Slow automatic movement (testimonials). Off for prefers-reduced-motion; always pausable. */
  autoplay?: boolean;
  className?: string;
}

const SPEED = 28; // px per second: slow on purpose
const END_HOLD_MS = 2200; // rest at the end before gliding back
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
 * in that direction, soft fading edges, and (optionally) slow autoplay that pauses on hover, touch and focus.
 * No animation library; autoplay is a tiny requestAnimationFrame loop and does not run for reduced motion.
 */
export function ScrollRow({ children, label, autoplay = false, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [playing, setPlaying] = useState(autoplay);
  const [reduced, setReduced] = useState(false);
  const holdRef = useRef(false); // hover / focus / touch currently pausing autoplay
  const resumeAtRef = useRef(0);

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

  // Autoplay loop.
  useEffect(() => {
    const el = ref.current;
    if (!autoplay || !playing || reduced || !el) return;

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
  }, [autoplay, playing, reduced]);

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
    el.scrollBy({ left: dir * cards * step, behavior: reduced ? "auto" : "smooth" });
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

  const arrow =
    "absolute top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-ink shadow-sm transition-[opacity,color,border-color] duration-200 hover:border-brand hover:text-brand sm:h-10 sm:w-10";

  return (
    // Pause handlers sit on the wrapper, so hovering, touching or focusing the arrows pauses autoplay too.
    <div
      className={`relative ${className}`}
      onMouseEnter={startHold}
      onMouseLeave={endHold}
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
        {children}
      </div>

      {/* Soft fading edges: only on a side that has more to show. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-10 transition-opacity duration-200 sm:w-14"
        style={{ opacity: canLeft ? 1 : 0, background: "linear-gradient(to right, #fff, rgba(255,255,255,0))" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-10 transition-opacity duration-200 sm:w-14"
        style={{ opacity: canRight ? 1 : 0, background: "linear-gradient(to left, #fff, rgba(255,255,255,0))" }}
      />

      <button
        type="button"
        aria-label={`Scroll ${label} left`}
        onClick={() => scrollByPage(-1)}
        tabIndex={canLeft ? 0 : -1}
        aria-hidden={!canLeft}
        className={`${arrow} left-1 ${canLeft ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <ArrowIcon dir="left" />
      </button>
      <button
        type="button"
        aria-label={`Scroll ${label} right`}
        onClick={() => scrollByPage(1)}
        tabIndex={canRight ? 0 : -1}
        aria-hidden={!canRight}
        className={`${arrow} right-1 ${canRight ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <ArrowIcon dir="right" />
      </button>

      {autoplay && !reduced && (
        <div className="relative z-10 mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
           
            className="rounded-full px-3 py-1 text-xs font-medium text-muted transition-colors hover:text-brand"
          >
            {playing ? "Pause movement" : "Play movement"}
          </button>
        </div>
      )}
    </div>
  );
}
