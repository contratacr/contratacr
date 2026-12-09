"use client";

// The pin card of the phone results map (owner 2026-12-09, Yelp app): tapping a pin lowers the results sheet to its peek
// stop and shows a floating card above it, inside a horizontal carousel of every result on the map (the neighbours peek at
// the edges). Swiping selects the next pin and the map pans gently to it; tapping a pin scrolls the carousel to its card;
// tapping the card opens the profile; tapping the empty map closes it and gives the sheet back its stop. Shared by the
// professionals map (search-map-panel.tsx) and the places map (places-map.tsx) through normalized items.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { MapPin, Star } from "lucide-react";

export type MapCardItem = {
  /** Selection key: the same id the map uses for the pin (proId, place id). */
  id: string;
  name: string;
  href: string;
  rating?: number | null;
  reviewCount?: number;
  /** Category line (grey). */
  sub?: string;
  /** «2,3 km • Escazú» or the zone alone. */
  meta?: string;
  /** One extra line: response time, open now… (only when the data exists). */
  extra?: string;
  extraTone?: "open" | "closed";
  /** A real photo of the business/professional; without one, no image at all (never a placeholder). */
  photo?: string | null;
  /** The primary action (WhatsApp for professionals, «Ver negocio» or the place's main action). */
  cta?: ReactNode;
};

type SheetDetail = { top?: number; list?: boolean };

// Read by the maps' «ccr:sheet-change» handlers: while the card is open, the sheet movement it causes must not re-frame
// (zoom/pan) the map away from the selected pin.
let cardOpen = false;
export function isMapCardOpen() {
  return cardOpen;
}

/** The sheet is above its peek stop (mid or full) when its top edge is higher than ~62% of the screen. */
const raised = (top: number) => top < window.innerHeight * 0.62;
const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const sheetTopNow = () => (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop;

const CAROUSEL_CSS =
  ".ccr-mcards{scrollbar-width:none;-ms-overflow-style:none;scroll-padding-inline:24px;overscroll-behavior-x:contain;}" +
  ".ccr-mcards::-webkit-scrollbar{display:none;}" +
  ".ccr-mcwrap{transition:bottom .32s cubic-bezier(.34,1.3,.64,1);}" +
  ".ccr-mcwrap.is-in{animation:ccr-mc-in .38s cubic-bezier(.34,1.4,.64,1) both;}" +
  "@keyframes ccr-mc-in{from{transform:translateY(28px) scale(.97);}to{transform:none;}}" +
  "@media (prefers-reduced-motion: reduce){.ccr-mcwrap{transition:none;}.ccr-mcwrap.is-in{animation:none;}}";

export function MapResultCarousel({
  en,
  items,
  activeId,
  onSelect,
  onOpen,
  onClose,
  onReveal,
  containerRef,
}: {
  en: boolean;
  items: MapCardItem[];
  /** The selected result; null = closed. */
  activeId: string | null;
  /** The person swiped to another card. */
  onSelect: (id: string) => void;
  onOpen: (item: MapCardItem) => void;
  /** Closed from here (the sheet was raised, Escape). */
  onClose: () => void;
  /** After the card is laid out: bring the pin into the band between the top of the map and the card (container px). */
  onReveal: (id: string, cardTop: number) => void;
  /** The map's wrapper: the card sits above the part of it the sheet covers. */
  containerRef: RefObject<HTMLElement | null>;
}) {
  const open = activeId !== null && items.some((it) => it.id === activeId);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const lastTopRef = useRef<number | undefined>(undefined);
  const prevViewRef = useRef<"mid" | null>(null);
  const skipRestoreRef = useRef(false);
  const programmaticAtRef = useRef(0);
  const settleRef = useRef<number | null>(null);
  const activeRef = useRef(activeId);
  const onCloseRef = useRef(onClose);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    activeRef.current = activeId;
    onCloseRef.current = onClose;
    onSelectRef.current = onSelect;
  });
  // Shown once the sheet has reached its peek stop (or right away when it was already there); `bottom` keeps the card
  // 12px above the sheet's top edge. Both are set from callbacks (sheet events, timers), never during render.
  const [shown, setShown] = useState(false);
  const [bottom, setBottom] = useState(12);
  const shownRef = useRef(shown);
  useEffect(() => { shownRef.current = shown; }, [shown]);
  const measureBottom = (top: number | undefined) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || typeof top !== "number") return 12;
    return Math.max(12, Math.round(box.bottom - Math.min(top, box.bottom)) + 12);
  };
  const measureRef = useRef(measureBottom);
  useEffect(() => { measureRef.current = measureBottom; });

  // Where the sheet is: always tracked, so opening knows whether the sheet must go down (and come back up later).
  useEffect(() => {
    lastTopRef.current = sheetTopNow();
    const onSheet = (event: Event) => {
      const top = (event as CustomEvent<SheetDetail>).detail?.top;
      if (typeof top !== "number") return;
      lastTopRef.current = top;
      if (!cardOpen) return;
      // The sheet reached peek: show the card above it. Raised by the person while the card is open: close it, sheet stays.
      if (!raised(top)) { setBottom(measureRef.current(top)); setShown(true); }
      else if (!prevViewRef.current || shownRef.current) { skipRestoreRef.current = true; onCloseRef.current(); }
    };
    window.addEventListener("ccr:sheet-change", onSheet);
    return () => window.removeEventListener("ccr:sheet-change", onSheet);
  }, []);

  // Open: lower the sheet to peek (when it is higher). Close: give it back its stop, unless the person moved it.
  useLayoutEffect(() => {
    if (!open) return;
    cardOpen = true;
    skipRestoreRef.current = false;
    const top = lastTopRef.current;
    const lower = !!window.matchMedia?.("(max-width: 1023px)").matches && typeof top === "number" && raised(top);
    prevViewRef.current = lower ? "mid" : null;
    if (lower) window.dispatchEvent(new CustomEvent("ccr:set-search-view", { detail: { view: "map" } }));
    // Already at peek: right away. Lowering: the sheet event shows it; this is the backstop if no sheet answers.
    const id = window.setTimeout(() => { setBottom(measureRef.current(lastTopRef.current)); setShown(true); }, lower ? 450 : 0);
    return () => {
      window.clearTimeout(id);
      cardOpen = false;
      setShown(false);
      const restore = prevViewRef.current;
      prevViewRef.current = null;
      if (restore && !skipRestoreRef.current) window.dispatchEvent(new CustomEvent("ccr:set-search-view", { detail: { view: restore } }));
    };
  }, [open]);

  useEffect(() => () => { cardOpen = false; }, []);

  // Escape closes the card.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Pin → card: scroll the carousel to the selected card (instantly the first time, smoothly after).
  const firstScrollRef = useRef(true);
  useLayoutEffect(() => {
    if (!open) { firstScrollRef.current = true; return; }
    const scroller = scrollerRef.current;
    const card = scroller?.querySelector<HTMLElement>(`[data-map-card="${CSS.escape(activeId ?? "")}"]`);
    if (!scroller || !card) return;
    const left = card.offsetLeft - (scroller.clientWidth - card.offsetWidth) / 2;
    if (Math.abs(scroller.scrollLeft - left) < 2) { firstScrollRef.current = false; return; }
    programmaticAtRef.current = Date.now();
    scroller.scrollTo({ left, behavior: firstScrollRef.current || reducedMotion() ? "auto" : "smooth" });
    firstScrollRef.current = false;
  }, [open, activeId, shown]);

  // Card → pin: once the card is placed, the map brings the pin into view above it.
  useEffect(() => {
    if (!open || !shown || !activeId) return;
    const id = window.requestAnimationFrame(() => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      // offsetTop, not the on-screen rect: the entrance animation is still moving the card.
      onReveal(activeId, wrap.offsetTop);
    });
    return () => window.cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown, activeId]);

  // Swipe: when the scroll settles, the card in the middle is the selection.
  const onScroll = () => {
    if (settleRef.current) window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      settleRef.current = null;
      if (Date.now() - programmaticAtRef.current < 700) return;
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const center = scroller.scrollLeft + scroller.clientWidth / 2;
      let best: HTMLElement | null = null;
      let dist = Infinity;
      for (const el of scroller.querySelectorAll<HTMLElement>("[data-map-card]")) {
        const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - center);
        if (d < dist) { dist = d; best = el; }
      }
      const id = best?.dataset.mapCard;
      if (id && id !== activeRef.current) onSelectRef.current(id);
    }, 110);
  };

  if (!open || !shown) return <style dangerouslySetInnerHTML={{ __html: CAROUSEL_CSS }} />;

  const reviewsWord = (n: number) => (en ? (n === 1 ? "review" : "reviews") : n === 1 ? "reseña" : "reseñas");

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CAROUSEL_CSS }} />
      <div
        ref={wrapRef}
        className="ccr-mcwrap is-in absolute inset-x-0 z-30 lg:hidden"
        style={{ bottom }}
        role="region"
        aria-label={en ? "Results on the map" : "Resultados en el mapa"}
        data-map-carousel
      >
        <div ref={scrollerRef} onScroll={onScroll} className="ccr-mcards flex snap-x snap-mandatory items-end gap-2 overflow-x-auto px-6 pb-1 pt-2">
          {items.map((item) => {
            const rating = item.rating != null && (item.reviewCount ?? 0) > 0 ? item.rating : null;
            const full = rating != null ? Math.round(rating) : 0;
            return (
              <div
                key={item.id}
                data-map-card={item.id}
                aria-current={item.id === activeId ? "true" : undefined}
                onClick={() => onOpen(item)}
                className="w-[calc(100%-32px)] max-w-[440px] shrink-0 cursor-pointer snap-center rounded-2xl bg-white p-3.5 text-left shadow-[0_12px_32px_-10px_rgba(15,23,42,0.38),0_2px_8px_rgba(15,23,42,0.10)]"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <a
                      href={item.href}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpen(item); }}
                      className="block break-words text-[16px] font-extrabold leading-snug text-[#162543]"
                    >
                      {item.name}
                    </a>
                    {rating != null && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] leading-tight">
                        <span className="flex shrink-0 items-center gap-0.5" aria-hidden>
                          {[0, 1, 2, 3, 4].map((i) => (
                            <Star key={i} className={`h-3.5 w-3.5 ${i < full ? "fill-[#f59e0b] text-[#f59e0b]" : "fill-[#e5e7eb] text-[#e5e7eb]"}`} />
                          ))}
                        </span>
                        <span className="font-bold text-[#162543]">{rating.toFixed(1)}</span>
                        <span className="text-[#5f6f86]">({item.reviewCount} {reviewsWord(item.reviewCount ?? 0)})</span>
                      </div>
                    )}
                    {item.sub && <p className="mt-1 break-words text-[13px] leading-snug text-[#5f6f86]">{item.sub}</p>}
                    {item.meta && (
                      <p className="mt-1 flex items-start gap-1 text-[13px] leading-snug text-[#5f6f86]">
                        <MapPin className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">{item.meta}</span>
                      </p>
                    )}
                    {item.extra && (
                      <p className={`mt-1 break-words text-[13px] font-bold leading-snug ${item.extraTone === "open" ? "text-[#047857]" : item.extraTone === "closed" ? "text-[#b91c1c]" : "text-[#5f6f86]"}`}>{item.extra}</p>
                    )}
                  </div>
                  {item.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.photo} alt="" loading="lazy" decoding="async" className="h-[84px] w-[84px] shrink-0 rounded-xl bg-[#eef2f6] object-cover" />
                  )}
                </div>
                {item.cta && (
                  <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                    {item.cta}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
