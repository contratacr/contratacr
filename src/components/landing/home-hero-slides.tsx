"use client";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { preload } from "react-dom";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { HERO_SLIDE_BLUR } from "@/lib/visuals/hero-slide-blur";

/** `key` names the photo too: public/hero/slides/<key>-<p|l>-<width>.<avif|webp> (scripts/generate-home-hero-slides.mjs). */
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
      {/* Legibility on any photo (owner 2026-12-09), even a white wall: a 20 % veil everywhere, darker at the top for the
          progress bars and at the bottom for the caption chip and the panel. With the panel's own 45 % black, white text
          over a pure white photo still reaches about 5:1 (WCAG AA 4.5:1). */}
      <span aria-hidden className="absolute inset-0 z-20 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.2)_22%,rgba(0,0,0,0.2)_50%,rgba(0,0,0,0.6)_100%)]" />
      {slide && <Link href={slide.href} prefetch={false} tabIndex={-1} aria-hidden data-hero-slide-link={slide.key} className="absolute inset-0 z-30" />}
    </div>
  );
}

/**
 * Progress bars at the top of the hero, like stories (owner 2026-12-09): one thin rounded segment per slide, white for the
 * slides already shown, a 40 % white track for the rest, and the current one filling over the slide's time. They are in
 * the first HTML and the current one fills from the first paint (the CSS animation needs no JavaScript); the rotation
 * moves on when it ends. Paused with the rotation; tapping a segment jumps to it. Hidden with reduced motion.
 */
export function HeroSlideBars({ slides, rotation, className }: { slides: readonly HeroSlide[]; rotation: Rotation; className?: string }) {
  const { current, reduced, paused, go, advance } = rotation;
  const anima = slides.length > 1 && !reduced;
  return (
    <div className={cn("flex items-center gap-1 motion-reduce:hidden", className)} data-hero-slide-bars="">
      {slides.map((s, i) => (
        <button key={s.key} type="button" aria-label={s.title} aria-current={i === current ? "true" : undefined} onClick={() => go(i)} className="min-w-0 flex-1 py-2">
          <span className="block h-[3px] overflow-hidden rounded-full bg-white/40 shadow-[0_1px_3px_rgba(0,0,0,0.45)]">
            <span
              key={i === current ? `on-${current}` : "off"}
              className={cn("block h-full rounded-full bg-white", i < current ? "w-full" : "w-0")}
              style={i === current && anima ? { animation: `ccr-hero-progress ${HERO_SLIDE_MS}ms linear forwards`, animationPlayState: paused ? "paused" : "running" } : undefined}
              onAnimationEnd={i === current && anima ? advance : undefined}
            />
          </span>
        </button>
      ))}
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

/**
 * Animated hint inside the empty search field (owner 2026-12-14, like Airbnb or Uber Eats): «Busque electricistas», with the
 * word following the photo. «Busque» is static; only the word moves, as a vertical ticker (owner 2026-12-15): the current
 * word slides up and fades out while the next one rises from below into place, 400 ms ease-out, transform and opacity only.
 * Every word sits in the same grid cell of a clipped slot (overflow hidden), so nothing reflows and no word shows outside
 * it. The slot is as wide as the longest word, and «Busque» + the longest word fits one line at 320 px (it would wrap,
 * never cut, on anything narrower). Words that are neither entering nor leaving wait below with no transition.
 * prefers-reduced-motion: instant swap. Decorative (aria-hidden): the input keeps its own stable label. The first word is
 * in the server HTML. While the field has focus a static hint replaces it; with text in the field the caller does not
 * render it.
 */
export function HeroSlidePlaceholder({ slides, rotation, prefix, focused, focusedText, className }: {
  slides: readonly HeroSlide[]; rotation: Rotation; prefix: string; focused: boolean; focusedText: string; className?: string;
}) {
  const { current, previous } = rotation;
  if (focused) return <span aria-hidden className={cn("flex items-center", className)}><span className="min-w-0 break-words leading-tight">{focusedText}</span></span>;
  return (
    <span aria-hidden data-hero-slide-placeholder="" className={cn("flex items-center", className)}>
      <span className="min-w-0 break-words leading-tight">
        {prefix}{" "}
        <span className="inline-grid max-w-full overflow-hidden align-bottom">
          {slides.map((s, i) => (
            <span key={s.key} data-hero-slide-word={i === current ? s.key : undefined}
              className={cn("col-start-1 row-start-1 min-w-0 break-words",
                i === current || i === previous
                  ? "transition-[opacity,translate] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[translate,opacity] motion-reduce:transition-none"
                  : "invisible translate-y-full opacity-0",
                i === current ? "translate-y-0 opacity-100" : i === previous ? "-translate-y-full opacity-0" : undefined)}>
              {s.title}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}
