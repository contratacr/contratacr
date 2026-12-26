"use client";
import { CandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { createPortal } from "react-dom";
import { MapPinned, X } from "lucide-react";
import { DirectionsIcon } from "@/components/icons/directions-icon";
import { WazeIcon, GoogleMapsIcon } from "@/components/ui/nav-app-icons";

/**
 * «Cómo llegar» on a result card (owner 2026-11-27): instead of jumping straight to Google Maps, a small sheet offers
 * «Ver en el mapa» (folds the results to the map and opens this place's pin there, when the screen has a map), Waze and
 * Google Maps. Plain links, no tracking; closes on the X, the backdrop, Escape and after choosing.
 */
export function CardDirections({ id, name, maps, en, className, withMap = true }: { id: string; name: string; maps: { google: string; waze: string }; en: boolean; className: string; withMap?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" data-place-action="directions" aria-haspopup="dialog" aria-expanded={!!anchor} className={className} onClick={(e) => { const el = e.currentTarget; setAnchor((a) => (a ? null : el)); }}>
        <DirectionsIcon className="h-4 w-4 shrink-0" aria-hidden />{en ? "Directions" : "Cómo llegar"}
      </button>
      {anchor && <DirectionsSheet id={id} name={name} maps={maps} en={en} withMap={withMap} anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}

/**
 * The «Cómo llegar» sheet itself, shared by the result cards and the business page (owner 2026-12-09: the same behaviour
 * inside the profile as outside in the search): the place's name, «Ver en el mapa» when the screen has a results map,
 * then Waze and Google Maps with their icons.
 */
export function DirectionsSheet({ id, name, maps, en, withMap, onClose, optionsAttr = false, anchor = null }: { id?: string; name: string; maps: { google: string; waze: string }; en: boolean; withMap: boolean; onClose: () => void; optionsAttr?: boolean; /** The button that opened it: from lg (computers) the choices drop from it as a small menu instead of the phone sheet. */ anchor?: HTMLElement | null }) {
  // Decided once, when it opens (a click, so never during hydration): computers get the menu, phones and tablets the sheet.
  const [desktop] = useState(() => !!anchor && typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  // The sheet (phones and tablets) closes with back instead of leaving the page; the small menu of computers keeps no entry.
  useCerrarConAtras(!(desktop && anchor), onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { onClose(); if (desktop) anchor?.focus(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, desktop, anchor]);
  if (typeof document === "undefined") return null;
  if (desktop && anchor) return <DirectionsMenu id={id} name={name} maps={maps} en={en} withMap={withMap} onClose={onClose} optionsAttr={optionsAttr} anchor={anchor} />;
  const row = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold text-[#162543] hover:bg-[#f1f7fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]";
  return createPortal(
    <div className="fixed inset-0 z-[10080]" role="dialog" aria-modal="true" aria-label={en ? `Directions to ${name}` : `Cómo llegar a ${name}`} data-card-directions><CandadoDeFondo />
      <button type="button" aria-label={en ? "Close" : "Cerrar"} className="absolute inset-0 bg-black/35" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-2xl bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3 shadow-2xl sm:bottom-6 sm:rounded-2xl">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="min-w-0 break-words text-[16px] font-extrabold text-[#162543]">{name}</p>
          <button type="button" onClick={onClose} aria-label={en ? "Close" : "Cerrar"} className="grid h-9 w-9 shrink-0 place-items-center rounded-full"><X className="h-5 w-5" aria-hidden /></button>
        </div>
        <div className="flex flex-col gap-1" data-place-directions-options={optionsAttr ? "" : undefined}>
          {withMap && id && (
            <button type="button" data-directions-app="map" className={row} onClick={() => {
              onClose();
              window.dispatchEvent(new CustomEvent("ccr:set-search-view", { detail: { view: "map" } }));
              window.dispatchEvent(new CustomEvent("ccr:places-map-focus", { detail: { id } }));
            }}>
              <MapPinned className="h-5 w-5 text-[#162543]" aria-hidden />{en ? "See on the map" : "Ver en el mapa"}
            </button>
          )}
          <a data-directions-app="waze" href={maps.waze} target="_blank" rel="noopener noreferrer" className={row} onClick={onClose}>
            <WazeIcon className="h-5 w-5 text-[#162543]" />Waze
          </a>
          <a data-directions-app="google" href={maps.google} target="_blank" rel="noopener noreferrer" className={row} onClick={onClose}>
            <GoogleMapsIcon className="h-5 w-5 text-[#162543]" />Google Maps
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Computers (owner 2026-12-11, «Cómo llegar se abre igual que en móvil, hay que adaptarlo a PC»): a small menu dropped from
 * the button, like any desktop app — Google Maps first, then Waze (their web pages, in a new tab), and «Ver en el mapa» on
 * result cards with a map. No dimmed page; it closes on a click outside, Escape, scrolling away or after choosing.
 */
function DirectionsMenu({ id, name, maps, en, withMap, onClose, optionsAttr, anchor }: { id?: string; name: string; maps: { google: string; waze: string }; en: boolean; withMap: boolean; onClose: () => void; optionsAttr: boolean; anchor: HTMLElement }) {
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) { onClose(); return; }
      const width = Math.max(240, Math.min(320, r.width));
      const h = menu.current?.offsetHeight ?? 0;
      const below = r.bottom + 8 + h <= window.innerHeight - 8;
      const left = Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8);
      setPos({ top: below || r.top - 8 - h < 8 ? r.bottom + 8 : r.top - 8 - h, left, width });
    };
    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [anchor, onClose]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { const t = e.target as Node; if (!menu.current?.contains(t) && !anchor.contains(t)) onClose(); };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [anchor, onClose]);
  useEffect(() => { menu.current?.querySelector<HTMLElement>("a,button")?.focus({ preventScroll: true }); }, [pos === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const row = "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] font-semibold text-[#162543] hover:bg-[#f1f7fb] focus-visible:bg-[#f1f7fb] focus-visible:outline-none";
  return createPortal(
    <div ref={menu} role="dialog" aria-label={en ? `Directions to ${name}` : `Cómo llegar a ${name}`} data-card-directions data-directions-menu
      style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.width ?? 240, visibility: pos ? "visible" : "hidden" }}
      className="z-[10080] rounded-xl border border-[#e3eaf1] bg-white p-1.5 shadow-xl">
      <p className="px-3 pb-1 pt-1.5 text-[12px] font-semibold text-[#68778d]">{en ? "Open directions in" : "Abrir la ruta en"}</p>
      <div className="flex flex-col" data-place-directions-options={optionsAttr ? "" : undefined}>
        <a data-directions-app="google" href={maps.google} target="_blank" rel="noopener noreferrer" className={row} onClick={onClose}>
          <GoogleMapsIcon className="h-[18px] w-[18px] text-[#162543]" />Google Maps
        </a>
        <a data-directions-app="waze" href={maps.waze} target="_blank" rel="noopener noreferrer" className={row} onClick={onClose}>
          <WazeIcon className="h-[18px] w-[18px] text-[#162543]" />Waze
        </a>
        {withMap && id && (
          <button type="button" data-directions-app="map" className={`${row} mt-1 border-t border-[#eef2f6] rounded-t-none`} onClick={() => {
            onClose();
            window.dispatchEvent(new CustomEvent("ccr:set-search-view", { detail: { view: "map" } }));
            window.dispatchEvent(new CustomEvent("ccr:places-map-focus", { detail: { id } }));
          }}>
            <MapPinned className="h-[18px] w-[18px] text-[#162543]" aria-hidden />{en ? "See on the map" : "Ver en el mapa"}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
