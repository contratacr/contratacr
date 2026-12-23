"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { preload } from "react-dom";
import { cn } from "@/lib/utils";
import { HERO_SLIDE_BLUR } from "@/lib/visuals/hero-slide-blur";
import { HERO_SLIDE_FOCUS, heroSlideStem } from "@/components/landing/home-hero-photos";

/** `key` names the photo too: public/hero/slides/<key>-<rev>-<p|l>-<width>.<avif|webp> (heroSlideStem, scripts/generate-home-hero-slides.mjs). */
/** `title` is the short name on the caption chip; `icon` is drawn by the server (section-visuals.ts). */
export type HeroSlide = { key: string; title: string; href: string; icon?: ReactNode };

// Owner 2026-12-17 («se pega, unas pasan rápido y otras se quedan»): production's rhythm, one photo every 6.5 s (landing-hero.tsx
// CADA_FOTO_MS on main), on a fixed clock; the fade fits the motion rules (≤ 700 ms) and is opacity only.
// Owner 2026-12-21 (prod review: «pasan muy lento»): 4 s per slide, same fixed clock, still waiting for the next photo's decode.
export const HERO_SLIDE_MS = 4000;
export const HERO_FADE_MS = 700;
// Owner 2026-12-22 (like Thumbtack): the photo on screen grows slowly (ccr-hero-viva in globals.css) and, as the page scrolls,
// moves up a little faster than its box. The layer is taller than the box by what it can move, so no edge ever shows.
// Two cuts of every photo: portrait 9:10 for phones (< 640 px), the whole landscape photo for tablets and computers, placed
// by object-position (HERO_SLIDE_FOCUS) so each box only trims what it must. The phone source comes first, so a computer never
// downloads a portrait cut and a phone never a landscape one.
const PHONE = "(max-width: 639px)";
const NOT_PHONE = "(min-width: 640px)";
const SHAPES = { p: [640, 960, 1280], l: [960, 1280, 1920, 2560] } as const;
// Landscape photos are 3:2 and the box is up to 3:1 (1920x640): the photo is drawn as wide as the box.
const SIZES = "100vw";
const srcSet = (key: string, shape: keyof typeof SHAPES, format: "avif" | "webp") =>
  SHAPES[shape].map((w) => `/hero/slides/${heroSlideStem(key)}-${shape}-${w}.${format} ${w}w`).join(", ");

function SlidePhoto({ photo, first, className, style, onReady, onFaded }: { photo: string; first: boolean; className: string; style: CSSProperties; onReady: () => void; onFaded: () => void }) {
  // Ready = loaded AND decoded: the rotation never fades into a photo the browser still has to decode (that decode, on the
  // main thread of a slow phone, was the hitch). The first photo may finish before hydration, so it is checked on mount too.
  // A slide mounted later gets its candidates only here, once the <img> is inside its <picture>: Safari starts loading an
  // <img> as soon as React sets src/srcset on the detached element, before the <source>s count.
  const decoded = useCallback((img: HTMLImageElement) => { img.decode().then(onReady, onReady); }, [onReady]);
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (!img) return;
    if (!first && !img.getAttribute("srcset")) {
      img.sizes = SIZES;
      img.srcset = srcSet(photo, "l", "webp");
      img.src = `/hero/slides/${heroSlideStem(photo)}-l-1280.webp`;
    }
    if (img.complete && img.naturalWidth > 0) decoded(img);
  }, [first, photo, decoded]);
  return (
    <picture>
      <source media={PHONE} type="image/avif" srcSet={srcSet(photo, "p", "avif")} sizes={SIZES} />
      <source media={PHONE} type="image/webp" srcSet={srcSet(photo, "p", "webp")} sizes={SIZES} />
      <source type="image/avif" srcSet={srcSet(photo, "l", "avif")} sizes={SIZES} />
      <img ref={ref} src={first ? `/hero/slides/${heroSlideStem(photo)}-l-1280.webp` : undefined} srcSet={first ? srcSet(photo, "l", "webp") : undefined} sizes={first ? SIZES : undefined} width={1500} height={1000}
        alt="" aria-hidden fetchPriority={first ? "high" : "low"} decoding="async" onLoad={(e) => decoded(e.currentTarget)}
        onTransitionEnd={(e) => { if (e.propertyName === "opacity") onFaded(); }} className={className} style={style} />
    </picture>
  );
}

/**
 * Rotation state of the home hero slides (directory on, owner 2026-12-09). A fixed clock (one timeout per slide, its time
 * left kept across pauses) drives the change; these pause it:
 * - focus inside the search (and its lists), the hero off-screen or the tab hidden pause it. The pointer does NOT (owner
 *   2026-12-22: «unas duran más que otras»: the mouse resting on the search box stopped the clock);
 * - prefers-reduced-motion: no automatic change at all (the first slide stays; the bars are hidden);
 * - a horizontal swipe on the photo (not on the search) goes to the next or previous slide.
 * The automatic change waits for the next photo to be loaded, so a slide never fades into an empty box.
 */
export function useHeroSlides(slides: readonly HeroSlide[], sectionRef: RefObject<HTMLElement | null>) {
  const count = slides.length;
  const [current, setCurrent] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set());
  const [changed, setChanged] = useState(false);
  const [fading, setFading] = useState(false);
  const [auto, setAuto] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const next = count ? (current + 1) % count : 0;
  // Time left on the current slide: kept across pauses, so a resume continues the same slide instead of firing at once
  // (no bunched changes after a hidden tab) or restarting it.
  const left = useRef(HERO_SLIDE_MS);
  // Set by a change of slide: the clock it stops must not take its elapsed time off the NEW slide (only a pause does).
  const switched = useRef(false);

  const go = useCallback((i: number) => {
    setCurrent((c) => { if (c !== i) { setPrevious(c); setFading(true); } return i; });
    setChanged(true);
    left.current = HERO_SLIDE_MS;
    switched.current = true;
  }, []);
  const onReady = useCallback((i: number) => setReady((s) => (s.has(i) ? s : new Set([...s, i]))), []);
  const onFaded = useCallback(() => setFading(false), []);

  const paused = focusInside || offscreen || hidden;
  // The clock: one timeout per slide, measured from when the slide is on screen (and running). When it ends the next photo
  // must already be decoded; if it is not (slow network), the change waits for it and the next slide gets its full time.
  const due = useRef(false);
  const readyNow = useRef(ready);
  useEffect(() => { readyNow.current = ready; }, [ready]);
  useEffect(() => {
    if (!auto || paused) return;
    const start = performance.now();
    const id = window.setTimeout(() => { left.current = 0; due.current = true; if (readyNow.current.has(next)) { due.current = false; go(next); } }, left.current);
    return () => { window.clearTimeout(id); if (switched.current) switched.current = false; else left.current = Math.max(0, left.current - (performance.now() - start)); };
    // `ready` is read (from the ref) when the timeout fires; a later decode is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, paused, current]);
  useEffect(() => {
    if (due.current && !paused && ready.has(next)) { due.current = false; go(next); }
  }, [ready, next, paused, go]);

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
    // Focus pauses only inside the search form.
    const inForm = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("form") && el.contains(t as Node);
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
      if (Math.abs(dx) > 50 && Math.abs(dx) > dy * 1.5) { due.current = false; left.current = HERO_SLIDE_MS; switched.current = true; setCurrent((c) => { const i = (c + (dx < 0 ? 1 : count - 1)) % count; setPrevious(c); setFading(true); setChanged(true); return i; }); }
    };
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    el.addEventListener("touchstart", touchStart, { passive: true });
    el.addEventListener("touchend", touchEnd, { passive: true });
    return () => {
      reduce.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", vis);
      io.disconnect();
      el.removeEventListener("focusin", focusIn);
      el.removeEventListener("focusout", focusOut);
      el.removeEventListener("touchstart", touchStart);
      el.removeEventListener("touchend", touchEnd);
    };
  }, [sectionRef, count]);

  return { current, previous, ready, changed, fading, auto, reduced, paused, next, go, onReady, onFaded };
}

type Rotation = ReturnType<typeof useHeroSlides>;

/**
 * Full-bleed photos of the hero, cross-fading. Instant first paint (AGENTS.md «Carga inmediata»): the first photo is in
 * the first HTML, self-hosted and preloaded from the <head> with the same candidates its <picture> picks (portrait on
 * phones, landscape from 640 px). Later photos mount only when needed (the one on screen, and the next one once the
 * current one is ready and the rotation is automatic). The previous photo stays visible under the new one while it fades in.
 * Owner 2026-12-16: production's hero over the photos (its translucent box gives the contrast), so no veil and no link
 * layer on the photo; the word in the search changes with each photo (RodilloDeEjemplos, controlled).
 */
export function HeroSlidePhotos({ slides, rotation }: { slides: readonly HeroSlide[]; rotation: Rotation }) {
  const { current, previous, ready, fading, auto, paused, reduced, next, onReady, onFaded } = rotation;
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = layer.current, box = el?.parentElement;
    if (!el || !box || reduced) return;
    let frame = 0;
    const move = () => {
      frame = 0;
      const height = box.offsetHeight, spare = el.offsetHeight - height;
      const gone = Math.min(1, Math.max(0, window.scrollY / Math.max(1, height)));
      el.style.transform = gone ? `translate3d(0,${(-gone * spare).toFixed(1)}px,0)` : "";
    };
    const onScroll = () => { frame ||= window.requestAnimationFrame(move); };
    move();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); el.style.transform = ""; };
  }, [reduced]);
  const first = slides[0]?.key;
  if (first) {
    preload(`/hero/slides/${heroSlideStem(first)}-p-960.avif`, { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: srcSet(first, "p", "avif"), imageSizes: SIZES, media: PHONE });
    preload(`/hero/slides/${heroSlideStem(first)}-l-1280.avif`, { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: srcSet(first, "l", "avif"), imageSizes: SIZES, media: NOT_PHONE });
  }
  const blur = first ? HERO_SLIDE_BLUR[first] : undefined;
  return (
    // A tiny blurred copy of the first photo, inline in the HTML (owner 2026-12-12: on a slow phone the hero stayed an empty
    // navy box while the photo downloaded). The real photo covers it as soon as it arrives, as in production.
    <div data-home-hero-slides
      style={blur ? ({ "--hero-blur-p": `url("${blur.p}")`, "--hero-blur-l": `url("${blur.l}")` } as CSSProperties) : undefined}
      className="absolute inset-0 isolate z-0 overflow-hidden bg-[#162543] bg-cover bg-center [background-image:var(--hero-blur-p)] sm:[background-image:var(--hero-blur-l)]">
      <div ref={layer} data-hero-layer className="absolute inset-x-0 top-0 h-[110%] sm:h-[118%]">
      {slides.map((s, i) => {
        const mounted = i === 0 || i === current || i === previous || ready.has(i) || (auto && i === next && ready.has(current));
        return mounted ? (
          <SlidePhoto key={s.key} photo={s.key} first={i === 0} onReady={() => onReady(i)} onFaded={onFaded}
            style={{ "--foco-pc": HERO_SLIDE_FOCUS[s.key] ?? "50% 50%", transitionDuration: `${HERO_FADE_MS}ms`, animationPlayState: paused ? "paused" : undefined } as CSSProperties}
            className={cn("ccr-hero-foto-capa absolute inset-0 h-full w-full object-cover object-center sm:[object-position:var(--foco-pc)]",
              (i === current || i === previous) && "ccr-hero-viva",
              i === current ? cn("z-10 opacity-100 transition-opacity ease-[cubic-bezier(.23,1,.32,1)]", fading && "will-change-[opacity]") : i === previous ? "z-0 opacity-100" : "invisible z-0 opacity-0")} />
        ) : null;
      })}
      </div>
    </div>
  );
}

/** The clock now lives in useHeroSlides (a fixed timeout per slide); kept so callers need no change. */
export function HeroSlideTimer(props: { rotation: Rotation }) {
  void props;
  return null;
}
