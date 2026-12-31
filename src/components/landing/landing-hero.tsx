"use client";

import { useState, useEffect, useId, useLayoutEffect, useRef, useTransition, type RefObject, type CSSProperties } from "react";
import { createPortal, preload } from "react-dom";
import { Loader2, Search, MapPin } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { withBar } from "@/components/layout/tap-feedback";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { SearchSuggestion } from "@/app/api/search/suggestions/route";
import { searchLocations, resolveLocation, locationSuggestionKey, locationSuggestionContext, type LocationSuggestion } from "@/lib/data/location-search";
import { loadGoogleMaps } from "@/lib/maps/loader";
import { matchProvinceCanton } from "@/lib/data/cr-geography";
import { serviceForTypedText } from "@/lib/search/service-from-text";
import { trackMetaEvent } from "@/lib/analytics/meta-pixel";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { exactPlaceHref } from "@/lib/search/exact-place-search";
import { namedPlaceTyping } from "@/lib/search/named-place";
import { RodilloDeEjemplos } from "@/components/landing/rodillo-de-ejemplos";
import { useSiteFeatures } from "@/components/site-features";
import { suggestDirectoryPlaces, withDirectoryLocation, type DirectoryLocation } from "@/lib/search/directory-search";
import { dedupeSuggestionsByConcept } from "@/lib/search/suggestion-dedupe";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { isDuplicateServiceId, mergedRowOfService } from "@/lib/directory/group-tree";
import { HeroSlidePhotos, HeroSlideTimer, useHeroSlides, type HeroSlide } from "@/components/landing/home-hero-slides";

// A Google Places ADDRESS prediction shown alongside our province/cantón suggestions, so the
// location field autocompletes real addresses (not just province/cantón names).
type AddressSuggestion = { type: "address"; placeId: string; label: string };
// Directory on (2026-12-09): the hero list also offers businesses (sections, subcategories, views), each one a link to its page.
type HeroSuggestion = SearchSuggestion | { type: "place"; id: string; label: string; href: string };
const GMAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";


/* ── FOTO DE FONDO DEL HERO, a todo el ancho (como Angi) ──
   Un profesional trabajando, con la persona hacia la derecha: el centro queda
   libre para el título y el buscador. Unsplash entrega cada ancho ya
   recortado (en Cloudflare /_next/image no optimiza). La miniatura de 48 px va
   en línea para que el primer cuadro ya tenga la foto, no un hueco. */
// Cuatro profesionales trabajando, en fotos claras; van pasando con un fundido
// y un zoom lento. La persona va hacia un lado para dejar libre el centro.
// `anchoPc` (solo computadora): la foto se ensancha desde la izquierda y el
// profesional se corre a la DERECHA, fuera del recuadro del buscador.
// `sube` (solo teléfono): la foto se agranda y se sube para que el TRABAJO
// (manos y herramienta) quede por encima del recuadro del buscador.
const HERO_FOTOS: { id: string; foco: string; focoPc: string; sube?: number; soloTelefono?: boolean; soloPc?: boolean }[] = [
  // `foco`: dónde está el profesional en la foto, para que el recorte —ancho en
  // computadora, angosto en el teléfono— lo deje siempre a la vista.
  // Teléfono: lo que importa queda arriba (y). Computadora: el profesional a la derecha (x).
  { id: "1555963966-b7ae5404b6ed", foco: "62% 22%", focoPc: "50% 22%" }, // liniero trabajando en un poste, a un costado
  { id: "1749532125405-70950966b0e5", foco: "58% 25%", focoPc: "50% 12%" }, // fontanero en un baño
  { id: "1589939705384-5185137a7f0f", foco: "80% 60%", focoPc: "50% 42%" }, // carpintería con casco
  { id: "1660330589693-99889d60181e", foco: "72% 30%", focoPc: "50% 35%" }, // electricista en un tablero
];
// Miniatura de la PRIMERA foto (el liniero): si fuera de otra, al cargar se veía
// un cambio de foto —el parpadeo del arranque—. De 128 px (antes 48): con más
// detalle, el paso a la foto real casi no se nota (antes «enfocaba» de golpe).
const HERO_MINIATURA = "data:image/webp;base64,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";
const CADA_FOTO_MS = 6500;
// La primera foto que se ve en computadora (la 0 puede ser solo del teléfono):
// se pide desde el servidor y se pinta de entrada, sin esperar.
const PRIMERA_PC = Math.max(0, HERO_FOTOS.findIndex((f) => !f.soloTelefono));
const urlDeFoto = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?w=${w}&q=85&auto=format&fit=crop`; // instant-paint-ok: only photos 2-4, loaded after the first (self-hosted liniero) is on screen

// La primera foto, servida por el propio sitio en los anchos que hacen falta.
const ANCHOS_LOCALES = [800, 1000, 1400, 1800, 2400, 3200];
const juegoLocal = (formato: "avif" | "webp") => ANCHOS_LOCALES.map((w) => `/hero/liniero-${w}.${formato} ${w}w`).join(", ");
const TAMANOS_PRIMERA = "(max-width: 639px) 115vw, 100vw";
// AVIF donde se pueda y WebP donde no: el <img> de adentro conserva las clases.
// Directory on (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): this hero is only for computers and phones get the
// slides, so below 1024 px every photo here resolves to a 1-pixel image and the preload is limited to computers. Before,
// a phone downloaded the hidden liniero photo with high priority, competing with the slide it actually shows.
const SOLO_PC_MEDIA = "(min-width: 1024px)";
const PIXEL_VACIO = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
function envolver(i: number, id: string, img: React.ReactElement, soloPc: boolean) {
  if (i !== 0 && !soloPc) return img;
  return (
    <picture key={id}>
      {soloPc && <source media="(max-width: 1023px)" srcSet={PIXEL_VACIO} />}
      {i === 0 && <source type="image/avif" srcSet={juegoLocal("avif")} sizes={TAMANOS_PRIMERA} />}
      {img}
    </picture>
  );
}

function FotoDeFondo({ soloPc }: { soloPc: boolean }) {
  const [actual, setActual] = useState(0);
  // La anterior se queda VISIBLE debajo mientras la nueva entra encima. Antes
  // todas se desvanecían a la vez y, al volver a la primera (que está debajo
  // de las demás en el DOM), por un instante se veía el fondo: un «refresco».
  const [anterior, setAnterior] = useState<number | null>(null);
  // Las otras fotos se piden después de la primera, no compiten con ella.
  const [preparadas, setPreparadas] = useState<ReadonlySet<number>>(() => new Set([0, PRIMERA_PC]));
  const listas = useRef(new Set([0, PRIMERA_PC]));
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (soloPc && !window.matchMedia(SOLO_PC_MEDIA).matches) return;
    // En computadora solo rotan las fotos con el profesional a la DERECHA (las
    // otras lo dejaban detrás del recuadro del buscador).
    const enPc = window.matchMedia("(min-width: 1024px)").matches;
    // En computadora queda UNA foto fija, como Angi: la única con el profesional a la derecha.
    const validas = HERO_FOTOS.map((f, i) => ((enPc ? f.soloTelefono : f.soloPc) ? -1 : i)).filter((i) => i >= 0);
    queueMicrotask(() => setActual(validas[0]));
    const id = window.setInterval(() => setActual((i) => {
      const siguiente = validas[(validas.indexOf(i) + 1) % validas.length];
      if (!listas.current.has(siguiente)) return i;
      setAnterior(i);
      return siguiente;
    }), CADA_FOTO_MS);
    return () => window.clearInterval(id);
  }, [soloPc]);
  // Warm only the next slide. Keep the current photo until its successor loaded.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const enPc = window.matchMedia("(min-width: 1024px)").matches;
    const validas = HERO_FOTOS.map((foto, i) => ((enPc ? foto.soloTelefono : foto.soloPc) ? -1 : i)).filter(i => i >= 0);
    const siguiente = validas[(validas.indexOf(actual) + 1) % validas.length];
    const timer = window.setTimeout(() => setPreparadas(prev => prev.has(siguiente) ? prev : new Set([...prev, siguiente])), 1500);
    return () => window.clearTimeout(timer);
  }, [actual]);
  const anchos = [800, 1200, 1600, 2200, 2800, 3600, 4200];
  // LA PRIMERA FOTO VIVE EN EL PROPIO SITIO (6-oct-2026), ya recortada y en
  // AVIF: 100 KB en un teléfono, por la MISMA conexión que la página. Pedida a
  // Unsplash pesaba 218 KB y abría otra conexión: con red de teléfono la
  // miniatura borrosa se veía varios segundos y luego «enfocaba» de golpe.
  // Se pide desde el <head>, junto con el HTML.
  preload("/hero/liniero-1400.avif", { as: "image", type: "image/avif", fetchPriority: "high", imageSrcSet: juegoLocal("avif"), imageSizes: TAMANOS_PRIMERA, ...(soloPc ? { media: SOLO_PC_MEDIA } : {}) });
  return (
    <div aria-hidden className="absolute inset-0 isolate z-0 overflow-hidden bg-[#8a7a68]" style={{ backgroundImage: `url("${HERO_MINIATURA}")`, backgroundSize: "cover", backgroundPosition: HERO_FOTOS[0].foco }}>
      {HERO_FOTOS.map((foto, i) => (preparadas.has(i)) && envolver(i, foto.id,
        // eslint-disable-next-line @next/next/no-img-element -- ya viene del tamaño justo
        <img
          key={foto.id}
          src={i === 0 ? "/hero/liniero-1400.webp" : urlDeFoto(foto.id, 1600)}
          srcSet={i === 0 ? juegoLocal("webp") : anchos.map((w) => `${urlDeFoto(foto.id, w)} ${w}w`).join(", ")}
          // En el teléfono la foto se recorta a lo alto y se ve más ancha que la pantalla.
          sizes={i === 0 ? TAMANOS_PRIMERA : "(max-width: 639px) 150vw, 100vw"}
          alt=""
          fetchPriority={i === 0 || i === PRIMERA_PC ? "high" : "low"}
          onLoad={(event) => { void event.currentTarget.decode().then(() => listas.current.add(i)).catch(() => {}); }}
          decoding="async"
          className={cn(
            foto.soloTelefono && "lg:hidden", foto.soloPc && "hidden lg:block",
            // Antes de que arranque la rotación, en computadora ya se ve la primera suya.
            actual === 0 && i === PRIMERA_PC && i !== 0 && "lg:visible lg:z-20 lg:opacity-100",
            "ccr-hero-foto-capa absolute inset-x-0 top-[calc(var(--sube)*-1)] h-[calc(100%+var(--sube))] w-full object-cover [object-position:var(--foco)] lg:top-0 lg:h-full lg:[object-position:var(--foco-pc)]",
            i === actual ? "z-20 opacity-100 transition-opacity duration-[1400ms] ease-in-out" : i === anterior ? "z-10 opacity-100" : "invisible z-0 opacity-0", // las capas que no se ven no se pintan
          )}
          // En computadora la foto se recorta a lo ancho: lo que cuenta es la ALTURA (cara y manos a la vista).
          style={{ "--foco": foto.foco, "--foco-pc": foto.focoPc, "--sube": `${foto.sube ?? 0}%` } as React.CSSProperties}
        />, soloPc,
      ))}
      {/* La miniatura usa el MISMO encuadre que la foto: si no, al llegar la foto
          nítida se veía correrse hacia un lado. */}
      {/* Apenas un velo: la foto se ve clara y el panel da el contraste al texto. */}
      
    </div>
  );
}


/* Anchored position for a dropdown PORTALED to <body>.
   ──────────────────────────────────────────────────────────────────
   WHY A PORTAL: the home search bar is a single rounded pill with
   `overflow-hidden` (for its shape). The autocomplete panels used to be absolute
   children INSIDE that pill, so the pill's `overflow-hidden` CLIPPED them to zero
   height. Portaling each dropdown to <body> makes it IMMUNE to any ancestor
   overflow/stacking — it can never be clipped again.
   WHY ABSOLUTE-IN-DOCUMENT (not `fixed`): a `fixed` panel is pinned to the
   VIEWPORT, so on mobile — where focusing the input opens the keyboard and shifts
   the visual viewport — the panel floated UP and OVER the field while the input
   scrolled down with the page (it "detached" and covered what you were typing).
   Positioning `absolute` in DOCUMENT coords (rect + scrollX/scrollY) keeps the
   panel in the SAME coordinate space as the input, so they move together and it
   always sits DIRECTLY BELOW the field. `maxH` caps it to the space above the
   keyboard; the list scrolls internally. Returns null while the field is hidden
   (responsive `display:none` → rect 0×0), so only the VISIBLE field's dropdown
   renders even though desktop + mobile both mount. */
function useAnchoredRect(ref: RefObject<HTMLElement | null>, open: boolean, minWidth = 0) {
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number } | null>(null);
  useEffect(() => {
    if (!open) { setPos(null); return; }
    const el = ref.current;
    if (!el) { setPos(null); return; }
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) { setPos(null); return; } // field hidden (display:none)
      const sx = window.scrollX;
      const sy = window.scrollY;
      const vv = window.visualViewport;
      const viewBottom = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight);
      const width = Math.max(r.width, minWidth);
      let left = r.left + sx;
      if (left + width > sx + window.innerWidth - 8) {
        left = Math.max(8 + sx, sx + window.innerWidth - 8 - width);
      }
      // Nunca más alta que el hueco sobre el teclado: con un mínimo fijo de 140 px
      // la lista se metía DEBAJO del teclado (y de su barra ˄ ˅ ✓) y al deslizarla
      // se movía la página en vez de la lista.
      // En iOS 26 la barra flotante del teclado (˄ ˅ ✓) va DENTRO del visualViewport:
      // con el teclado abierto se le resta su alto.
      const conTeclado = !!vv && vv.height < window.innerHeight * 0.85;
      const maxH = Math.max(72, Math.min(320, viewBottom - r.bottom - 12 - (conTeclado ? 80 : 0)));
      setPos({ left, top: r.bottom + sy + 8, width, maxH });
    };
    update();
    // Pasivo: nunca frena el desplazamiento; solo existe con la lista abierta.
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    return () => {
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
    };
  }, [open, ref, minWidth]);
  return pos;
}


/* EN EL TELÉFONO, LA PORTADA ABRE EL MISMO BUSCADOR A PANTALLA COMPLETA que
   Profesionales (como Airbnb). Escribir en la píldora de la portada hacía que
   Safari desplazara la página para el teclado —la cabecera se escondía— y las
   sugerencias quedaban debajo del teclado. El foco pasa al buscador dentro del
   mismo toque, así el teclado no se baja. Devuelve si lo abrió. */
function abrirBuscadorCompleto(campo: "servicio" | "ubicacion"): boolean {
  if (typeof window === "undefined" || !window.matchMedia("(max-width: 639px)").matches) return false;
  const pedido = new CustomEvent("ccr:open-native-search", { detail: { atendido: false, campo } });
  window.dispatchEvent(pedido);
  return !!pedido.detail.atendido;
}

/* ─── Autocomplete dropdown (service/profession) — PORTALED to <body> ─── */
function SuggestionsDropdown({
  id,
  anchorRef,
  open,
  suggestions,
  activeIdx,
  onPick,
}: {
  id: string;
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  suggestions: HeroSuggestion[];
  activeIdx: number;
  onPick: (s: HeroSuggestion) => void;
}) {
  const en = useLocale() === "en";
  // Directory off: the tag stays as production («Servicio» in both languages).
  const conDirectorio = useSiteFeatures().directorySections.length > 0;
  const show = open && suggestions.length > 0;
  const pos = useAnchoredRect(anchorRef, show, 240);
  if (!show || !pos || typeof document === "undefined") return null;
  // Con el teclado abierto, iOS no deja desplazar bien una lista que flota sobre
  // la página (el gesto mueve la vista, no la lista). Se muestran solo las que
  // CABEN, ya ordenadas por relevancia: nada que desplazar. Cada fila mide ~40 px.
  const caben = Math.max(2, Math.floor((pos.maxH - 8) / 40));
  // Arrowing past them still draws (and shows) the marked one.
  const visibles = suggestions.slice(0, Math.max(caben, activeIdx + 1));
  return createPortal(
    <div
      style={{ position: "absolute", left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxH, zIndex: 9999 }}
      className="bg-white border border-gray-200 rounded-xl shadow-xl overflow-y-auto overscroll-contain py-1 text-left"
      id={id}
      role="listbox"
    >
      {visibles.map((s, i) => (
        <button
          key={`${s.type === "place" ? "p" : "c"}-${s.id}`}
          type="button"
          id={`${id}-${i}`}
          ref={i === activeIdx && i >= caben ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
          role="option"
          aria-selected={i === activeIdx}
          // Prevent the input's blur from firing before the click is handled
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(s)}
          className={cn(
            "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
            i === activeIdx ? "bg-[#EBF5FB]" : "hover:bg-gray-50"
          )}
        >
          <Search className="h-4 w-4 text-[#009FD9] shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm leading-snug text-[#162543] break-words">{s.label}</span>
          </span>
          <span className="text-[10px] uppercase tracking-wide text-gray-300 shrink-0" data-suggestion-type={s.type}>
            {s.type === "place" ? (en ? "Business" : "Negocio") : conDirectorio && en ? "Service" : "Servicio"}
          </span>
        </button>
      ))}
    </div>,
    document.body
  );
}

/* ─── Location autocomplete dropdown (provinces + cantones + Google addresses) — PORTALED ─── */
function LocationDropdown({
  id,
  anchorRef,
  open,
  suggestions,
  addresses,
  activeIdx,
  onPick,
  onPickAddress,
  onNearMe,
  nearMeLabel,
  geoLoading,
}: {
  id: string;
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  suggestions: LocationSuggestion[];
  addresses: AddressSuggestion[];
  activeIdx: number;
  onPick: (s: LocationSuggestion) => void;
  onPickAddress: (a: AddressSuggestion) => void;
  onNearMe: () => void;
  nearMeLabel: string;
  geoLoading: boolean;
}) {
  const locale = useLocale();
  const show = open;
  const pos = useAnchoredRect(anchorRef, show, 260);
  if (!show || !pos || typeof document === "undefined") return null;
  return createPortal(
    <div
      style={{ position: "absolute", left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxH, zIndex: 9999 }}
      className="bg-white border border-gray-200 rounded-xl shadow-xl overflow-y-auto overscroll-contain py-1 text-left"
      id={id}
      role="listbox"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onNearMe}
        disabled={geoLoading}
        className="flex w-full items-center gap-2.5 whitespace-nowrap border-b border-[#eef2f6] px-3.5 py-3 text-left text-sm font-semibold text-[#009FD9] transition-colors hover:bg-[#EBF5FB] disabled:opacity-60"
      >
        {geoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
        <span>{nearMeLabel}</span>
      </button>

      {/* Our province/cantón taxonomy (keyboard-navigable). */}
      {suggestions.map((s, i) => (
        <button
          key={locationSuggestionKey(s)}
          type="button"
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === activeIdx}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(s)}
          className={cn(
            "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
            i === activeIdx ? "bg-[#EBF5FB]" : "hover:bg-gray-50"
          )}
        >
          <MapPin className="h-4 w-4 text-[#009FD9] shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm leading-snug text-[#162543] break-words">{s.label}</span>
            {locationSuggestionContext(s) && <span className="block text-xs leading-snug text-gray-400 break-words">{locationSuggestionContext(s)}</span>}
          </span>
        </button>
      ))}

      {/* Google Places addresses. */}
      {addresses.map((a) => (
        <button
          key={`addr-${a.placeId}`}
          type="button"
          role="option"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPickAddress(a)}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-gray-50"
        >
          <MapPin className="h-4 w-4 text-[#009FD9] shrink-0" />
          <span className="flex-1 min-w-0 block text-sm leading-snug text-[#162543] break-words">{a.label}</span>
          <span className="text-[10px] uppercase tracking-wide text-gray-300 shrink-0">{({ en: "Address", es: "Dirección" } as Record<string, string>)[locale]}</span>
        </button>
      ))}
    </div>,
    document.body
  );
}

// EL TEXTO NUNCA SE CORTA: si lo escrito no cabe en su campo, la letra se
// achica de a poco (hasta un mínimo) para que entre completo.
function useLetraQueCabe(ref: RefObject<HTMLInputElement | null>, texto: string, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = "";
    const base = parseFloat(getComputedStyle(el).fontSize) || 16;
    if (!texto) return;
    const lienzo = document.createElement("canvas").getContext("2d");
    if (!lienzo) return;
    const estilo = getComputedStyle(el);
    lienzo.font = `${estilo.fontWeight} ${base}px ${estilo.fontFamily}`;
    const ancho = lienzo.measureText(texto).width;
    const libre = el.clientWidth - 2;
    if (ancho > libre && libre > 0) el.style.fontSize = `${Math.max(12, Math.floor(base * (libre / ancho) * 10) / 10)}px`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, ...deps]);
}

/**
 * `slides` (directory on only, built by the home page on the server): the photos rotate through business sections and
 * the most-searched services, each with its own headline and link; the search stays the same. Without it the hero is
 * production's, unchanged.
 */
export function LandingHero({ soloPc = false, slides }: { soloPc?: boolean; slides?: readonly HeroSlide[] } = {}) {
  const sectionRef = useRef<HTMLElement>(null);
  const conSlides = !!slides?.length;
  const rotacion = useHeroSlides(slides ?? [], sectionRef);
  const [service, setService] = useState("");
  // The lists live in <body>: these ids tell a screen reader which list belongs to each field and which option is marked.
  const idServicios = useId();
  const idLugares = useId();
  // Qué campo se está usando: ese crece (con transición) y el otro se achica.
  const [foco, setFoco] = useState<"svc" | "loc" | null>(null);
  const [esTelefono, setEsTelefono] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 639px)");
    const ver = () => setEsTelefono(m.matches);
    ver(); m.addEventListener("change", ver);
    return () => m.removeEventListener("change", ver);
  }, []);
  // The chosen service suggestion (so a category filters by id, not free text).
  const [serviceSel, setServiceSel] = useState<SearchSuggestion | null>(null);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [openSug, setOpenSug] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // Anchor refs for the PORTALED dropdowns — one per field per breakpoint (desktop +
  // mobile both mount; the hidden one has a 0×0 rect, so its dropdown renders nothing).
  const svcDesktopRef = useRef<HTMLDivElement>(null);
  // Las listas de sugerencias se anclan a TODA la píldora: anclada a un campo,
  // en el teléfono medían media pantalla y cortaban los nombres.
  const pildoraRef = useRef<HTMLDivElement>(null);
  // La portada dibuja las DOS variantes a la vez (una oculta por CSS) y ambas
  // llevaban el mismo ref: React se quedaba con la última, la de teléfono, así
  // que en escritorio el foco iba a un campo invisible y el Enter no hacía nada.
  const servicioInputRef = useRef<HTMLInputElement>(null);
  const servicioMobileRef = useRef<HTMLInputElement>(null);
  const enfocarVisible = (...refs: Array<React.RefObject<HTMLInputElement | null>>) => {
    const visible = refs.map((r) => r.current).find((el) => el && el.offsetParent !== null);
    (visible ?? refs[0]?.current)?.focus();
  };
  // Al elegir una sugerencia se rellena el campo, y ese cambio de texto volvía
  // a disparar la búsqueda de sugerencias: el panel reaparecía sobre el campo
  // de ubicación al que se acababa de saltar.
  const recienElegidoRef = useRef(false);
  const ubicacionInputRef = useRef<HTMLInputElement>(null);
  const ubicacionMobileRef = useRef<HTMLInputElement>(null);
  const locDesktopRef = useRef<HTMLDivElement>(null);
  // Location is a typeable autocomplete over provinces + cantones AND Google Places addresses.
  const [location, setLocation] = useState("");
  useLetraQueCabe(servicioInputRef, service, [foco, esTelefono]);
  useLetraQueCabe(ubicacionInputRef, location, [foco, esTelefono]);
  const [locationSel, setLocationSel] = useState<LocationSuggestion | null>(null);
  const [locSug, setLocSug] = useState<LocationSuggestion[]>([]);
  const [addrSug, setAddrSug] = useState<AddressSuggestion[]>([]);
  const [openLoc, setOpenLoc] = useState(false);
  const [locActive, setLocActive] = useState(-1);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  // Google Places (new API): ready flag, a session token, and the resolved place a user picked
  // (provincia/cantón from its admin areas + lat/lng) used when the search runs.
  const mapsReadyRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessionTokenRef = useRef<any>(null);
  const pickedAddrRef = useRef<{ provinceId?: string; cantonId?: string; lat?: number; lng?: number; label: string } | null>(null);
  const nearMeRef = useRef<{ lat: number; lng: number } | null>(null);

  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("landing.hero");
  const tResena = useTranslations("resenaNombre");
  // BUSCAR RESPONDE AL TOQUE. La búsqueda general (Buscar sin escribir nada)
  // es lo que más se toca de la portada, y su página trae a todos los
  // profesionales: la primera vez de la sesión tardaba hasta 3 s y el botón no
  // decía nada (en producción, peor: un lienzo blanco de carga). Se precarga
  // entera cuando la portada ya terminó lo suyo, y mientras navega el botón
  // muestra que está buscando.
  const [buscando, startBusqueda] = useTransition();
  useEffect(() => {
    const id = window.setTimeout(() => {
      router.prefetch("/profesionales", { kind: "full" } as Parameters<typeof router.prefetch>[1]);
    }, 1200);
    return () => window.clearTimeout(id);
  }, [router]);
  const nearMeActiveLabel = t("nearMeActive");
  // Directory on: businesses (local matches) together with the services of /api/search/suggestions, one row per concept;
  // the directory row wins a tie («Farmacias» opens the section). Directory off: the services only, as production.
  const { directorySections } = useSiteFeatures();
  const listaSugerencias: HeroSuggestion[] = (() => {
    if (!directorySections.length) return suggestions;
    const places: HeroSuggestion[] = suggestDirectoryPlaces(service, directorySections, locale, 4).map((p) => ({ type: "place", id: p.key, label: p.label, href: p.href }));
    // A service merged into a business category (mechanics in «Talleres mecánicos») is suggested as that one category.
    const services = suggestions.filter((x) => !isDuplicateServiceId(x.id)).slice(0, 5).map((x): HeroSuggestion => {
      const merged = mergedRowOfService(x.id, directorySections);
      return merged ? { type: "place", id: merged.row.link ?? merged.row.key, label: merged.label[idiomaDe(locale)], href: merged.href } : x;
    });
    // A dish or a product («pizza», «zapatos») is a business before any service that only mentions it.
    const named = namedPlaceTyping(service, directorySections);
    const first: HeroSuggestion[] = named ? [{ type: "place", id: named.key, label: named.label[idiomaDe(locale)], href: named.href }] : [];
    return dedupeSuggestionsByConcept<HeroSuggestion>([...first, ...services, ...places], (x) => x.label, (x) => x.type === "place").slice(0, 8);
  })();

  // Debounced service suggestion fetch as the user types
  useEffect(() => {
    const q = service.trim();
    const id = setTimeout(async () => {
      if (q.length < 2) {
        setSuggestions([]);
        setOpenSug(false);
        return;
      }
      try {
        const res = await fetch(`/api/search/suggestions?q=${encodeURIComponent(q)}&locale=${locale}`);
        const { suggestions } = await res.json();
        setSuggestions(suggestions ?? []);
        setActiveIdx(-1);
        if (recienElegidoRef.current) { recienElegidoRef.current = false; return; }
        setOpenSug(true);
      } catch {
        /* ignore — search still works without suggestions */
      }
    }, q.length < 2 ? 0 : 250);
    return () => clearTimeout(id);
  }, [service, locale]);

  // Local (synchronous) province/cantón suggestions as the user types.
  useEffect(() => {
    const next = searchLocations(location);
    setLocSug(next);
    setLocActive(-1);
  }, [location]);

  // Google Maps (Places) is only needed for ADDRESS autocomplete, so it loads the
  // first time the location field gets attention instead of on every home view:
  // ~330 KB across ten scripts that most visits never used.
  const mapsRequestedRef = useRef(false);
  const ensureMaps = () => {
    if (!GMAPS_KEY || mapsRequestedRef.current) return;
    mapsRequestedRef.current = true;
    loadGoogleMaps(GMAPS_KEY).then(() => { mapsReadyRef.current = true; }).catch(() => { mapsRequestedRef.current = false; });
  };

  // Google Places ADDRESS predictions (new AutocompleteSuggestion API), debounced. Costa Rica
  // only. Best-effort: any failure just leaves the province/cantón taxonomy working.
  useEffect(() => {
    const q = location.trim();
    if (q.length >= 2) ensureMaps();
    if (nearMeRef.current && q === nearMeActiveLabel) return;
    if (q.length < 3) { setAddrSug([]); return; }
    const id = setTimeout(async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const maps = (window as any).google?.maps;
        if (!mapsReadyRef.current || !maps?.places?.AutocompleteSuggestion) { setAddrSug([]); return; }
        if (!sessionTokenRef.current) sessionTokenRef.current = new maps.places.AutocompleteSessionToken();
        const { suggestions } = await maps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q, includedRegionCodes: ["cr"], sessionToken: sessionTokenRef.current,
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const items: AddressSuggestion[] = (suggestions ?? []).map((s: any) => s.placePrediction).filter(Boolean).slice(0, 5).map((p: any) => ({
          type: "address" as const, placeId: p.placeId, label: (p.text?.text ?? p.text ?? "").toString(),
        })).filter((a: AddressSuggestion) => a.placeId && a.label);
        setAddrSug(items);
      } catch { setAddrSug([]); }
    }, 250);
    return () => clearTimeout(id);
  }, [location, nearMeActiveLabel]);

  // Where a business link goes with the location already chosen (province/canton by name, or the position).
  function ubicacionDeNegocios(): DirectoryLocation {
    const picked = pickedAddrRef.current;
    if (picked && picked.label === location && (picked.provinceId || picked.lat != null)) return { provinceId: picked.provinceId, cantonId: picked.cantonId, lat: picked.lat, lng: picked.lng };
    const nearMe = nearMeRef.current;
    if (nearMe && location === nearMeActiveLabel) return { lat: nearMe.lat, lng: nearMe.lng };
    const loc = locationSel && locationSel.label === location ? locationSel : resolveLocation(location);
    if (!loc) return {};
    return loc.type === "province" ? { provinceId: loc.id } : { provinceId: loc.provinceId, cantonId: loc.id };
  }

  // The first selection fills its field; the second submits with fresh values. A business opens its page at once.
  function selectSuggestion(s: HeroSuggestion) {
    if (s.type === "place") {
      setOpenSug(false);
      const ficha = withBar(withDirectoryLocation(s.href, ubicacionDeNegocios()));
      startBusqueda(() => router.push(ficha));
      return;
    }
    recienElegidoRef.current = true;
    setService(s.label);
    setServiceSel(s);
    setOpenSug(false);
    if (location.trim()) { runSearch(s); return; }
    setTimeout(() => { enfocarVisible(ubicacionInputRef, ubicacionMobileRef); setOpenLoc(false); }, 0);
  }

  function selectLocation(s: LocationSuggestion) {
    setLocation(s.label);
    setLocationSel(s);
    pickedAddrRef.current = null;
    nearMeRef.current = null;
    setGeoError(null);
    setAddrSug([]);
    setOpenLoc(false);
    if (!service.trim()) {
      setTimeout(() => enfocarVisible(servicioInputRef, servicioMobileRef), 0);
      return;
    }
    runSearch(undefined, { kind: "taxonomy", sug: s });
  }

  // Picking a Google address → resolve its province/cantón (from admin areas) + lat/lng, so the
  // search filters by that area and sorts by proximity. Best-effort; falls back to text search.
  async function selectAddress(a: AddressSuggestion) {
    setLocation(a.label);
    setLocationSel(null);
    nearMeRef.current = null;
    setGeoError(null);
    setAddrSug([]);
    setOpenLoc(false);
    pickedAddrRef.current = { label: a.label };
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const maps = (window as any).google?.maps;
      const place = new maps.places.Place({ id: a.placeId });
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const comps: any[] = place.addressComponents ?? [];
      const pick = (type: string) => comps.find((c) => c.types?.includes(type))?.longText as string | undefined;
      const { provinceId, cantonId } = matchProvinceCanton(pick("administrative_area_level_1"), pick("administrative_area_level_2"));
      const lat = typeof place.location?.lat === "function" ? place.location.lat() : place.location?.lat;
      const lng = typeof place.location?.lng === "function" ? place.location.lng() : place.location?.lng;
      pickedAddrRef.current = { provinceId, cantonId, lat, lng, label: a.label };
      sessionTokenRef.current = null; // end the Places session after a selection
    } catch { /* keep the typed label; the search falls back to text */ }
    if (service.trim()) {
      const resolved = pickedAddrRef.current;
      runSearch(undefined, { kind: "address", ...resolved });
    } else enfocarVisible(servicioInputRef, servicioMobileRef);
  }

  // Build params from current state and navigate. Service: a picked category
  // filters by id; otherwise free text → q. Location is OPTIONAL — the search
  // always runs with whatever is filled (service-only, location-only, or both).
  //
  // `locationOverride` lets Enter pass an explicitly-resolved location WITHOUT
  // waiting for React state to flush (avoids a stale `location`): a taxonomy
  // province/cantón, or a resolved Google address (province/cantón + lat/lng).
  type LocOverride =
    | { kind: "taxonomy"; sug: LocationSuggestion }
    | { kind: "address"; provinceId?: string; cantonId?: string; lat?: number; lng?: number }
    | { kind: "nearMe"; lat: number; lng: number };
  function runSearch(serviceOverride?: SearchSuggestion, locationOverride?: LocOverride) {
    // Owner 2026-12-12 (again 2026-12-14, like Yelp and Hulihealth): an empty search (no service, no place) stays on the field with its
    // suggestions instead of listing everything.
    if (!serviceOverride && !locationOverride && !serviceSel && !service.trim() && !location.trim() && !nearMeRef.current) {
      enfocarVisible(servicioInputRef, servicioMobileRef);
      return;
    }
    const params = new URLSearchParams();
    // `serviceOverride` (from Enter) resolves a partial term to the best service
    // suggestion. Otherwise we infer the service from the typed text or send q.
    const chosen = serviceOverride ?? (serviceSel && serviceSel.label === service ? serviceSel : null);
    if (chosen) {
      params.set("categoria", chosen.id);
    } else {
      const svc = service.trim();
      if (svc) {
        const inferred = serviceForTypedText(svc, locale);
        if (inferred) params.set("categoria", inferred.id);
        else params.set("q", svc);
      }
    }
    // Location resolution order: explicit Enter override → a picked Google ADDRESS
    // (province/cantón + proximity) → a picked/typed province/cantón from our taxonomy.
    const picked = pickedAddrRef.current;
    const nearMe = nearMeRef.current;
    if (locationOverride?.kind === "taxonomy") {
      const loc = locationOverride.sug;
      if (loc.type === "province") params.set("provincia", loc.id);
      else {
        params.set("provincia", loc.provinceId);
        params.set("canton", loc.id);
      }
    } else if (locationOverride?.kind === "address") {
      if (locationOverride.provinceId) {
        params.set("provincia", locationOverride.provinceId);
        if (locationOverride.cantonId) params.set("canton", locationOverride.cantonId);
      }
      if (locationOverride.lat != null && locationOverride.lng != null) {
        params.set("lat", locationOverride.lat.toFixed(5));
        params.set("lng", locationOverride.lng.toFixed(5));
      }
    } else if (locationOverride?.kind === "nearMe") {
      params.set("lat", locationOverride.lat.toFixed(5));
      params.set("lng", locationOverride.lng.toFixed(5));
    } else if (picked && picked.label === location && (picked.provinceId || picked.lat != null)) {
      if (picked.provinceId) {
        params.set("provincia", picked.provinceId);
        if (picked.cantonId) params.set("canton", picked.cantonId);
      }
      if (picked.lat != null && picked.lng != null) {
        params.set("lat", picked.lat.toFixed(5));
        params.set("lng", picked.lng.toFixed(5));
      }
    } else if (nearMe && location === nearMeActiveLabel) {
      params.set("lat", nearMe.lat.toFixed(5));
      params.set("lng", nearMe.lng.toFixed(5));
    } else {
      const loc = locationSel && locationSel.label === location ? locationSel : resolveLocation(location);
      if (loc) {
        if (loc.type === "province") params.set("provincia", loc.id);
        else {
          params.set("provincia", loc.provinceId);
          params.set("canton", loc.id);
        }
      }
    }
    setOpenSug(false);
    setOpenLoc(false);
    trackMetaEvent("Search", {
      content_type: "professional_service",
      search_string: params.get("categoria") ? "category" : params.get("q") ? "text" : "general",
      has_location: params.has("provincia") || params.has("canton") || params.has("lat"),
    });
    // Only a place word or brand («pulpería», «bac»): the places, with the same location. A picked service stays.
    const lugares = chosen ? null : exactPlaceHref(service, directorySections, {
      provinceId: params.get("provincia"),
      cantonId: params.get("canton"),
      lat: params.has("lat") ? Number(params.get("lat")) : null,
      lng: params.has("lng") ? Number(params.get("lng")) : null,
    });
    // withBar: a search gets its loading frame from the tap (SearchPendingScreen), not the home kept until it arrives.
    // Outside the transition: inside it, the frame waited for the results too and the home stayed still until the end.
    const destino = withBar(lugares ?? rutaDeBusqueda(params));
    startBusqueda(() => router.push(destino));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); runSearch(); return; }
    if (openSug && listaSugerencias.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, listaSugerencias.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)); }
      else if (e.key === "Escape") setOpenSug(false);
    }
  }

  function handleLocKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); runSearch(); return; }
    if (openLoc && (locSug.length > 0 || addrSug.length > 0)) {
      if (e.key === "ArrowDown") { e.preventDefault(); setLocActive(i => Math.min(i + 1, locSug.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setLocActive(i => Math.max(i - 1, 0)); }
      else if (e.key === "Escape") setOpenLoc(false);
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    runSearch();
  }

  function requestNearMe() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(t("geoUnsupported"));
      return;
    }
    setGeoLoading(true);
    setGeoError(null);
    setOpenLoc(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        nearMeRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        pickedAddrRef.current = null;
        setLocationSel(null);
        setLocation(nearMeActiveLabel);
        setAddrSug([]);
        setLocSug([]);
        setGeoLoading(false);
        if (service.trim()) runSearch(undefined, { kind: "nearMe", lat: pos.coords.latitude, lng: pos.coords.longitude });
        else enfocarVisible(servicioInputRef, servicioMobileRef);
      },
      () => {
        nearMeRef.current = null;
        setGeoLoading(false);
        setGeoError(t("geoFailed"));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  function handleLocationChange(value: string) {
    setLocation(value);
    setLocationSel(null);
    nearMeRef.current = null;
    setGeoError(null);
    setOpenLoc(value.trim().length >= 2);
  }

  return (
    <section ref={sectionRef} className="ccr-hero-foto relative isolate flex min-h-[440px] items-end overflow-hidden sm:min-h-[480px] sm:items-center lg:min-h-[640px] lg:items-end">
      {/* Medidas de Angi en el teléfono: foto de ~373 px de alto, panel abajo
          con 35 px de margen inferior y 24 a los lados, negro al 32 %. En
          computadora, centrado. */}
      {/* Owner 2026-12-16: the hero is production's (box, headline, search, «Cree una solicitud»); with the directory on only
          the background photos and the rolling word in the search come from the slides, in sync. */}
      {conSlides ? <HeroSlidePhotos slides={slides!} rotation={rotacion} /> : <FotoDeFondo soloPc={soloPc} />}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-6 pt-40 sm:px-6 sm:py-10 lg:max-w-none lg:px-[10%] lg:pb-9 lg:pt-0">
      {/* The clock of the slides (invisible): its end moves photo and word together. */}
      {conSlides && <HeroSlideTimer rotation={rotacion} />}
      {/* El título y el buscador en un panel translúcido, centrado sobre la foto. Sin backdrop-filter (reglas de movimiento). */}
      <div className="ccr-hero-entra rounded-lg bg-black/[0.32] px-3.5 py-4 sm:px-10 sm:py-10 lg:mx-0 lg:rounded-md lg:bg-black/[0.22] lg:max-w-[820px] lg:px-11 lg:py-9" data-hero-panel={conSlides ? "" : undefined}>
      {/* En computadora el panel va a la IZQUIERDA y el texto alineado a la izquierda, como Angi. */}
      <div className="relative mx-auto max-w-3xl pb-3.5 text-center sm:pb-7 lg:mx-0 lg:text-left">
        <h1
          className="font-extrabold text-white tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)]"
          style={{ fontSize: "clamp(1.3rem, 5.9vw, 2.6rem)", lineHeight: 1.14 }}
          data-titular-portada=""
        >
          {/* Fijo, como Angi: con las fotos pasando de fondo, una palabra que
              además cambia eran dos cosas moviéndose a la vez. */}
          {/* Dos líneas («|» marca el corte) y la palabra entre *asteriscos* en
              celeste. Profesionales Y negocios (dueño 2026-12-24): no todos están verificados, así que no se dice. */}
          {/* En computadora cabe más: «negocios» sube a la primera línea. */}
          {[["titular", "lg:hidden"], ["titularPc", "hidden lg:block"]].map(([clave, vista]) => t(clave).split("|").map((tramo, i) => (
            <span key={`${clave}-${i}`} className={cn("block whitespace-nowrap", vista)}>
              {tramo.split("*").map((parte, j) => (j % 2 ? <span key={j} className="text-[#7fd3f7]">{parte}</span> : parte))}{" "}
            </span>
          )))}
        </h1>
      </div>

      {/* ── Buscador ── */}
      <div className="mx-auto max-w-3xl lg:mx-0 lg:max-w-none">
        <form
          onSubmit={handleSearch}
          className="w-full"
        >
          {/* UNA píldora con los dos campos, como Angi, en todos los tamaños.
              Elegir una sugerencia completa el campo; Buscar o Enter confirma. */}
          <div className="relative">
            {/* Caja blanca de esquinas suaves: la misma forma que usa el
                buscador del navbar, para que al bajar se sienta que es el
                mismo buscador que se quedó pegado arriba. */}
            <div ref={pildoraRef} className="flex flex-col overflow-hidden rounded-2xl border border-white bg-white px-5 shadow-[0_8px_30px_rgba(0,0,0,0.18)] sm:h-16 sm:flex-row sm:items-center sm:rounded-full sm:pl-7 sm:pr-6 lg:h-[68px] lg:pr-2.5 transition-shadow duration-300 focus-within:ring-2 focus-within:ring-[#009FD9]/20 hover:shadow-[0_12px_60px_rgba(0,159,217,0.20)]">
              {/* Service input — its dropdown PORTALS to <body> (anchored to this wrapper),
                  so the bar's `overflow-hidden` can never clip it. */}
              {/* EL SERVICIO NUNCA SE CORTA: elegido, su campo toma el ancho de su
                  nombre y la ubicación se queda con el resto (lo que se escribe
                  ahí se desplaza dentro de su campo). */}
              {/* El reparto de anchos va por CSS (sm:), no por un estado de
                  «es teléfono»: el servidor no sabe el ancho y pintaba el de
                  computadora, que el teléfono corregía al hidratar. */}
              <div ref={svcDesktopRef} className="relative flex h-[54px] min-w-0 items-center gap-3 sm:h-full sm:[flex:0_0_var(--ccr-ancho-servicio)] sm:[transition:flex-basis_0.38s_cubic-bezier(.23,1,.32,1)]" style={{ "--ccr-ancho-servicio": "60%" } as CSSProperties}>
                <Search className="h-5 w-5 shrink-0 text-[#162543] sm:hidden" aria-hidden />
                <input
                  type="text"
                  value={service}
                  onChange={(e) => { recienElegidoRef.current = false; setService(e.target.value); setServiceSel(null); }}
                  ref={servicioInputRef}
                  enterKeyHint="search"
                  onKeyDown={handleKeyDown}
                  onFocus={() => { if (abrirBuscadorCompleto("servicio")) return; setFoco("svc"); if (listaSugerencias.length > 0) setOpenSug(true); }}
                  onBlur={() => { setFoco((f) => (f === "svc" ? null : f)); setTimeout(() => setOpenSug(false), 120); }}
                  placeholder=""
                  aria-label={t("searchPlaceholderShort")}
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-[#162543] placeholder:text-[#6b7686] focus:outline-none sm:text-lg"
                  role="combobox"
                  aria-expanded={openSug && listaSugerencias.length > 0}
                  aria-controls={idServicios}
                  aria-activedescendant={openSug && activeIdx >= 0 && activeIdx < listaSugerencias.length ? `${idServicios}-${activeIdx}` : undefined}
                  aria-autocomplete="list"
                />
                {/* «Busca» FIJO Y EL SERVICIO SUBE (3-oct-2026), como las búsquedas
                    sugeridas de Uber Eats: solo cambia la palabra, con un
                    deslizamiento corto hacia arriba. Sin «…» y sin máquina de
                    escribir, que distrae. Encima del campo vacío y sin tocar
                    nada: el toque llega al campo de abajo. */}
                {/* «Busca» fijo y el servicio que rueda (ver RodilloDeEjemplos): encima
                    del campo vacío y sin tocar nada, el toque llega al campo. */}
                {/* Directory on: the word is the slide's (owner 2026-12-16), with production's roll, changing with the photo. */}
                {!service && <RodilloDeEjemplos quieto={!!service} {...(conSlides ? { palabras: slides!.map((x) => x.title), claves: slides!.map((x) => x.key), indice: rotacion.current, anterior: rotacion.previous } : {})}
                  // «Busque técnicos de redes» is the longest slide word: under 360 px it gets 13 px so it is never cut.
                  className={cn("pointer-events-none absolute inset-y-0 left-8 right-2 text-[16px] text-[#6b7686] sm:left-0 sm:text-lg", conSlides && "max-[359px]:text-[13px]")} />}
                <SuggestionsDropdown id={idServicios} anchorRef={pildoraRef} open={openSug} suggestions={listaSugerencias} activeIdx={activeIdx} onPick={(s) => selectSuggestion(s)} />
              </div>
              {/* Divider + location autocomplete */}
              {/* EN EL TELÉFONO, UNA SOLA LÍNEA (3-oct-2026): tocarla abre el
                  buscador completo, que ya pide servicio y ubicación. Dos campos
                  que abren lo mismo eran uno de más. En computadora siguen los dos. */}
              <div className="hidden h-px w-full shrink-0 bg-[#e3e9ef] sm:mx-4 sm:my-3 sm:block sm:h-auto sm:w-px sm:self-stretch sm:bg-[#cfd8e2]" />
              <div ref={locDesktopRef} className="hidden h-[54px] min-w-0 shrink-0 items-center gap-2 sm:flex sm:h-full sm:flex-1 sm:shrink">
                <MapPin className="h-5 w-5 shrink-0 text-[#162543] sm:h-6 sm:w-6" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => handleLocationChange(e.target.value)}
                  ref={ubicacionInputRef}
                  enterKeyHint="search"
                  onKeyDown={handleLocKeyDown}
                  onFocus={() => { if (abrirBuscadorCompleto("ubicacion")) return; setFoco("loc"); ensureMaps(); setOpenLoc(location.trim().length >= 2); }}
                  onBlur={() => { setFoco((f) => (f === "loc" ? null : f)); setTimeout(() => setOpenLoc(false), 120); }}
                  placeholder={t("location")}
                  className="w-full min-w-0 flex-1 bg-transparent text-[16px] text-[#162543] placeholder:text-[#6b7686] focus:outline-none sm:text-lg"
                  role="combobox"
                  aria-label={t("location")}
                  aria-expanded={openLoc}
                  aria-controls={idLugares}
                  aria-activedescendant={openLoc && locActive >= 0 && locActive < locSug.length ? `${idLugares}-${locActive}` : undefined}
                  aria-autocomplete="list"
                />
                <LocationDropdown id={idLugares} anchorRef={pildoraRef} open={openLoc && location.trim().length >= 2} suggestions={locSug} addresses={addrSug} activeIdx={locActive} onPick={(s) => selectLocation(s)} onPickAddress={selectAddress} onNearMe={requestNearMe} nearMeLabel={t("nearMe")} geoLoading={geoLoading} />
              </div>
              {/* En computadora, la lupa que busca (como Angi). En el teléfono no:
                  se confirma desde el teclado tras completar ambos campos. */}
              <button
                type="submit"
                aria-label={t("search")}
                className="ml-2 hidden h-12 w-12 shrink-0 place-items-center rounded-full bg-[#009FD9] text-white shadow-[0_6px_16px_-6px_rgba(0,159,217,0.8)] transition hover:bg-[#0089bb] lg:grid"
              >
                <Search className="h-5 w-5" strokeWidth={2.6} />
              </button>
            </div>
          </div>

        </form>
        {/* La otra forma de conseguir quien te ayude, en una línea: pedirlo y que te escriban. */}
        <p className="mt-3 text-center whitespace-nowrap text-[12.5px] font-semibold sm:text-[14px] text-white/90 drop-shadow lg:text-left">
          {t("pidePrefijo")}{" "}
          <Link href="/publicar-solicitud" className="font-extrabold text-white underline decoration-[#7fd3f7] decoration-2 underline-offset-4">{t("pideEnlace")}</Link>
        </p>
        <p className="mt-1.5 text-center text-[12.5px] font-semibold sm:text-[14px] lg:text-left">
          <Link href="/resenar" data-home-review className="inline-block py-1 text-white/90 underline decoration-white/40 underline-offset-4 drop-shadow">{tResena("enlace")}</Link>
        </p>

        {/* Sentinel — IntersectionObserver in navbar watches this */}
        <div id="hero-search-sentinel" aria-hidden className="h-0" />

        {geoError && (
          <p className="mt-3 text-center text-xs font-semibold text-red-200">{geoError}</p>
        )}

      </div>

      </div>
      </div>
    </section>
  );
}
