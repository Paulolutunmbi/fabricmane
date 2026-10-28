"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LookData } from "@/lib/fabric-types";

const INTERVAL_MS = 6000;
const SWIPE_PX = 40;

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

/**
 * Full-width hero: looks cross-fade, each one a link. Auto-advances every 6s, pauses on hover, focus and touch,
 * never auto-advances for prefers-reduced-motion. Arrows, dots and swipe. The brand text/buttons (children) sit
 * on top; they ignore the pointer so a click anywhere else on the slide opens the look.
 */
export function HeroCarousel({ looks, children }: { looks: LookData[]; children: React.ReactNode }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(true); // assume reduced until checked, so nothing moves before we know
  const touchX = useRef<number | null>(null);
  const count = looks.length;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (paused || reduced || count < 2) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), INTERVAL_MS);
    return () => clearTimeout(t); // restarts after every manual change, so a click never gets cut short
  }, [index, paused, reduced, count]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Style previews"
      className="relative isolate h-[34rem] w-full overflow-hidden bg-ink text-white sm:h-[38rem] lg:h-[40rem]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        setPaused(true);
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        setPaused(false);
        if (start === null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > SWIPE_PX) go(index + (dx < 0 ? 1 : -1));
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(index - 1);
        if (e.key === "ArrowRight") go(index + 1);
      }}
      style={{ touchAction: "pan-y" }}
    >
      {looks.map((look, i) => {
        const active = i === index;
        return (
          <Link
            key={look.id}
            href={look.href}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}: ${look.caption}`}
            aria-hidden={!active}
            tabIndex={active ? 0 : -1}
            draggable={false}
            className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${active ? "z-[1] opacity-100" : "pointer-events-none opacity-0"}`}
          >
            <Image
              src={look.image.url}
              alt={`AI-generated style preview in ${look.caption}`}
              fill
              sizes="100vw"
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : "auto"}
              draggable={false}
              className="object-cover object-[50%_28%]"
            />
            {/* dark wash so white text is readable on any photo: strong behind the text, lighter in the middle */}
            <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/25 to-black/80 lg:bg-gradient-to-r lg:from-black/85 lg:via-black/40 lg:to-black/10" />
            <span className="wrap absolute inset-x-0 bottom-20 flex flex-col items-start gap-2 lg:bottom-16">
              <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-semibold tracking-wide text-white/90">AI-generated style preview</span>
              {look.ctaLabel ? (
                <span className="rounded-full bg-brand px-6 py-2.5 font-bold text-white">{look.ctaLabel}</span>
              ) : (
                <span className="max-w-[85%] rounded-full bg-white px-5 py-2.5 text-sm font-bold text-ink">{look.caption} →</span>
              )}
            </span>
          </Link>
        );
      })}

      <div className="pointer-events-none absolute inset-0 z-[2]">{children}</div>

      {count > 1 && (
        <div className="wrap absolute inset-x-0 bottom-3 z-[3] flex items-center justify-between">
          <div className="flex items-center" role="group" aria-label="Choose a slide">
            {looks.map((look, i) => (
              <button
                key={look.id}
                type="button"
                aria-label={`Show slide ${i + 1}: ${look.caption}`}
                aria-current={i === index}
                onClick={() => go(i)}
                className="group flex h-11 w-7 items-center justify-center"
              >
                <span className={`block h-2 rounded-full transition-all duration-300 ${i === index ? "w-6 bg-brand ring-1 ring-white/70" : "w-2 bg-white/60 group-hover:bg-white"}`} />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {(["left", "right"] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                aria-label={dir === "left" ? "Previous slide" : "Next slide"}
                onClick={() => go(index + (dir === "left" ? -1 : 1))}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-brand"
              >
                <Arrow dir={dir} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
