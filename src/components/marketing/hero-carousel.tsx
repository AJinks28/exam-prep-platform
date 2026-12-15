"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type HeroSlide = {
  // A short line above the title, in amber.
  eyebrow: string;
  title: string;
  text: string;
};

const INTERVAL_MS = 5000;

// The slides beside the homepage's headline (the owner, 2026-12-16, DEC-86): the
// client's offer and the points of their video, one at a time. It moves on by itself
// every five seconds unless the visitor has paused it, is pointing at it, has the
// keyboard in it, or has asked their device for less motion. Every slide is in the page
// and takes the same space, so the panel does not change size; only the one showing is
// read out. Not headings: the page has one h1 and its sections' h2s, and these are
// neither.
export function HeroCarousel({ slides }: { slides: readonly HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [engaged, setEngaged] = useState(false);

  useEffect(() => {
    if (paused || engaged || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % slides.length),
      INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, [paused, engaged, slides.length]);

  const go = (next: number) => setIndex((next + slides.length) % slides.length);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="What PharmQuest offers"
      onMouseEnter={() => setEngaged(true)}
      onMouseLeave={() => setEngaged(false)}
      onFocus={() => setEngaged(true)}
      onBlur={() => setEngaged(false)}
      className="bg-brand-green flex min-h-72 flex-col justify-between gap-6 rounded-2xl p-6 text-white sm:p-8"
    >
      <div className="grid" aria-live={paused || engaged ? "polite" : "off"}>
        {slides.map((slide, i) => (
          <div
            key={slide.title}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            aria-hidden={i === index ? undefined : true}
            className={cn(
              "col-start-1 row-start-1 space-y-3 transition-opacity duration-500 motion-reduce:transition-none",
              i === index ? "opacity-100" : "invisible opacity-0",
            )}
          >
            <p className="text-brand-amber text-xs font-semibold tracking-wide uppercase">
              {slide.eyebrow}
            </p>
            <p className="font-heading text-2xl leading-tight font-bold sm:text-3xl">
              {slide.title}
            </p>
            <p className="text-sm text-white/85 sm:text-base">{slide.text}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap items-center gap-1.5">
          {slides.map((slide, i) => (
            <li key={slide.title} className="flex">
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={`Slide ${i + 1}: ${slide.title}`}
                aria-current={i === index ? "true" : undefined}
                className="flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span
                  className={cn(
                    "h-2 rounded-full transition-all motion-reduce:transition-none",
                    i === index ? "bg-brand-amber w-5" : "w-2 bg-white/40",
                  )}
                />
              </button>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaused((value) => !value)}
            className="rounded-md border border-white/40 px-3 py-1.5 text-xs font-medium outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white max-md:min-h-11"
          >
            {paused ? "Play" : "Pause"}
          </button>
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Previous slide"
            className="size-9 rounded-md border border-white/40 text-base outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white max-md:size-11"
          >
            <span aria-hidden="true">&larr;</span>
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Next slide"
            className="size-9 rounded-md border border-white/40 text-base outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white max-md:size-11"
          >
            <span aria-hidden="true">&rarr;</span>
          </button>
        </div>
      </div>
    </section>
  );
}
