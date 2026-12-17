"use client";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { preload } from "react-dom";
import { cn } from "@/lib/utils";
import { HERO_SLIDE_BLUR } from "@/lib/visuals/hero-slide-blur";
import { heroSlideStem } from "@/components/landing/home-hero-photos";

/** `key` names the photo too: public/hero/slides/<key>-<rev>-<p|l>-<width>.<avif|webp> (heroSlideStem, scripts/generate-home-hero-slides.mjs). */
/** `title` is the short name on the caption chip; `icon` is drawn by the server (section-visuals.ts). */
export type HeroSlide = { key: string; title: string; href: string; icon?: ReactNode };

export const HERO_SLIDE_MS = 2200; // owner 2026-12-14: «que pasen más rápido» (was 3000)
// Two cuts of every photo: portrait 4:5 for phones (< 640 px), landscape 16:9 for tablets and computers.
// The phone source comes first, so a computer never downloads a portrait cut and a phone never a landscape one.
const PHONE = "(max-width: 639px)";
const NOT_PHONE = "(min-width: 640px)";
const SHAPES = { p: [640, 960, 1280], l: [1280, 2048] } as const;
const SIZES = "100vw";
const srcSet = (key: string, shape: keyof typeof SHAPES, format: "avif" | "webp") =>
  SHAPES[shape].map((w) => `/hero/slides/${heroSlideStem(key)}-${shape}-${w}.${format} ${w}w`).join(", ");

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
      img.src = `/hero/slides/${heroSlideStem(photo)}-l-1280.webp`;
    }
    if (img.complete && img.naturalWidth > 0) onReady();
  }, [first, photo, onReady]);
  return (
    <picture>
      <source media={PHONE} type="image/avif" srcSet={srcSet(photo, "p", "avif")} sizes={SIZES} />
      <source media={PHONE} type="image/webp" srcSet={srcSet(photo, "p", "webp")} sizes={SIZES} />
      <source type="image/avif" srcSet={srcSet(photo, "l", "avif")} sizes={SIZES} />
      <img ref={ref} src={first ? `/hero/slides/${heroSlideStem(photo)}-l-1280.webp` : undefined} srcSet={first ? srcSet(photo, "l", "webp") : undefined} sizes={first ? SIZES : undefined} width={1280} height={720}
        alt="" aria-hidden fetchPriority={first ? "high" : "low"} decoding={first ? "sync" : "async"} onLoad={onReady} className={className} />
    </picture>
  );
}

/**
 * Rotation state of the home hero slides (directory on, owner 2026-12-09). The progress segment of the current slide drives
 * the change (its animation end calls `advance`), so pausing that animation pauses everything:
 * - pointer over the hero, focus inside it (the search and its lists), the hero off-screen or the tab hidden pause it;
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
    // Only the panel (search) pauses on hover: the photo covers the whole width, so a pointer resting anywhere on it would
    // stop the rotation on computers. Focus pauses only inside the search form.
    const inPanel = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("[data-hero-panel]");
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
 * Owner 2026-12-16: production's hero over the photos (its translucent box gives the contrast), so no veil and no link
 * layer on the photo; the word in the search changes with each photo (RodilloDeEjemplos, controlled).
 */
export function HeroSlidePhotos({ slides, rotation }: { slides: readonly HeroSlide[]; rotation: Rotation }) {
  const { current, previous, ready, auto, next, onReady } = rotation;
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
      {slides.map((s, i) => {
        const mounted = i === 0 || i === current || i === previous || ready.has(i) || (auto && i === next && ready.has(current));
        return mounted ? (
          <SlidePhoto key={s.key} photo={s.key} first={i === 0} onReady={() => onReady(i)}
            className={cn("ccr-hero-foto-capa absolute inset-0 h-full w-full object-cover",
              i === current ? "z-10 opacity-100 transition-opacity duration-[450ms] ease-out" : i === previous ? "z-0 opacity-100" : "invisible z-0 opacity-0")} />
        ) : null;
      })}
    </div>
  );
}

/**
 * Clock of the rotation (the story bars were removed 2026-12-12 and took the clock with them, so the photos stopped moving):
 * an invisible element whose CSS animation lasts one slide; its end moves to the next one. Pausing the animation pauses the
 * rotation (pointer on the search, focus in the form, hero off-screen, tab hidden). Nothing runs with reduced motion.
 */
export function HeroSlideTimer({ rotation }: { rotation: Rotation }) {
  const { current, auto, paused, advance } = rotation;
  if (!auto) return null;
  return (
    <span key={current} aria-hidden data-hero-slide-timer="" className="pointer-events-none invisible absolute h-px w-px"
      style={{ animation: `ccr-hero-progress ${HERO_SLIDE_MS}ms linear forwards`, animationPlayState: paused ? "paused" : "running" }}
      onAnimationEnd={advance} />
  );
}
