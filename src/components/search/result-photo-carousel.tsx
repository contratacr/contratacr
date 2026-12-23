"use client";

import NextLink from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { TIPOS_NAVEGAR } from "@/lib/motion/tipos-de-transicion";

/**
 * Photo area of a result card with more than 3 photos (owner 2026-12-09): the same 3-column look as ResultPhotoStrip,
 * but it slides sideways through ALL the photos — touch swipe on phones, arrows on hover with a mouse, dots below.
 * - No layout shift: every slide has a fixed aspect ratio; the dots sit in a fixed-height row.
 * - Every photo is lazy (no remote media on first paint); the first ones load as the card nears the viewport.
 * - A tap on a photo opens the card's page (each slide is a link out of the tab order; the card's name stays the one
 *   tab stop). A swipe is a scroll, so the browser does not send a click and the link is not followed.
 * - It sits above the card's stretched link (`relative z-10`) so the finger reaches the scroller. The results sheet
 *   treats a mostly horizontal gesture as "horizontal" and does not drag (search-results-layout.tsx). `touch-action`
 *   is inline: the sheet's `.overflow-x-auto { touch-action: pan-x }` rule would otherwise block vertical list scrolling.
 */
export function ResultPhotoCarousel({ photos, more = 0, href, intlLink = false, className = "" }: { photos: string[]; more?: number; href: string; intlLink?: boolean; className?: string }) {
  const en = useLocale() === "en";
  const scroller = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  // Positions the strip can rest on: with 3 photos in view, the first visible photo goes from 0 to n - 3.
  const stops = Math.max(1, photos.length - 2);

  const step = useCallback(() => {
    const el = scroller.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return 0;
    const gap = parseFloat(getComputedStyle(el).columnGap || "0") || 0;
    return first.getBoundingClientRect().width + gap;
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const s = step();
        if (s > 0) setActive(Math.min(stops - 1, Math.max(0, Math.round(el.scrollLeft / s))));
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => { el.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [step, stops]);

  const go = (to: number) => {
    const el = scroller.current;
    if (!el) return;
    const target = Math.min(stops - 1, Math.max(0, to));
    el.scrollTo({ left: target * step(), behavior: "smooth" });
  };

  const slideClass = "absolute inset-0 block";
  return (
    <div data-result-photo-carousel={photos.length} className={`group/photos relative z-10 w-full max-w-[560px] ${className}`}>
      <div
        ref={scroller}
        aria-label={en ? "Photos" : "Fotos"}
        role="group"
        className="scrollbar-none flex snap-x snap-mandatory gap-1.5 overscroll-x-contain sm:gap-2"
        style={{ overflowX: "auto", touchAction: "pan-x pan-y" }}
      >
        {photos.map((src, i) => {
          const image = (
            <>
              {/* Fades in only when it mounts after hydration (ProgressiveImage leaves server-painted photos alone). */}
              <ProgressiveImage src={src} alt="" width={360} height={300} draggable={false} preview={false} wrapperClassName="absolute inset-0" />
              {i === photos.length - 1 && more > 0 && (
                <span data-result-thumb-more className="absolute inset-0 flex items-center justify-center bg-[#162543]/60 text-[13px] font-bold text-white">+{more}</span>
              )}
            </>
          );
          return (
            <span key={`${i}-${src}`} className="relative block aspect-square shrink-0 basis-[calc((100%-0.75rem)/3)] snap-start overflow-hidden rounded-xl bg-[#EBF5FB] sm:aspect-[4/3] sm:basis-[calc((100%-1rem)/3)]">
              {intlLink
                ? <Link href={href} prefetch={false} tabIndex={-1} aria-hidden draggable={false} className={slideClass}>{image}</Link>
                : <NextLink href={href} prefetch={false} transitionTypes={TIPOS_NAVEGAR} tabIndex={-1} aria-hidden="true" draggable={false} className={slideClass}>{image}</NextLink>}
            </span>
          );
        })}
      </div>
      {/* Arrows only where a mouse hovers; touch swipes. */}
      <button
        type="button"
        onClick={() => go(active - 1)}
        disabled={active === 0}
        aria-label={en ? "Previous photos" : "Fotos anteriores"}
        className="absolute left-1.5 top-[calc(50%-6px)] hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#162543] opacity-0 shadow-md transition-opacity focus-visible:opacity-100 disabled:pointer-events-none disabled:!opacity-0 group-hover/photos:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:flex"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => go(active + 1)}
        disabled={active >= stops - 1}
        aria-label={en ? "Next photos" : "Fotos siguientes"}
        className="absolute right-1.5 top-[calc(50%-6px)] hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#162543] opacity-0 shadow-md transition-opacity focus-visible:opacity-100 disabled:pointer-events-none disabled:!opacity-0 group-hover/photos:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:flex"
      >
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
      <div aria-hidden className="mt-1.5 flex h-1.5 items-center justify-center gap-1" data-result-photo-dots>
        {Array.from({ length: stops }, (_, i) => (
          <span key={i} className={`h-1.5 rounded-full transition-[width,background-color] ${i === active ? "w-3 bg-[#009FD9]" : "w-1.5 bg-[#c5d2de]"}`} />
        ))}
      </div>
    </div>
  );
}
