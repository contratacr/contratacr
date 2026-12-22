"use client";

// The pin card of the phone results map (owner 2026-12-09, Yelp app): tapping a pin lowers the results sheet to its peek
// stop and shows a floating card above it, inside a horizontal carousel of every result on the map (the neighbours peek at
// the edges). Swiping selects the next pin and the map pans gently to it; tapping a pin scrolls the carousel to its card;
// tapping the card opens the profile; tapping the empty map closes it and gives the sheet back its stop. Shared by the
// professionals map (search-map-panel.tsx) and the places map (places-map.tsx) through normalized items.
// A pan or zoom by the person hides the carousel (fade + slide down, 200 ms); the next pin tap brings it back.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { MapPin, Phone, Star } from "lucide-react";
import { DirectionsIcon } from "@/components/icons/directions-icon";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { BusinessAvatar } from "@/components/directory/business-avatar";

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
  /** A real photo of the business/professional; a professional without one shows no image. */
  photo?: string | null;
  /** A business: its logo (wins over the photo), else its monogram when there is no photo either. */
  business?: { verticalId: string; logo?: string | null } | null;
  /** The primary action (WhatsApp / Ver perfil for professionals; WhatsApp, Llamar or Cómo llegar for businesses). */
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

// The scroller pads the cards vertically (SHADOW_PAD) so their soft shadow is never clipped by its overflow; the wrapper
// is lowered by the same amount, so the card itself still sits 12px above the sheet.
const SHADOW_PAD = 20;
const CAROUSEL_CSS =
  ".ccr-mcards{scrollbar-width:none;-ms-overflow-style:none;scroll-padding-inline:24px;overscroll-behavior-x:contain;}" +
  ".ccr-mcards::-webkit-scrollbar{display:none;}" +
  // Movimiento 2026-12-16: `bottom` is never animated (layout); only opacity and transform move.
  ".ccr-mcwrap{transition:opacity .2s var(--ease-ccr,cubic-bezier(.23,1,.32,1)),transform .2s var(--ease-ccr,cubic-bezier(.23,1,.32,1));}" +
  // C8, the peek card under the selected pin: it slides up from its own height (300 ms, house easing), no bounce or
  // scale. «backwards» fill only, so the hide transform below still applies afterwards.
  ".ccr-mcwrap.is-in{animation:ccr-mc-in .3s var(--ease-ccr,cubic-bezier(.23,1,.32,1)) backwards;}" +
  ".ccr-mcwrap.is-away{opacity:0;transform:translateY(24px);pointer-events:none;}" +
  "@keyframes ccr-mc-in{from{transform:translateY(100%);}to{transform:none;}}" +
  "@media (prefers-reduced-motion: reduce){.ccr-mcwrap{transition:none;}.ccr-mcwrap.is-in{animation:none;}.ccr-mcwrap.is-away{transform:none;}}";

/** A business's direct action on the pin card, with the same data-place-action ids as the result card buttons. */
export function PlaceActionButton({ action }: { action: { id: "whatsapp" | "call" | "maps"; label: string; href: string; external: boolean } }) {
  const Icon = action.id === "call" ? Phone : action.id === "maps" ? DirectionsIcon : null;
  return (
    <a
      href={action.href}
      data-place-action={action.id}
      {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-full px-4 text-center text-[14px] font-extrabold text-white ${action.id === "whatsapp" ? "ccr-boton-whatsapp" : "bg-[#009FD9]"}`}
    >
      {action.id === "whatsapp" ? <WhatsAppLogo className="h-4 w-4 shrink-0" /> : Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
      {action.label}
    </a>
  );
}

export function MapResultCarousel({
  en,
  items,
  activeId,
  onSelect,
  onPreview,
  onOpen,
  onClose,
  onReveal,
  containerRef,
  away = false,
}: {
  en: boolean;
  items: MapCardItem[];
  /** The selected result; null = closed. */
  activeId: string | null;
  /** The person swiped to another card. */
  onSelect: (id: string) => void;
  /** Swiping: light up this pin now (no pan, no selection yet). */
  onPreview?: (id: string) => void;
  onOpen: (item: MapCardItem) => void;
  /** Closed from here (the sheet was raised, Escape). */
  onClose: () => void;
  /** After the card is laid out: bring the pin into the band between the top of the map and the card (container px). */
  onReveal: (id: string, cardTop: number) => void;
  /** The map's wrapper: the card sits above the part of it the sheet covers. */
  containerRef: RefObject<HTMLElement | null>;
  /** The person is moving the map: the carousel fades out (it stays selected and comes back on the next pin tap). */
  away?: boolean;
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
  const onPreviewRef = useRef(onPreview);
  useEffect(() => {
    activeRef.current = activeId;
    onCloseRef.current = onClose;
    onSelectRef.current = onSelect;
    onPreviewRef.current = onPreview;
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
    // The panel as it is really drawn, when higher than reported: on Safari the card's buttons ended up behind it.
    const panel = document.querySelector<HTMLElement>(".ccr-search-bottom-sheet")?.getBoundingClientRect();
    if (panel && panel.height > 0 && panel.top < top) top = panel.top;
    return Math.max(12, Math.round(box.bottom - Math.min(top, box.bottom)) + 12) - SHADOW_PAD;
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

  // Measured again once the panel has finished moving.
  useEffect(() => {
    if (!open || !shown) return;
    const ids = [120, 450, 900].map((ms) => window.setTimeout(() => setBottom(measureRef.current(lastTopRef.current)), ms));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [open, shown, activeId]);

  // The labels under the pins avoid the card (pins.ts reads [data-map-cover]): re-run them when it shows, hides or moves.
  useEffect(() => {
    const id = window.setTimeout(() => window.dispatchEvent(new Event("ccr:map-covers")), 360);
    window.dispatchEvent(new Event("ccr:map-covers"));
    return () => window.clearTimeout(id);
  }, [open, shown, away, bottom]);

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

  // Card nearest to the middle of the scroller right now.
  const centerCardId = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return null;
    const center = scroller.scrollLeft + scroller.clientWidth / 2;
    let best: HTMLElement | null = null;
    let dist = Infinity;
    for (const el of scroller.querySelectorAll<HTMLElement>("[data-map-card]")) {
      const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - center);
      if (d < dist) { dist = d; best = el; }
    }
    return best?.dataset.mapCard ?? null;
  };
  // Owner 2026-12-09 («dura mucho el cambiar el pin»): while the finger swipes, the pin of the card in the middle lights
  // up at once (one check per frame); the selection and the map pan still wait for the scroll to settle.
  const previewFrameRef = useRef<number | null>(null);
  const previewedRef = useRef<string | null>(null);
  // Swipe: when the scroll settles, the card in the middle is the selection.
  const onScroll = () => {
    if (previewFrameRef.current == null && Date.now() - programmaticAtRef.current >= 700) {
      previewFrameRef.current = window.requestAnimationFrame(() => {
        previewFrameRef.current = null;
        const id = centerCardId();
        if (id && id !== previewedRef.current) { previewedRef.current = id; onPreviewRef.current?.(id); }
      });
    }
    if (settleRef.current) window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      settleRef.current = null;
      if (Date.now() - programmaticAtRef.current < 700) return;
      const id = centerCardId();
      previewedRef.current = null;
      if (id && id !== activeRef.current) onSelectRef.current(id);
    }, 90);
  };

  if (!open || !shown) return <style dangerouslySetInnerHTML={{ __html: CAROUSEL_CSS }} />;

  const reviewsWord = (n: number) => (en ? (n === 1 ? "review" : "reviews") : n === 1 ? "reseña" : "reseñas");

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CAROUSEL_CSS }} />
      <div
        ref={wrapRef}
        className={`ccr-mcwrap is-in absolute inset-x-0 z-30 lg:hidden${away ? " is-away" : ""}`}
        style={{ bottom }}
        role="region"
        aria-label={en ? "Results on the map" : "Resultados en el mapa"}
        aria-hidden={away || undefined}
        data-map-carousel
      >
        {/* Every card as tall as the tallest one (items-stretch), its buttons pinned to the bottom (mt-auto): the buttons row
            sits at the same height on every card; long names wrap, never cut (owner 2026-12-21). */}
        <div ref={scrollerRef} onScroll={onScroll} className="ccr-mcards flex snap-x snap-mandatory items-stretch gap-2 overflow-x-auto px-6" style={{ paddingTop: SHADOW_PAD, paddingBottom: SHADOW_PAD }}>
          {items.map((item) => {
            const rating = item.rating != null && (item.reviewCount ?? 0) > 0 ? item.rating : null;
            const full = rating != null ? Math.round(rating) : 0;
            return (
              <div
                key={item.id}
                data-map-card={item.id}
                data-map-cover
                aria-current={item.id === activeId ? "true" : undefined}
                onClick={() => onOpen(item)}
                className="flex w-[calc(100%-32px)] max-w-[440px] shrink-0 cursor-pointer flex-col snap-center rounded-2xl bg-white px-3 pb-3 pt-2.5 text-left shadow-lg"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <a
                      href={item.href}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpen(item); }}
                      className="block break-words text-[15px] font-extrabold leading-tight text-[#162543]"
                    >
                      {item.name}
                    </a>
                    {rating != null && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] leading-tight">
                        <span className="flex shrink-0 items-center gap-0.5" aria-hidden>
                          {[0, 1, 2, 3, 4].map((i) => (
                            <Star key={i} className={`h-3 w-3 ${i < full ? "fill-[#f59e0b] text-[#f59e0b]" : "fill-[#e5e7eb] text-[#e5e7eb]"}`} />
                          ))}
                        </span>
                        <span className="font-bold text-[#162543]">{rating.toFixed(1)}</span>
                        <span className="text-[#5f6f86]">({item.reviewCount} {reviewsWord(item.reviewCount ?? 0)})</span>
                      </div>
                    )}
                    {item.sub && <p className="mt-0.5 break-words text-[12.5px] leading-snug text-[#5f6f86]">{item.sub}</p>}
                    {(item.meta || item.extra) && (
                      <p className="mt-0.5 flex items-start gap-1 text-[12.5px] leading-snug text-[#5f6f86]">
                        {item.meta && <MapPin className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
                        <span className="min-w-0 break-words">
                          {item.meta}
                          {item.meta && item.extra ? " · " : ""}
                          {item.extra && <span className={`font-bold ${item.extraTone === "open" ? "text-[#047857]" : item.extraTone === "closed" ? "text-[#b91c1c]" : ""}`}>{item.extra}</span>}
                        </span>
                      </p>
                    )}
                  </div>
                  {item.business && (item.business.logo || !item.photo) ? (
                    <BusinessAvatar name={item.name} verticalId={item.business.verticalId} logo={item.business.logo} className="h-[68px] w-[68px]" />
                  ) : item.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.photo} alt="" loading="lazy" decoding="async" className="h-[68px] w-[68px] shrink-0 rounded-xl bg-[#eef2f6] object-cover" />
                  )}
                </div>
                {item.cta && (
                  <div className="mt-auto pt-2.5" onClick={(e) => e.stopPropagation()}>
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
