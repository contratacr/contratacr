"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SafeImg } from "@/components/ui/safe-img";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { originalDeMiniatura } from "@/lib/r2-image-url";
import { TIPOS_NAVEGAR } from "@/lib/motion/tipos-de-transicion";

// A logo or a share banner (1200×630 is 1.9), not a photo: a camera gives 16:9 (1.78) at most.
const esBanner = (img: HTMLImageElement) => img.naturalWidth > img.naturalHeight * 1.85;

/**
 * Computer result card (owner 2026-12-12, Yelp model): ONE square, rounded photo at the left of the card, with «‹ ›»
 * arrows to pass the photos when there are several. Only real photos reach it (the cards render nothing without them).
 * The photo is a link to the card's page (out of the tab order: the name is the card's one tab stop); the arrows sit
 * above the card's stretched link and do not open the page. `rank` is the navy map-pin number, when the card shows it.
 */
export function ResultSquarePhoto({ photos, href, alt = "", rank, priority = false, en = false, className = "", fallback }: {
  photos: string[];
  href: string;
  alt?: string;
  rank?: number;
  priority?: boolean;
  en?: boolean;
  className?: string;
  /** What fills the box when no photo loads: the initials. */
  fallback?: ReactNode;
}) {
  // A photo whose file is gone leaves the list: the next one takes the place, or the initials.
  const [failed, setFailed] = useState<string[]>([]);
  const list = photos.filter((p) => p && !failed.includes(p));
  const [index, setI] = useState(0);
  const i = Math.min(index, Math.max(0, list.length - 1));
  // A banner-shaped logo («MiPedido», 800×261) lost its ends in the square: banner shapes are shown whole.
  const [wide, setWide] = useState<string | null>(null);
  const box = useRef<HTMLAnchorElement | null>(null);
  const shown = list[i];
  const measure = (img: HTMLImageElement | null | undefined) => { if (img && img.naturalHeight > 0 && esBanner(img)) setWide(shown); };
  const drop = useCallback((img: HTMLImageElement) => {
    // The small copy failed: ProgressiveImage asks for the original first.
    if (!shown || originalDeMiniatura(img.currentSrc || img.src)) return;
    setFailed((f) => (f.includes(shown) ? f : [...f, shown]));
  }, [shown]);
  // Already loaded, or already failed, before React was alive: `onLoad` and `onError` do not come.
  useEffect(() => {
    const img = box.current?.querySelector("img");
    if (img?.complete && img.currentSrc && img.naturalWidth === 0) drop(img);
    if (img?.complete && img.naturalHeight > 0 && esBanner(img)) setWide(shown);
  }, [shown, drop]);
  if (!list.length && !fallback) return null;
  const n = list.length;
  const go = (e: MouseEvent, d: number) => { e.preventDefault(); e.stopPropagation(); setI((i + d + n) % n); };
  const arrow = "ccr-boton-tactil absolute top-1/2 z-20 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-[#162543] shadow-md transition-opacity hover:bg-white focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9] lg:opacity-0 lg:group-hover/sq:opacity-100";
  return (
    <div data-result-square-photo={n} className={`group/sq relative z-10 aspect-square shrink-0 overflow-hidden rounded-xl bg-[#EBF5FB] ${className}`}>
      {/* An in-app navigation, like the name: a full page load forgot the place in the list on the way back. */}
      <Link ref={box} href={href} prefetch={false} transitionTypes={TIPOS_NAVEGAR} tabIndex={-1} aria-hidden="true" className="absolute inset-0 block">
        {/* The first photo paints with the page; the next ones (arrows) fade in over the tinted box. */}
        {!shown ? <span className="absolute inset-0 grid place-items-center text-[44px] font-bold text-[#162543]">{fallback}</span> : <ProgressiveImage key={list[i]} src={list[i]} alt={alt} width={240} height={240} loading={priority && i === 0 ? "eager" : "lazy"} preview={false} fit={wide === shown ? "contain" : "cover"} onLoad={(e) => measure(e.currentTarget)} onError={(e) => drop(e.currentTarget)} wrapperClassName={`absolute inset-0 bg-transparent ${wide === shown ? "p-3" : ""}`} />}
      </Link>
      {rank != null && <span aria-hidden="true" className="absolute left-2 top-2 z-20 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#162543] text-[10px] font-bold text-white ring-2 ring-white">{rank}</span>}
      {n > 1 && (
        <>
          {i > 0 && (
            <button type="button" onClick={(e) => go(e, -1)} aria-label={en ? "Previous photo" : "Foto anterior"} className={`${arrow} left-2`}>
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
          )}
          <button type="button" onClick={(e) => go(e, 1)} aria-label={en ? "Next photo" : "Foto siguiente"} className={`${arrow} right-2`}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
          <span aria-hidden="true" className="absolute bottom-2 right-2 z-20 rounded-full bg-[#162543]/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">{i + 1}/{n}</span>
        </>
      )}
    </div>
  );
}

/**
 * Row of up to 4 small square work photos under the meta lines of a computer result card (Yelp model). When there are
 * more photos than fit, the last square carries `moreLabel` («Ver portafolio», «Ver fotos») over a dark overlay. Nothing
 * without photos. Decorative links to the card's page (the name stays the card's tab stop).
 */
export function ResultThumbRow({ photos, total, href, moreLabel, className = "" }: { photos: string[]; total: number; href: string; moreLabel: string; className?: string }) {
  const list = photos.filter(Boolean).slice(0, 4);
  if (!list.length) return null;
  const more = total > list.length;
  return (
    <div data-result-thumb-row={list.length} className={`relative z-10 flex gap-1.5 ${className}`}>
      {list.map((src, k) => (
        <Link key={`${k}-${src}`} href={href} prefetch={false} transitionTypes={TIPOS_NAVEGAR} tabIndex={-1} aria-hidden="true" className="relative block h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#EBF5FB]">
          <SafeImg src={src} alt="" width={64} height={64} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
          {more && k === list.length - 1 && (
            <span data-result-thumb-row-more className="absolute inset-0 flex items-center justify-center bg-[#162543]/65 px-1 text-center text-[11px] font-bold leading-tight text-white">{moreLabel}</span>
          )}
        </Link>
      ))}
    </div>
  );
}
