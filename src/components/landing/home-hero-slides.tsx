"use client";
import { useCallback, useState } from "react";
import { preload } from "react-dom";
import { Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** `key` names the photo too: public/hero/slides/<key>-<p|l>-<width>.<avif|webp> (scripts/generate-home-hero-slides.mjs). */
export type HeroSlide = { key: string; title: string; button: string; href: string };

const SLIDE_MS = 6000;
// Two cuts of every photo: portrait 4:5 for phones (box 500 px tall), landscape 16:9 for tablets (640-1023 px).
const PHONE = "(max-width: 639px)";
const TABLET = "(min-width: 640px) and (max-width: 1023px)";
const COMPUTER = "(min-width: 1024px)";
const EMPTY_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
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
      {/* Computers get the other hero (the whole section is lg:hidden): a hidden <img> still downloads, so 1 px there. */}
      <source media={COMPUTER} srcSet={EMPTY_PIXEL} />
      <source media={PHONE} type="image/avif" srcSet={srcSet(photo, "p", "avif")} sizes={SIZES} />
      <source media={PHONE} type="image/webp" srcSet={srcSet(photo, "p", "webp")} sizes={SIZES} />
      <source type="image/avif" srcSet={srcSet(photo, "l", "avif")} sizes={SIZES} />
      <img ref={ref} src={first ? `/hero/slides/${photo}-l-1280.webp` : undefined} srcSet={first ? srcSet(photo, "l", "webp") : undefined} sizes={first ? SIZES : undefined} width={1280} height={720}
        alt="" aria-hidden fetchPriority={first ? "high" : "low"} decoding={first ? "sync" : "async"} onLoad={onReady} className={className} />
    </picture>
  );
}

/**
 * Phone hero with the directory on (owner 2026-11-26, like Yelp): photos that cross-fade with a slow zoom, each with its
 * own headline and one search button, and progress bars that fill while each photo is shown. Tapping a bar jumps to it.
 *
 * Instant first paint (owner 2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the slides come with the first HTML
 * (no database, no Suspense), the first photo is self-hosted and preloaded from the <head> with the same candidates the
 * <picture> picks, and the first headline and button are drawn without any entry animation. Only later changes animate.
 * The next photo is mounted (hidden) before its turn, so the browser loads the same file the slide will show.
 */
export function HomeHeroSlides({ slides }: { slides: HeroSlide[] }) {
  const [current, setCurrent] = useState(0);
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set());
  const [changed, setChanged] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const count = slides.length;
  const next = count ? (current + 1) % count : 0;

  const first = slides[0]?.key;
  if (first) {
    preload(`/hero/slides/${first}-p-960.avif`, { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: srcSet(first, "p", "avif"), imageSizes: SIZES, media: PHONE });
    preload(`/hero/slides/${first}-l-1280.avif`, { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: srcSet(first, "l", "avif"), imageSizes: SIZES, media: TABLET });
  }

  const markReady = useCallback((i: number) => setReady((s) => (s.has(i) ? s : new Set([...s, i]))), []);
  const go = (i: number) => { setChanged(true); setWaiting(false); setCurrent(i); };
  // At the end of a slide's time, move on only when the next photo is ready; otherwise as soon as it loads (onReady).
  const advance = () => (ready.has(next) ? go(next) : setWaiting(true));

  if (!count) return null;
  const slide = slides[current]!;
  return (
    <section data-home-hero-slides className="relative isolate h-[500px] overflow-hidden bg-[#162543] text-white">
      {slides.map((s, i) => {
        // Mounted: the first photo always, the one on screen, and the next one once the current one is ready.
        const mounted = i === 0 || i === current || ready.has(i) || (i === next && ready.has(current));
        return mounted ? (
          <SlidePhoto key={s.key} photo={s.key} first={i === 0} onReady={() => { markReady(i); if (waiting && i === next) go(i); }}
            className={cn("absolute inset-0 h-full w-full object-cover transition-[opacity] duration-[900ms] ease-out",
              i === current ? "opacity-100 motion-safe:animate-[ccr-hero-zoom_7s_ease-out_forwards]" : "opacity-0")} />
        ) : null;
      })}
      <span aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgba(10,20,40,0.78)_0%,rgba(10,20,40,0.3)_45%,rgba(10,20,40,0.1)_80%,rgba(10,20,40,0.45)_100%)]" />

      {/* Progress bars, like stories: the current one fills over the slide's time. */}
      <div className="absolute inset-x-4 top-[136px] z-10 flex gap-1.5">
        {slides.map((s, i) => (
          <button key={s.key} type="button" aria-label={s.button} onClick={() => go(i)} className="h-4 flex-1 py-1.5">
            <span className="block h-1 w-full overflow-hidden rounded-full bg-white/40 shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
              <span
                className={cn("block h-full rounded-full bg-white", i < current ? "w-full" : "w-0")}
                style={i === current ? { animation: `ccr-hero-progress ${SLIDE_MS}ms linear forwards` } : undefined}
                onAnimationEnd={i === current ? advance : undefined}
              />
            </span>
          </button>
        ))}
      </div>

      {/* The first headline is painted as it is; only a slide change slides the new text in. */}
      <div key={slide.key} data-hero-slide-text className={cn("absolute inset-x-0 bottom-0 z-10 px-5 pb-7", changed && "motion-safe:animate-[ccr-hero-text_600ms_ease-out]")}>
        <h1 className="break-words text-[clamp(1.25rem,5.6vw,2.2rem)] font-extrabold leading-[1.15] tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)]" data-titular-portada="">{slide.title}</h1>
        <Link href={slide.href} prefetch={false} data-hero-slide-search={slide.key} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#009FD9] px-5 text-[15px] font-bold text-white shadow-[0_8px_22px_rgba(0,159,217,0.35)]">
          <Search className="h-4 w-4" strokeWidth={2.4} aria-hidden />{slide.button}
        </Link>
      </div>
    </section>
  );
}
