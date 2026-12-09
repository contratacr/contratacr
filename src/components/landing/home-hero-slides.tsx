"use client";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { preload } from "react-dom";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** `key` names the photo too: public/hero/slides/<key>-<p|l>-<width>.<avif|webp> (scripts/generate-home-hero-slides.mjs). */
export type HeroSlide = { key: string; title: string; href: string };

export const HERO_SLIDE_MS = 5000;
// Two cuts of every photo: portrait 4:5 for phones (< 640 px), landscape 16:9 for tablets and computers.
// The phone source comes first, so a computer never downloads a portrait cut and a phone never a landscape one.
const PHONE = "(max-width: 639px)";
const NOT_PHONE = "(min-width: 640px)";
const SHAPES = { p: [640, 960, 1280], l: [1280, 2048] } as const;
const SIZES = "100vw";
const srcSet = (key: string, shape: keyof typeof SHAPES, format: "avif" | "webp") =>
  SHAPES[shape].map((w) => `/hero/slides/${key}-${shape}-${w}.${format} ${w}w`).join(", ");

function SlidePhoto({ photo, first, className, onReady }: { photo: string; first: boolean; className: string; onReady: () => void }) {
  // The first photo may finish before hydration (it is preloaded with the HTML), so its load event is checked on mount too.
  // A slide mounted later gets its candidates only here, once the <img> is inside its <picture>: Safari starts loading an
  // <img> as soon as React sets src/srcset on the detached element, before the <source>s count, so it fetched the
  // landscape WebP on phones (seen on test 2026-11-29) and then the right file again.
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (!img) return;
    if (!first && !img.getAttribute("srcset")) {
      img.sizes = SIZES;
      img.srcset = srcSet(photo, "l", "webp");
      img.src = `/hero/slides/${photo}-l-1280.webp`;
    }
    if (img.complete && img.naturalWidth > 0) onReady();
  }, [first, photo, onReady]);
  return (
    <picture>
      <source media={PHONE} type="image/avif" srcSet={srcSet(photo, "p", "avif")} sizes={SIZES} />
      <source media={PHONE} type="image/webp" srcSet={srcSet(photo, "p", "webp")} sizes={SIZES} />
      <source type="image/avif" srcSet={srcSet(photo, "l", "avif")} sizes={SIZES} />
      <img ref={ref} src={first ? `/hero/slides/${photo}-l-1280.webp` : undefined} srcSet={first ? srcSet(photo, "l", "webp") : undefined} sizes={first ? SIZES : undefined} width={1280} height={720}
        alt="" aria-hidden fetchPriority={first ? "high" : "low"} decoding={first ? "sync" : "async"} onLoad={onReady} className={className} />
    </picture>
  );
}

/**
 * Rotation state of the home hero slides (directory on, owner 2026-12-09). The progress bar of the current slide drives
 * the change (its animation end calls `advance`), so pausing that animation pauses everything:
 * - pointer over the hero, focus inside it (the search and its lists), the hero off-screen or the tab hidden pause it;
 * - prefers-reduced-motion: no automatic change at all (the first slide stays; the dots still work);
 * - a horizontal swipe on the photo (not on the search) goes to the next or previous slide.
 * The automatic change waits for the next photo to be loaded, so a slide never fades into an empty box.
 */
export function useHeroSlides(slides: readonly HeroSlide[], sectionRef: RefObject<HTMLElement | null>) {
  const count = slides.length;
  const [current, setCurrent] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set());
  const [changed, setChanged] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [auto, setAuto] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [hover, setHover] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const next = count ? (current + 1) % count : 0;

  const go = useCallback((i: number) => {
    setCurrent((c) => { if (c !== i) setPrevious(c); return i; });
    setChanged(true);
    setWaiting(false);
  }, []);
  const markReady = useCallback((i: number) => setReady((s) => (s.has(i) ? s : new Set([...s, i]))), []);
  const advance = () => (ready.has(next) ? go(next) : setWaiting(true));
  const onReady = (i: number) => { markReady(i); if (waiting && i === next) go(i); };

  useEffect(() => {
    if (!count) return; // directory off: production's hero, nothing to rotate or watch
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => { setReduced(reduce.matches); setAuto(!reduce.matches && count > 1); };
    sync();
    reduce.addEventListener("change", sync);
    const vis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", vis);
    const el = sectionRef.current;
    if (!el) return () => { reduce.removeEventListener("change", sync); document.removeEventListener("visibilitychange", vis); };
    const io = new IntersectionObserver(([e]) => setOffscreen(!e?.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    // Only the panel (search) and the dots pause on hover: the photo covers the whole width, so a pointer resting
    // anywhere on it would stop the rotation on computers. Focus pauses only inside the search form (a clicked dot keeps focus).
    const inPanel = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("[data-hero-panel],[data-hero-slide-dots]");
    const inForm = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("form") && el.contains(t as Node);
    const over = (e: PointerEvent) => { if (e.pointerType === "mouse") setHover(inPanel(e.target)); };
    const leave = (e: PointerEvent) => { if (e.pointerType === "mouse") setHover(false); };
    const focusIn = (e: FocusEvent) => setFocusInside(inForm(e.target));
    const focusOut = (e: FocusEvent) => setFocusInside(inForm(e.relatedTarget));
    let start: { x: number; y: number } | null = null;
    const touchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = t && !(e.target as Element | null)?.closest("form") ? { x: t.clientX, y: t.clientY } : null;
    };
    const touchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x, dy = Math.abs(t.clientY - start.y);
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > dy * 1.5) setCurrent((c) => { const i = (c + (dx < 0 ? 1 : count - 1)) % count; setPrevious(c); setChanged(true); setWaiting(false); return i; });
    };
    el.addEventListener("pointerover", over);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    el.addEventListener("touchstart", touchStart, { passive: true });
    el.addEventListener("touchend", touchEnd, { passive: true });
    return () => {
      reduce.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", vis);
      io.disconnect();
      el.removeEventListener("pointerover", over);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("focusin", focusIn);
      el.removeEventListener("focusout", focusOut);
      el.removeEventListener("touchstart", touchStart);
      el.removeEventListener("touchend", touchEnd);
    };
  }, [sectionRef, count]);

  const paused = hover || focusInside || offscreen || hidden;
  return { current, previous, ready, changed, auto, reduced, paused, next, go, advance, onReady };
}

type Rotation = ReturnType<typeof useHeroSlides>;

/**
 * Full-bleed photos of the hero, cross-fading. Instant first paint (AGENTS.md «Carga inmediata»): the first photo is in
 * the first HTML, self-hosted and preloaded from the <head> with the same candidates its <picture> picks (portrait on
 * phones, landscape from 640 px). Later photos mount only when needed (the one on screen, and the next one once the
 * current one is ready and the rotation is automatic). The previous photo stays visible under the new one while it fades in.
 * One link layer per current slide sits over the photo, so a tap on the photo opens that category.
 */
export function HeroSlidePhotos({ slides, rotation }: { slides: readonly HeroSlide[]; rotation: Rotation }) {
  const { current, previous, ready, auto, next, onReady } = rotation;
  const first = slides[0]?.key;
  if (first) {
    preload(`/hero/slides/${first}-p-960.avif`, { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: srcSet(first, "p", "avif"), imageSizes: SIZES, media: PHONE });
    preload(`/hero/slides/${first}-l-1280.avif`, { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: srcSet(first, "l", "avif"), imageSizes: SIZES, media: NOT_PHONE });
  }
  const slide = slides[current];
  return (
    <div data-home-hero-slides className="absolute inset-0 isolate z-0 overflow-hidden bg-[#162543]">
      {slides.map((s, i) => {
        const mounted = i === 0 || i === current || i === previous || ready.has(i) || (auto && i === next && ready.has(current));
        return mounted ? (
          <SlidePhoto key={s.key} photo={s.key} first={i === 0} onReady={() => onReady(i)}
            className={cn("ccr-hero-foto-capa absolute inset-0 h-full w-full object-cover",
              i === current ? "z-10 opacity-100 transition-opacity duration-[900ms] ease-out" : i === previous ? "z-0 opacity-100" : "invisible z-0 opacity-0")} />
        ) : null;
      })}
      <span aria-hidden className="absolute inset-0 z-20 bg-[linear-gradient(to_bottom,rgba(10,20,40,0.35)_0%,rgba(10,20,40,0)_30%,rgba(10,20,40,0)_60%,rgba(10,20,40,0.35)_100%)]" />
      {slide && <Link href={slide.href} prefetch={false} tabIndex={-1} aria-hidden data-hero-slide-link={slide.key} className="absolute inset-0 z-30" />}
    </div>
  );
}

/**
 * Dots with progress: the current one fills over the slide's time (paused with the rotation). Tapping one jumps to it.
 * The bar starts empty in the first HTML and fills once the rotation starts; with reduced motion the current one is full.
 */
export function HeroSlideDots({ slides, rotation, className }: { slides: readonly HeroSlide[]; rotation: Rotation; className?: string }) {
  const { current, auto, reduced, paused, go, advance } = rotation;
  return (
    <div className={cn("flex h-4 items-center gap-1.5", className)} data-hero-slide-dots="">
      {slides.map((s, i) => (
        <button key={s.key} type="button" aria-label={s.title} aria-current={i === current ? "true" : undefined} onClick={() => go(i)} className="h-4 py-1.5">
          <span className={cn("block h-1 overflow-hidden rounded-full bg-white/45 shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-[width] duration-300", i === current ? "w-8" : "w-4")}>
            <span
              key={i === current ? `on-${current}` : "off"}
              className={cn("block h-full rounded-full bg-white", i === current && reduced ? "w-full" : "w-0")}
              style={i === current && auto ? { animation: `ccr-hero-progress ${HERO_SLIDE_MS}ms linear forwards`, animationPlayState: paused ? "paused" : "running" } : undefined}
              onAnimationEnd={i === current && auto ? advance : undefined}
            />
          </span>
        </button>
      ))}
    </div>
  );
}
