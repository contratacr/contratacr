"use client";
import { PriceGuideLink } from "@/components/price-guides/price-guide-link";
import { getCantonById, getProvinceById, getProvinceBySlugOrId } from "@/lib/data/cr-geography";
import { ContactButton } from "@/components/professionals/contact-button";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { useSiteFeatures } from "@/components/site-features";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import {PRO_UI_ENABLED} from '@/lib/pro/enabled-client';
import { WorkplaceDirections, WorkplaceDirectionsButton, WorkplaceQuickDirections } from "@/components/professionals/workplace-directions";
import { ContactRows, InfoRowBody, INFO_LIST, INFO_ROW, MapAppButtons, PROFILE_BLOCKS, PROFILE_H2, PROFILE_HEADER_FLAT, PROFILE_NAME_PHONE, PROFILE_SECTIONS, PROFILE_SIMILAR_BAND, PROFILE_TEXT, ProfileMetaLine, ProfileQuickActions, ProfileRatingLine, ProfileRatingValue, QUICK_ACTION, profileHeaderSpacing, shortUrl } from "@/components/profile-page/profile-layout";
import { readableText } from "@/lib/readable-text";
import { coverageKey, coversArea, directionsUrl, publicWorkplaces, serviceAreaSentence, sinCodigoDeMapa, wazeUrl, type ServiceAreaName } from "@/lib/public-workplaces";
import { serviceModalities } from "@/components/professionals/service-modalities";
import type { CoverageArea } from "@/lib/public-workplaces";

import { CvProfileDetails } from "@/components/professionals/cv-profile";
import { hasCv, normalizeCv } from "@/lib/cv/model";
import { PromotionHistory } from "@/components/pro/promotion-history";

import { nombreDeSaludo } from "@/lib/nombres";
import { ProfileIdentityName, profileIdentityAvatarClass } from "@/components/professionals/profile-identity-name";

import { sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";

import { esRutaDeBusqueda } from "@/lib/buscar-url";
import { rutaEmpleo, rutaPromocion } from "@/lib/marketplace-url";
import { FichaVacio } from "@/components/professionals/ficha-vacio";
import { enlacePerfil } from "@/lib/profile-url";
import { useState, useEffect, useLayoutEffect, useCallback, useRef, type ReactNode } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useParams, useSearchParams } from "next/navigation";
import {
  MapPin, Video, Shield, ArrowLeft, Star, Briefcase, Banknote, BadgeCheck, Languages,
  Flag, SearchX, Globe, BadgePercent, Share2, Link2, ChevronRight, Bookmark,
  Ban, Phone,
  ExternalLink,
} from "lucide-react";
import { SIDE_ROW, SIDE_ROW_REVERSED, SIDE_TITLE, SideCard, SideCards, SideList, SideRowBody } from "@/components/profile-page/side-cards";
import { CARD_HIDDEN_WITH_COVER, CoverAvatar, CoverHero, DesktopCover } from "@/components/profile-page/cover-hero";
import { FotoDeAvatar } from "@/components/ui/foto-de-avatar";
import { SpyTabs } from "@/components/profile-page/spy-tabs";
import { usePegadoAlRas } from "@/lib/ui/pegado-al-ras";
import { Modal } from "@/components/ui/modal";
import { VerificationInfo } from "@/components/ui/verification-info";
import { InstagramIcon, FacebookIcon, TikTokIcon, LinkedInIcon } from "@/components/icons/social-icons";
import { buildSocialUrl, buildWebsiteUrl } from "@/lib/social";
import { Link } from "@/i18n/navigation";
import { AvisoNoLogroContactar } from "@/components/professionals/aviso-no-logro-contactar";
import { hayPantallaAnterior, renombrarPantallaActual, rutaAnterior, volverHastaSalir } from "@/lib/volver-por-historial";
import { Navbar } from "@/components/layout/navbar";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { LandingFooter } from "@/components/landing/landing-footer";
import { ImagePreviewDialog } from "@/components/ui/image-preview-dialog";
import { getInitials, cn } from "@/lib/utils";
import { RecordRecentVisit } from "@/components/mobile/record-recent-visit";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { anyVideoConsultCategory, getCategoryLabel, esServicioDelCatalogo } from "@/lib/data/categories";
import { casoProfession } from "@/lib/services";
import { addTaxIncludedToPriceLabel, formatServicePrice, primaryPricingLabel, splitPricingLabel } from "@/lib/pricing";
import { languageLabel } from "@/lib/data/languages";
import { insurerLabel } from "@/lib/data/insurers";
import { ReviewSection } from "@/components/professionals/review-section";
import { CaseShowcase } from "@/components/professionals/case-showcase";
import { ProfileHero } from "@/components/professionals/profile-hero";
import { ProfileSimilar, type SimilarPro } from "@/components/professionals/profile-similar";
import { BrandIconBadge } from "@/components/ui/brand-icon-badge";
import { ReportProfileModal } from "@/components/professionals/report-profile-modal";
import { createClient } from "@/lib/supabase/client";
import { getDashboardCache, setDashboardCache } from "@/lib/dashboard-prefetch-cache";
import { ProfessionalSchedule } from "@/components/professionals/professional-schedule";
import { ProfileHeaderStatus, ProfileHoursBlock, ProfileWorkHours } from "@/components/professionals/work-status-line";
import type { WorkHours } from "@/lib/work-hours";
import { useGuardarProfesional, type SavedPro } from "@/components/professionals/save-button";
import { MenuFicha } from "@/components/ui/menu-ficha";
import { CaraCompartir, useCompartir } from "@/components/ui/boton-compartir";
import type { ProfessionalDetail } from "@/lib/queries/professionals";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { trackInteraction } from "@/lib/analytics/interaction-events";
import { r2Large, r2Thumb } from "@/lib/r2-image-url";
import { formatOfferBeforePrice, formatOfferPrice, offerDiscountPercent, type ProfessionalOffer } from "@/lib/offers";
import { formatJobSalary, WORKPLACE_TYPES, type JobPost } from "@/lib/jobs";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { PerfilSkeleton } from "@/components/ui/section-skeletons";
import { useNativeApp } from "@/hooks/use-native-app";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useArrastreHorizontal } from "@/hooks/use-arrastre-horizontal";
import { useDesvanecidoDeCarril } from "@/hooks/use-desvanecido-de-carril";
import { FlechasDeCarril } from "@/components/ui/flechas-de-carril";
import { BloquearUsuarioModal } from "@/components/moderation/bloquear-usuario-modal";

// ─── WhatsApp icon ────────────────────────────────────────────────────────────
// ─── Sub-rating row ───────────────────────────────────────────────────────────
// ─── Tab types ────────────────────────────────────────────────────────────────
type Tab = "disponibilidad" | "servicios" | "promociones" | "empleos" | "casos" | "certificaciones" | "resenas" | "sobre";

function searchParamFromUrl(key: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(key);
}
function safeProfileReturnHref(value: string | null): string {
  if (!value) return "/profesionales";
  let href = value;
  try {
    href = decodeURIComponent(value);
  } catch {
    href = value;
  }
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return "/profesionales";
  const path = href.split(/[?#]/u)[0]?.replace(/^\/(?:es|en)(?=\/|[?#]|$)/u, "") || "/";
  const allowed = path === "/"
    || path === "/profesionales"
    || path.startsWith("/profesionales/")
    || path === "/promociones"
    || path.startsWith("/promociones/")
    || path === "/empleos"
    || path.startsWith("/empleos/")
    || path.startsWith("/dashboard/cliente")
    || path.startsWith("/dashboard/profesional")
    || path === "/mensajes"
    || path === "/notificaciones"
    || esFichaCorta(path);
  // The i18n <Link> re-adds the locale: hand back a bare path even when the
  // sender included one, so the return never becomes /es/es/... .
  return allowed ? sinPrefijoDeIdioma(href) : "/profesionales";
}

function profileReturnLabel(href: string, t: (key: string) => string) {
  const path = href.split(/[?#]/u)[0]?.replace(/^\/(?:es|en)(?=\/|[?#]|$)/u, "") || "/";
  const params = new URLSearchParams(href.includes("?") ? href.split("?")[1]?.split("#")[0] : "");
  if (path.startsWith("/promociones")) return t("backToPromotions");
  if (path.startsWith("/empleos")) return t("backToJobs");
  if (path.startsWith("/dashboard/profesional")) {
    if (params.get("tab") === "saved") return t("backToFavorites");
    return t("backToMyDashboard");
  }
  if (path.startsWith("/dashboard/cliente")) {
    if (params.get("tab") === "connections") return t("backToConnections");
    if (params.get("tab") === "saved") return t("backToFavorites");
    return t("backToMyDashboard");
  }
  if (path.startsWith("/mensajes")) return t("backToMessages");
  if (path === "/") return t("backToHome");
  if (esFichaCorta(path)) return t("backToProfile");
  return t("backToResults");
}

// The profile's own short address (contratacr.com/nombre-1a2b3c4d5e, the one the address bar shows after the
// replace): another profile, so «Volver al perfil» to it, never the /profesionales index (owner 2026-12-21).
function esFichaCorta(path: string): boolean {
  return /^\/[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{8,12}$/u.test(path);
}

// El regreso calculado se guarda por ficha: al limpiar la dirección (?from= se
// quita) la ficha puede volver a montarse y ya no lo encontraría en la URL.
const CLAVE_REGRESO = "ccr:regreso-de-ficha";
function regresoGuardado(): string | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(CLAVE_REGRESO) || "null") as { ficha: string; a: string } | null;
    return d && d.ficha === fichaDeLaDireccion() ? d.a : null;
  } catch { return null; }
}
function guardarRegreso(a: string) {
  try { sessionStorage.setItem(CLAVE_REGRESO, JSON.stringify({ ficha: fichaDeLaDireccion(), a })); } catch { /* sin almacenamiento */ }
}
function fichaDeLaDireccion(): string {
  // /profesionales/nombre-1a2b3c4d o /nombre: el nombre sin el sufijo.
  const ultimo = window.location.pathname.split("/").filter(Boolean).pop() ?? "";
  return ultimo.replace(/-[a-z0-9]{8}$/, "");
}

function initialProfileReturnHref() {
  const explicit = searchParamFromUrl("from");
  if (explicit) { const a = safeProfileReturnHref(explicit); guardarRegreso(a); return a; }
  const guardado = regresoGuardado();
  if (guardado) return guardado;
  // La pantalla anterior DENTRO de la app (portada, una lista…). El referrer
  // del navegador no cambia al navegar dentro del app: desde la portada la
  // flecha decía «Volver a resultados» y llevaba a la búsqueda.
  const anterior = typeof window !== "undefined" ? rutaAnterior() : null;
  if (anterior && (!anterior.includes("/profesionales/") || esRutaDeBusqueda(anterior.split("?")[0], esServicioDelCatalogo))) {
    return safeProfileReturnHref(anterior);
  }
  if (typeof document !== "undefined" && document.referrer) {
    try {
      const referrer = new URL(document.referrer);
      // Otro perfil no es un lugar al que volver; la búsqueda de un servicio
      // (/profesionales/techos) sí, aunque tenga la misma forma.
      if (referrer.origin === window.location.origin && (!referrer.pathname.includes("/profesionales/") || esRutaDeBusqueda(referrer.pathname, esServicioDelCatalogo))) {
        return safeProfileReturnHref(`${referrer.pathname}${referrer.search}${referrer.hash}`);
      }
    } catch {
      return "/profesionales";
    }
  }
  return "/profesionales";
}

// ─── Main page ────────────────────────────────────────────────────────────────
type ProfilePageData = {
  pro: ProfessionalDetail;
  offers: ProfessionalOffer[];
  jobs: JobPost[];
};

/**
 * La ficha pública. La arma el servidor con `fichaInicial` y este componente la
 * pinta desde el primer cuadro; después revalida en silencio.
 *
 * Antes pedía el perfil al montar y hasta entonces solo había un esqueleto: el
 * primer pintado tardaba 2,6 s en un teléfono (medido en producción) y el HTML
 * que recibía Google no traía ni el nombre ni los servicios, solo los
 * metadatos. El dato ya lo tenía el servidor —la cabecera lo consulta para los
 * metadatos, con la misma consulta cacheada—, así que traerlo no cuesta nada.
 */
export default function ProfilePage({ fichaInicial, ofertasIniciales = [], empleosIniciales = [], similaresIniciales, horario, telefono }: { /** 8 digits, only when the professional accepts calls. */ telefono?: string; fichaInicial?: ProfessionalDetail | null; ofertasIniciales?: ProfessionalOffer[]; empleosIniciales?: JobPost[]; similaresIniciales?: SimilarPro[]; horario?: { hours: WorkHours; renderedAt: number } }) {
  const t = useTranslations("profile");
  const tMenu = useTranslations("menuFicha");
  const tVolver = useTranslations("marketplaceReturn");
  const locale = useLocale();
  const catLabel = (id?: string | null) => id ? getCategoryLabel(id, locale) : "";
  const routeParams = useParams();
  const routeSlugParam = routeParams?.slug;
  const routeSlug = Array.isArray(routeSlugParam) ? routeSlugParam[0] : routeSlugParam;
  const [professional, setProfessional] = useState<ProfessionalDetail | null>(fichaInicial ?? null);
  // NACEN CON LO QUE PINTÓ EL SERVIDOR. Arrancando en [] la fila de pestañas
  // salía con cinco y pasaba a siete al llegar la consulta del navegador:
  // «Promociones» y «Empleos» aparecían tarde y corrían de sitio a las demás.
  const [publicOffers, setPublicOffers] = useState<ProfessionalOffer[]>(ofertasIniciales);
  const [publicJobs, setPublicJobs] = useState<JobPost[]>(empleosIniciales);
  // Con la ficha del servidor no hay nada que esperar: se pinta y la consulta
  // de fondo solo confirma.
  const [loading, setLoading] = useState(!fichaInicial);
  const [proNotFound, setProNotFound] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // The logged-in viewer's role-aware panel route — drives the "Volver a mi panel"
  // button on the "Profesional no encontrado" screen so a signed-in visitor is never
  // stranded. `null` = logged out (that screen then shows only "Buscar profesionales").
  const [panelHref, setPanelHref] = useState<string | null>(null);
  // La pestaña sale de la URL, no de un estado inicial: al volver desde un
  // empleo o una oferta (?tab=empleos) la primera pintura ocurre en el servidor,
  // donde no hay URL, y el perfil se abría siempre en "Disponibilidad".
  const searchParams = useSearchParams();
  const tabFromUrl = ((): Tab | null => {
    // ?tab=curriculum es el nombre visible de la pestaña "certificaciones".
    const value = searchParams.get("tab") === "curriculum" ? "certificaciones" : searchParams.get("tab");
    return (["disponibilidad", "servicios", "promociones", "empleos", "casos", "certificaciones", "resenas", "sobre"] as const).includes(value as Tab)
      ? (value as Tab)
      : null;
  })();
  const [chosenTab, setChosenTab] = useState<Tab | null>(null);
  const activeTab = chosenTab ?? tabFromUrl ?? "servicios";
  // Pestañas ya abiertas: se quedan montadas (ocultas) en vez de desmontarse.
  // Al desmontarse, volver a una armaba todo de cero y cada foto arrancaba en
  // blanco para aparecer 100 ms después: eso era el parpadeo al cambiar de
  // pestaña.
  const [pestanasVisitadas, setPestanasVisitadas] = useState<Set<string>>(() => new Set());
  const setActiveTab = (next: Tab) => {
    // One page (directory on): «Más información», the rating, etc. scroll to that section instead of switching.
    if (unaPagina) {
      const el = document.getElementById(`perfil-${next}`);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (64 + 48), behavior: "smooth" });
      return;
    }
    if (next === activeTab) return;
    if (activeTab === "resenas") {
      const detail = { proceed: () => setChosenTab(next), handled: false };
      window.dispatchEvent(new CustomEvent("ccr:confirm-unsaved-action", { detail }));
      if (detail.handled) return;
    }
    setChosenTab(next);
  };
  const previousActiveTabRef = useRef<Tab | null>(null);
  // En computadora las pestañas se arrastran con el mouse (ver el hook).
  const carrilPestanasRef = useRef<HTMLDivElement | null>(null);
  // The tab bar sits flush under the app bar also when the app scrolls `main` (lib/ui/pegado-al-ras.ts).
  const barraPestanasRef = useRef<HTMLDivElement | null>(null);
  usePegadoAlRas(barraPestanasRef);
  useArrastreHorizontal(carrilPestanasRef);
  // LAS PESTAÑAS QUE NO CABEN TIENEN QUE DECIRLO. Con siete secciones, en el
  // teléfono «Formación» e «Información» quedaban fuera y la fila se cortaba
  // contra el filo: parecía que esas secciones no existían. El mismo degradado
  // que el resto de los carriles del app, y flechas en computadora.
  const { mascara: mascaraPestanas } = useDesvanecidoDeCarril(carrilPestanasRef);
  // Opening another section starts from its top: if the previous section was
  // scrolled past the pinned tab strip, bring the sections card back up.
  useEffect(() => {
    const previous = previousActiveTabRef.current;
    previousActiveTabRef.current = activeTab;
    // La tira de pestañas se desplaza para mostrar la activa: al volver desde un
    // empleo, "Empleos" quedaba fuera de la vista y parecía que no había pestaña.
    if (previous === null || previous === activeTab) return;
    const strip = document.querySelector("[data-profile-tabs]");
    const card = document.getElementById("resenas");
    if (!strip || !card) return;
    if (card.getBoundingClientRect().top < strip.getBoundingClientRect().top - 2) {
      card.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [activeTab]);
  const cantidadPestanas = publicOffers.length + publicJobs.length;
  // En computadora la disponibilidad no es una pestaña sino la columna de la
  // derecha, así que ahí esa pestaña no existe y se cae a la siguiente.
  useEffect(() => {
    const seleccionada = document.querySelector<HTMLElement>('[data-profile-tabs] [aria-selected="true"]');
    const carril = seleccionada?.parentElement;
    if (!seleccionada || !carril) return;
    // Solo se mueve la tira si la pestaña activa no se ve entera. Antes usaba
    // offsetLeft, que se mide contra la tarjeta y no contra la tira: la primera
    // pestaña quedaba cortada por la izquierda sin necesidad.
    const tab = seleccionada.getBoundingClientRect();
    const tira = carril.getBoundingClientRect();
    if (tab.left >= tira.left - 1 && tab.right <= tira.right + 1) return;
    const izquierda = tab.left - tira.left + carril.scrollLeft;
    carril.scrollLeft = Math.max(0, izquierda - (carril.clientWidth - tab.width) / 2);
  }, [activeTab, cantidadPestanas]);

  // El destino de "volver" depende de la URL, y la primera pintura ocurre en el
  // servidor, donde no hay URL: calcularlo ahí dejaba el botón clavado en
  // "Volver a resultados" aunque vinieras del panel. Se resuelve en el cliente,
  // apenas monta, y de ahí no vuelve a cambiar.
  // `?from=` viene en la dirección y el servidor SÍ la conoce: con eso el primer
  // pintado ya trae el destino correcto (las tarjetas de /buscar y del panel lo
  // mandan). El referrer, que solo existe en el navegador, apenas afina después.
  const [assistantReturn, setAssistantReturn] = useState(false);
  const [profileReturnHref, setProfileReturnHref] = useState(() => {
    const explicit = searchParams.get("from");
    return explicit ? safeProfileReturnHref(explicit) : "/profesionales";
  });
  useEffect(() => {
    const destination = initialProfileReturnHref();
    let fromAssistant = false;
    try {
      const origin = sessionStorage.getItem("ccr:volver-al-asistente");
      fromAssistant = !!origin && safeProfileReturnHref(origin) === destination;
    } catch { /* Regular route label without storage. */ }
    const frame = requestAnimationFrame(() => {
      setProfileReturnHref(destination);
      setAssistantReturn(fromAssistant);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // LA BARRA DE DIRECCIONES CON EL ENLACE BONITO (4-oct-2026): ya calculado el
  // regreso, la dirección pasa a contratacr.com/nombre-apellido —la misma de
  // «Copiar enlace»— sin «?from=…» ni el sufijo. Recargarla abre la misma ficha
  // (el middleware la sirve ahí). Otros parámetros (?tab=…) se conservan.
  useEffect(() => {
    if (!professional?.slug || searchParamFromUrl("preview") === "1") return;
    const corta = new URL(enlacePerfil(professional.slug, window.location.origin)).pathname;
    const prefijo = /^\/en(?=\/|$)/.test(window.location.pathname) ? "/en" : "";
    const params = new URLSearchParams(window.location.search);
    params.delete("from");
    const cadena = params.toString();
    const destino = `${prefijo}${corta}${cadena ? `?${cadena}` : ""}${window.location.hash}`;
    const previa = `${window.location.pathname}${window.location.search}`;
    if (destino !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", destino);
      // Same screen, new address: the in-app screen trail must know it, or «Volver» thinks the ficha was opened directly.
      renombrarPantallaActual(previa);
    }
  }, [professional?.slug]);
  // En la app la barra de arriba siempre toma el «volver» (y ya se sabe en el
  // servidor por la cookie): la fila propia de la ficha no se pinta para
  // luego esconderse, que subía toda la ficha 85 px al llegar la confirmación.
  const appNativa = useNativeApp();
  // Directorio encendido (test): la ficha toma el aspecto de las tarjetas de resultados (Isaac, 26-nov-2026). Con el
  // directorio apagado (producción) todo queda igual.
  // Owner 2026-11-26: the professional profile stays exactly as in production, also with the directory on.
  // The redesign branches below are kept but off; switch this back to the directory flag to bring them back.
  const directoryOn = false as boolean;
  const directorioEncendido = useSiteFeatures().directorySections.length > 0;
  // Con el directorio encendido el servidor ya pinta «← Volver a resultados» en la barra (`seccionInicial`), también en la
  // web: la fila propia no se dibuja nunca en el teléfono (2026-12-22, salía repetida y la ficha saltaba 85 px).
  const barraEsDeLaFicha = appNativa || directorioEncendido;
  const [navbarOwnsHeader, setNavbarOwnsHeader] = useState(() => barraEsDeLaFicha && searchParams.get("preview") !== "1");
  // Deep-link support: /profesionales/[slug]?tab=casos opens that tab.
  // Preview mode (?preview=1): a pro opened "Ver cómo me ven los clientes" from
  // their panel → show a clear "Volver a mi panel" bar so they never get stuck.
  const [previewMode] = useState(() => searchParamFromUrl("preview") === "1");
  // Directory on (test, owner 2026-12-10): one page like the business pages (sections one under the other + SpyTabs).
  const unaPagina = directorioEncendido && !previewMode;
  // The profession the client searched/filtered by (?categoria=): the contact
  // buttons carry it as context.
  // The service of interest: from the search (?categoria=) or, directory on, the one chosen in the «Contactar» card.
  const [activeCategory] = useState<string | undefined>(() => searchParamFromUrl("categoria") ?? undefined);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [viewerId, setViewerId] = useState<string | null>(null);
  // Quién visita se pregunta de una vez, sin esperar a la ficha: de eso depende que las acciones de la ficha propia queden
  // bloqueadas, y antes llegaba al final de una cadena de tres peticiones.
  useEffect(() => {
    let vivo = true;
    void createClient().auth.getUser().then(({ data }) => {
      if (!vivo) return;
      setViewerId(data.user?.id ?? null);
      setIsAuthenticated(!!data.user);
    });
    return () => { vivo = false; };
  }, []);
  const [slug, setSlug] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  /** Reason preselected in the report form («Sugerir un cambio» → outdated information). */
  const [motivoReporte, setMotivoReporte] = useState<string | undefined>(undefined);
  /** Service chosen in the side card's radio list (computers); empty = the profile's own. */
  const [servicioElegido, setServicioElegido] = useState("");
  // BLOQUEAR (6-oct-2026, regla 1.2 de Apple): desde el «···». Si esta cuenta
  // ya bloqueó a este profesional, la ficha no se muestra.
  const [bloqueando, setBloqueando] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const tBloqueo = useTranslations("bloqueo");
  useEffect(() => {
    if (!viewerId || !professional?.profileId || viewerId === professional.profileId) return;
    let vivo = true;
    fetch("/api/block").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (vivo && d?.blocked?.some((b: { id: string }) => b.id === professional.profileId)) setBloqueado(true);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [viewerId, professional?.profileId]);
  const [menuFichaAbierto, setMenuFichaAbierto] = useState(false);
  // Aviso de "enlace copiado" del botón Compartir. Vive aquí, con el resto de
  // los hooks: debajo de los `return` de carga React contaba un hook de más.
  const { compartir: compartirEnlace, avisoNodo: avisoCompartir } = useCompartir();
  // LA BARRA DICE SIEMPRE LO MISMO: a dónde devuelve la flecha.
  //
  // Antes cambiaba al desplazar: cuando el nombre de la tarjeta salía de la
  // vista, el rótulo pasaba de «Volver a resultados» al nombre del profesional
  // —la convención de iOS del título grande que se recoge—. Deja de funcionar
  // desde que el rótulo va PEGADO A LA FLECHA: ahí «← Redes Bahía» se lee como
  // «volver a Redes Bahía», que es justo lo contrario de lo que hace. Y rompe la
  // regla de la casa: un control no cambia de texto mientras uno lo mira.
  //
  // El nombre no se pierde: es el h1 de la tarjeta, y está a un dedo de
  // distancia hacia arriba.
  // Notificaciones usa el rótulo compartido de las fichas (en messages/*.json).
  const rotuloDeRegreso = assistantReturn ? tVolver("backToAssistant") : profileReturnHref === "/notificaciones" ? tVolver("backToNotifications") : profileReturnLabel(profileReturnHref, tVolver);
  const tituloBarra = rotuloDeRegreso;
  // El «...» (guardar, compartir, reportar) solo tiene sentido con una ficha que mostrar.
  const hayFicha = !loading && !proNotFound && !!professional;
  // De capa: la barra cambia en el mismo cuadro que la pantalla, al entrar y al volver.
  useLayoutEffect(() => {
    if (previewMode) return;
    const global = window as unknown as {
      __ccrSectionHeader?: string | null;
      __ccrSectionActive?: boolean;
      __ccrSectionShare?: boolean;
      __ccrSectionMenu?: boolean;
      __ccrSectionVolver?: boolean;
      __ccrSectionCentrado?: boolean;
    };
    global.__ccrSectionHeader = tituloBarra;
    global.__ccrSectionActive = true;
    global.__ccrSectionShare = false;
    // El «...» de la barra, igual que en Empleos, Promociones y Proyectos:
    // guardar, compartir y reportar en el mismo orden y en la misma hoja.
    global.__ccrSectionMenu = hayFicha;
    global.__ccrSectionVolver = true;
    // Con el directorio encendido el rótulo va centrado, como en la ficha de un lugar.
    global.__ccrSectionCentrado = directorioEncendido;
    window.dispatchEvent(new CustomEvent("ccr:section-header", { detail: { title: tituloBarra, menu: hayFicha, volver: true, centrado: directorioEncendido } }));
    return () => {
      global.__ccrSectionHeader = null;
      global.__ccrSectionActive = false;
      global.__ccrSectionShare = false;
      global.__ccrSectionMenu = false;
      global.__ccrSectionVolver = false;
      global.__ccrSectionCentrado = false;
      // En la app la barra nunca suelta el «volver»: bajar la bandera aquí
      // pintaba la fila propia un cuadro entre un rótulo y el siguiente.
      if (!barraEsDeLaFicha) setNavbarOwnsHeader(false);
      window.dispatchEvent(new CustomEvent("ccr:section-header", { detail: null }));
    };
  }, [previewMode, tituloBarra, hayFicha, barraEsDeLaFicha, directorioEncendido]);

  const volverRef = useRef<(() => void) | null>(null);
  const assistantReturnRef = useRef(false);
  useEffect(() => { assistantReturnRef.current = assistantReturn; }, [assistantReturn]);
  const compartirRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    // Sin ficha (perfil no encontrado) el «volver» de la ficha no existe:
    // la flecha regresa a la pantalla anterior, o al inicio si no hay.
    const onBack = () => {
      // Vista previa: la flecha la atiende su SectionHeaderTitle (vuelve al panel).
      if (previewMode) return;
      // THE SCREEN IT CAME FROM, BY THE HISTORY (owner 2026-12-21, iPhone app): with an in-app screen behind, the
      // arrow and the edge swipe step back exactly like the browser's back — same filters, list height and map.
      // The computed «Volver a…» address is only for a profile opened directly (no screen behind in this tab):
      // comparing it with the last screen seen pushed a NEW results page whenever they differed (back from a second
      // profile, or after going back once), and the next back then landed on an older page or the home page.
      if (hayPantallaAnterior()) { if (assistantReturnRef.current) window.dispatchEvent(new Event("contratacr:open-ai")); volverHastaSalir(); return; }
      if (volverRef.current) return volverRef.current();
      if (hayPantallaAnterior()) volverHastaSalir();
      else window.location.assign("/");
    };
    const onShare = () => compartirRef.current?.();
    const onAck = () => setNavbarOwnsHeader(true);
    const onMenu = () => setMenuFichaAbierto(true);
    // La barra pudo confirmar antes de que esto escuchara: el aviso viaja
    // también como bandera, si no la ficha dibujaba su propio «volver» además
    // del de la barra.
    if ((window as unknown as { __ccrSectionAck?: boolean }).__ccrSectionAck) onAck();
    window.addEventListener("ccr:section-back", onBack);
    window.addEventListener("ccr:section-share", onShare);
    window.addEventListener("ccr:section-menu", onMenu);
    window.addEventListener("ccr:section-header-ack", onAck);
    return () => {
      window.removeEventListener("ccr:section-back", onBack);
      window.removeEventListener("ccr:section-share", onShare);
      window.removeEventListener("ccr:section-menu", onMenu);
      window.removeEventListener("ccr:section-header-ack", onAck);
    };
  }, [previewMode]);
  // «¿NO LOGRÓ CONTACTAR AL PROFESIONAL?» (4-oct-2026, texto 16-dic-2026): tras
  // abrir WhatsApp, al volver a la ficha se ofrece publicar una solicitud.
  // Una sola vez por visita, como en la página de un negocio: cerrado con la ✕
  // ya no vuelve a salir.
  const [ofrecerProyecto, setOfrecerProyecto] = useState(false);
  useEffect(() => {
    let abrio = false;
    let yaSalio = false;
    const alAbrir = () => { abrio = true; };
    const alVolver = () => {
      if (!abrio || yaSalio || document.visibilityState !== "visible") return;
      yaSalio = true;
      setOfrecerProyecto(true);
    };
    window.addEventListener("ccr:whatsapp-abierto", alAbrir);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      window.removeEventListener("ccr:whatsapp-abierto", alAbrir);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, []);
  const [serviceDescriptionOpen, setServiceDescriptionOpen] = useState<{ title: string; description: string } | null>(null);

  // Recarga puntual del perfil (tras publicar una reseña, por ejemplo): pide
  // los datos frescos y actualiza lista, promedio y contador.
  const reloadProfessional = useCallback(async () => {
    if (!routeSlug) return;
    try {
      const res = await fetch(`/api/professionals/${routeSlug}`, { cache: "no-store" });
      if (!res.ok) return;
      const fresh: ProfessionalDetail | null = await res.json();
      if (!fresh) return;
      setProfessional((current) => (current ? { ...current, ...fresh } : fresh));
      const cached = getDashboardCache<ProfilePageData>(`profile:${routeSlug}`);
      if (cached) setDashboardCache(`profile:${routeSlug}`, { ...cached, pro: fresh });
    } catch {
      /* una recarga fallida deja los datos que ya estaban */
    }
  }, [routeSlug]);

  useEffect(() => {
    async function load() {
      if (!routeSlug) return;
      // A profile seen before paints from the cache at once (five minutes in
      // this tab) and refreshes quietly; a first visit shows the loading state.
      const cacheKey = `profile:${routeSlug}`;
      const warm = getDashboardCache<ProfilePageData>(cacheKey);
      if (warm) {
        setProfessional(warm.pro);
        setPublicOffers(warm.offers);
        setPublicJobs(warm.jobs);
        setLoading(false);
      } else if (!fichaInicial) {
        setLoading(true);
      }
      setProNotFound(false);
      setLoadFailed(false);
      setSlug(routeSlug);
      let pro: ProfessionalDetail | null;
      let copied: { ofertas: ProfessionalOffer[]; empleos: JobPost[] } | undefined;
      try {
        const res = await fetch(`/api/professionals/${routeSlug}?publicaciones=1`);
        if (res.status === 404) { setProNotFound(true); setLoading(false); return; }
        if (!res.ok) throw new Error(`profile-${res.status}`);
        const { publicaciones, ...ficha } = await res.json() as ProfessionalDetail & { publicaciones?: { ofertas: ProfessionalOffer[]; empleos: JobPost[] } };
        pro = ficha;
        copied = publicaciones;
      } catch {
        // Not «not found»: a profile already on screen stays; without one, the screen says it could not load.
        setLoadFailed(true); setLoading(false); return;
      }
      if (!pro) { setProNotFound(true); setLoading(false); return; }
      const supabase = createClient();
      const today = new Date().toISOString().slice(0, 10);
      const [offersResult, jobsResult, authResult] = await Promise.all([
        copied ? { data: copied.ofertas } : supabase
          .from("professional_offers")
          .select("id, professional_id, service_category_id, title, description, offer_type, service_label, image_urls, price_now, price_before, currency, price_unit, location_label, valid_until, quantity_available, status, created_at")
          .eq("professional_id", pro.id)
          .eq("status", "published")
          .order("created_at", { ascending: false })
          .limit(8),
        copied ? { data: copied.empleos } : supabase
          .from("job_posts")
          .select("id, employer_id, service_category_id, duration_label, experience_level, title, description, responsibilities, requirements, benefits, employment_type, workplace_type, provincia_id, canton_id, location_label, salary_min, salary_max, salary_period, currency, show_salary, openings, application_deadline, status, created_at")
          .eq("employer_id", pro.id)
          .eq("status", "published")
          .order("created_at", { ascending: false })
          .limit(8),
        supabase.auth.getUser(),
      ]);
      const fresh: ProfilePageData = {
        pro,
        offers: ((offersResult.data ?? []) as unknown as ProfessionalOffer[]).filter(
          (offer) => !offer.valid_until || offer.valid_until >= today,
        ),
        jobs: ((jobsResult.data ?? []) as unknown as JobPost[]).filter(
          (job) => !job.application_deadline || job.application_deadline >= today,
        ),
      };
      setDashboardCache(cacheKey, fresh);
      setProfessional(fresh.pro);
      setPublicOffers(fresh.offers);
      setPublicJobs(fresh.jobs);
      const { data: { user } } = authResult;
      setIsAuthenticated(!!user);
      setViewerId(user?.id ?? null);
      if (user?.id !== pro.profileId) {
        trackInteraction({ type: "profile_view", professionalId: pro.id, source: "profile", locale });
      }

      setLoading(false);
    }
    load();
  }, [locale, routeSlug]);


  // Resolve the viewer's role-aware panel route up front (parallel, non-blocking) so the
  // "Profesional no encontrado" screen can offer "Volver a mi panel" even though load()
  // bails early on a missing pro. Reads ONLY the session (no avatar/profiles query).
  useEffect(() => {
    const supabase = createClient();
    supabase.auth
      .getUser()
      .then(({ data: { user } }) => {
        if (!user) { setPanelHref(null); return; }
        const role = (user.user_metadata?.role as string | undefined) ?? "client";
        setPanelHref(role === "professional" ? "/dashboard/profesional" : "/dashboard/profesional?mode=use");
      })
      .catch(() => setPanelHref(null));
  }, []);

  useEffect(() => {
    if (!professional || typeof window === "undefined") return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab !== "resenas") return;

    const scrollToReviews = () => {
      document.getElementById(unaPagina ? "perfil-resenas" : "resenas")?.scrollIntoView({ block: "start" });
    };
    // activeTab already reads ?tab=resenas. A background profile refresh must
    // not reset a section the visitor selected while that request was loading.
    const firstFrame = window.requestAnimationFrame(scrollToReviews);
    const fallback = window.setTimeout(scrollToReviews, 250);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.clearTimeout(fallback);
    };
  }, [professional]);

  // Guardar, con su estado y su aviso de «no te podés guardar a vos mismo».
  // Va ARRIBA de los returns tempranos: un gancho no se puede llamar a veces.
  // Mientras la ficha carga, el profesional todavía no existe y se le pasa un
  // identificador vacío; la hoja del «...» no se abre hasta que hay ficha.
  const guardarPro = useGuardarProfesional({
    pro: (professional
      ? {
          id: professional.id,
          profileId: professional.profileId,
          slug: professional.slug,
          fullName: professional.fullName,
          businessName: professional.businessName,
          avatarUrl: professional.avatarUrl ?? undefined,
          categoryIcon: professional.categoryIcon,
          categoryId: professional.categoryId,
          provinceName: professional.provinceName,
          cantonName: professional.cantonName,
          ratingAvg: professional.ratingAvg,
          reviewCount: professional.reviewCount,
          hourlyRate: professional.hourlyRate,
          isVerified: professional.verificationStatus === "verified",
          videoconsulta: professional.videoconsulta,
          coverage: professional.coverage,
        }
      : { id: "", slug: "", fullName: "" }) as SavedPro,
    isOwn: !!viewerId && viewerId === professional?.profileId,
  });

  if (loading) {
    return <PerfilSkeleton />;
  }

  if (bloqueado && professional) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Navbar />
        <main className="flex-1 bg-white">
          <section className="mx-auto flex min-h-[calc(100dvh-64px)] max-w-3xl flex-col items-center justify-center px-6 py-14 text-center sm:px-8 sm:py-20">
            <BrandIconBadge icon={Ban} size={76} />
            <div className="mt-7 space-y-4">
              <h1 className="text-[28px] font-bold leading-tight text-[#162543] sm:text-3xl">{tBloqueo("pantallaTitulo")}</h1>
              <p className="mx-auto max-w-md text-base leading-7 text-[#6b7280] sm:text-[17px]">{tBloqueo("pantallaTexto")}</p>
            </div>
            <Link href="/profesionales" className="mt-9 inline-flex min-h-12 items-center justify-center rounded-full bg-[#009FD9] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0089bb]">{t("searchProfessionals")}</Link>
          </section>
        </main>
      </div>
    );
  }

  if (loadFailed && !professional) {
    return <LoadFailedScreen />;
  }

  if (proNotFound || !professional) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Navbar />
        <main className="flex-1 bg-white">
          <section className="mx-auto flex min-h-[calc(100dvh-64px)] max-w-3xl flex-col items-center justify-center px-6 py-14 text-center sm:px-8 sm:py-20">
            <BrandIconBadge icon={SearchX} size={76} />
            <div className="mt-7 space-y-4">
              <h1 className="text-[28px] font-bold leading-tight text-[#162543] sm:text-3xl">{t("notFoundTitle")}</h1>
              <p className="mx-auto max-w-md text-base leading-7 text-[#6b7280] sm:text-[17px]">
                {t("notFoundDesc")}
              </p>
            </div>
            {/* A logged-in visitor gets a role-aware "Volver a mi panel" (primary) so they're
                never stranded; "Buscar profesionales" stays as the secondary. A guest sees
                only "Buscar profesionales" (no broken panel link). Stacks full-width ~360px. */}
            <div className="mt-9 flex w-full max-w-sm flex-col items-stretch justify-center gap-3 sm:max-w-none sm:flex-row sm:items-center">
              {panelHref && (
                <Link
                  href={panelHref}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#009FD9] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0089bb] sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" /> {t("backToPanel")}
                </Link>
              )}
              <Link
                href="/profesionales"
                className={
                  panelHref
                    ? "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#e5e7eb] px-6 py-3 text-sm font-semibold text-[#374151] transition-colors hover:border-[#009FD9] hover:text-[#009FD9] sm:w-auto"
                    : "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#009FD9] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0089bb] sm:w-auto"
                }
              >
                {t("searchProfessionals")}
              </Link>
            </div>
          </section>
        </main>
        <LandingFooter />
      </div>
    );
  }

  const expYears = professional.yearsExperience ?? 0;

  // Hide services the pro marked INACTIVE (paused) — clients only see active ones.
  const services = (professional.services ?? []).filter((s) => (s as { active?: boolean }).active !== false);
  const locationText = [professional.cantonName, professional.provinceName].filter(Boolean).join(", ");
  // Fallback location tab/address for the contact-card schedule (when the pro has no named
  // workplaces) — same data the /buscar card passes to ProfessionalSchedule.
  const placeFallback = professional.cantonName || professional.provinceName || "";
  const placeAddress = locationText;

  const hasCasos = !!professional.portfolioUrls && professional.portfolioUrls.length > 0;
  const certificationsList = (professional.certifications ?? []).filter((c) => c?.name?.trim());
  const cvProfile = normalizeCv(professional.cvProfile);
  const hasCerts = certificationsList.length > 0 || hasCv(cvProfile) || !!professional.hasCvFile;
  // A pro viewing their OWN public profile cannot request a service from themselves.
  const isOwn = !!viewerId && viewerId === professional.profileId;

  // ── Directory on, phones (2026-12-09, Yelp pattern). The owner froze this profile as production on 2026-11-26
  // (directoryOn above stays false); these additions are gated on the directory flag (test only) and are phone-first:
  // a cover with the first real work photo, chips, a «Contactar» card with the services and the primary action, the
  // bottom strip only after that card, «Destacados» icons and the review extras. Production renders exactly as before.
  const yelpOn = directorioEncendido && !previewMode;
  const enLocale = locale === "en";
  const fotosDeTrabajo = (professional.portfolioItems?.length ? professional.portfolioItems.flatMap((c) => c.photos?.length ? c.photos : c.url ? [c.url] : []) : professional.portfolioUrls ?? [])
    .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
    // Each photo once, and never the profile photo: it is already the avatar on the cover (owner 2026-12-22).
    .filter((u, i, all) => all.indexOf(u) === i && u !== professional.avatarUrl);
  // THE VARIANT (owner 2026-12-21): any real work photo (cases, portfolio) -> the big cover with the profile photo as the
  // avatar on top; only the profile photo (or none) -> the brand band below. Decided by the photos themselves, not by
  // portfolio_urls alone: cases saved only in portfolio_items also count.
  const portada = yelpOn && fotosDeTrabajo.length > 0 ? fotosDeTrabajo[0]! : null;
  // NO WORK PHOTOS (owner 2026-12-21): a clean band in the brand colour with the profile photo large in the centre,
  // never a stretched picture; the name, rating and meta stay below it on white (AA contrast). Decided from the
  // server data, so the first paint already has it.
  const portadaDeMarca = yelpOn && !portada;
  const serviciosDelPerfil = ((professional.professions?.length ? professional.professions : professional.categoryId ? [professional.categoryId] : []) as string[])
    .filter((id, i, all) => !!id && all.indexOf(id) === i);

  // Compartir abre siempre la misma hoja: el enlace a la vista y WhatsApp,
  // Facebook y correo. Antes en computadora solo copiaba, sin decir a dónde iba.
  // Compartir la ficha: la hoja del sistema en el teléfono, copiar el enlace
  // en la computadora —igual que empleos, promociones y proyectos—. Antes abría
  // una ventana con WhatsApp, Instagram, Facebook y correo.
  function shareProfile() {
    if (!professional) return;
    trackInteraction({ type: "profile_share", professionalId: professional.id, source: "profile", locale });
    const url = enlacePerfil(professional.slug, window.location.origin);
    void compartirEnlace(url, displayName.primaryFull);
  }
  const displayName = getProfessionalDisplayName(professional.fullName, professional.businessName);
  const visitaProfesional = {
    id: professional.slug ?? slug,
    titulo: displayName.primaryMobile,
    subtitulo: professional.cantonName ?? undefined,
    imagen: professional.avatarUrl ?? undefined,
    iniciales: getInitials(displayName.primaryMobile),
    href: `/profesionales/${professional.slug ?? slug}`,
  };
  // Sin pestaña de contacto: WhatsApp y Llamar subieron a la tarjeta de arriba,
  // donde se ven sin tocar nada. Esconder la única acción que convierte detrás
  // de una pestaña era el mismo error que el muro de registro.
  const TABS_CLASICAS: Array<{ id: Tab; label: string }> = [
    { id: "servicios",      label: t("tabs.servicios") },
    // Directory on: the shortcuts follow the page order (work photos before reviews).
    ...(directoryOn && hasCasos ? [{ id: "casos" as Tab, label: t("tabs.casos") }] : []),
    { id: "resenas",        label: t("tabs.resenas") },
    // Directory on (owner 2026-12-10): the same tab name as a business page for the pictures.
    ...(!directoryOn && hasCasos ? [{ id: "casos" as Tab, label: unaPagina ? t("tabPhotos") : t("tabs.casos") }] : []),
    ...(publicOffers.length > 0 ? [{ id: "promociones" as Tab, label: t("tabPromotions") }] : []),
    ...(EMPLEOS_VISIBLE && publicJobs.length > 0 ? [{ id: "empleos" as Tab, label: t("tabJobs") }] : []),
    // La formación vuelve a tener pestaña propia: solo aparece si hay algo que mostrar.
    ...(hasCerts ? [{ id: "certificaciones" as Tab, label: t("tabs.certificaciones") }] : []),
    { id: "sobre",          label: t("tabs.sobre") },
  ];
  // Directory on (owner 2026-12-10): one page like the business pages — every section one under the other, in this
  // order, and a sticky bar (SpyTabs) that follows the scroll. The order is the DOM order of the sections below.
  // Información first, like the business pages (owner 2026-12-10).
  const ORDEN_PAGINA: Tab[] = ["sobre", "servicios", "promociones", "empleos", "casos", "certificaciones", "resenas"];
  const TABS = unaPagina ? ORDEN_PAGINA.map((id) => TABS_CLASICAS.find((x) => x.id === id)).filter((x): x is { id: Tab; label: string } => !!x) : TABS_CLASICAS;

  // Precio, horarios, contacto y redes. En el teléfono es la pestaña
  // "Disponibilidad"; en computadora es la columna fija de la derecha, como
  // en Upwork o Thumbtack: así deja de ser un contenedor enorme con cuatro
  // líneas adentro y lo que hace contratar queda siempre a la vista.
  // Las redes del profesional: solo iconos, en la tarjeta de identidad. Con
  // rótulo y al final del bloque de contacto no se veían sin desplazar, y
  // puestas como botones grandes competían con «Enviar mensaje» y «Llamar».
  const redesDelProfesional = (() => {
    const sl = professional.socialLinks;
    return [
      { k: "website", href: buildWebsiteUrl(sl?.website), Icon: Globe },
      { k: "instagram", href: buildSocialUrl("instagram", sl?.instagram), Icon: InstagramIcon },
      { k: "facebook", href: buildSocialUrl("facebook", sl?.facebook), Icon: FacebookIcon },
      { k: "tiktok", href: buildSocialUrl("tiktok", sl?.tiktok), Icon: TikTokIcon },
      { k: "linkedin", href: buildSocialUrl("linkedin", sl?.linkedin), Icon: LinkedInIcon },
    ].filter((x) => x.href);
  })();

  // Las acciones de la ficha, en UN SOLO SITIO: las usa el «···» de la barra
  // del teléfono y el «···» de computadora. Antes en computadora iban sueltas
  // —«Guardar» y «Copiar enlace» escritas en la esquina—, así que la misma
  // ficha ofrecía sus acciones de dos formas según la pantalla, y ninguna otra
  // sección lo hace: en Empleos, Promociones y Proyectos siempre es el «···».
  const opcionesDeLaFicha = [
          // En la ficha propia no se ofrece guardar, igual que en la ficha
          // propia de un empleo, una promoción o un proyecto. Antes salía y,
          // al tocarlo, no pasaba nada: el aviso que lo explica solo lo dibuja
          // el botón de computadora, no este menú.
          ...(isOwn ? [] : [{
            id: "guardar",
            icono: <Bookmark className={`h-4 w-4 ${guardarPro.guardado ? "fill-current text-[#0089bb]" : ""}`} />,
            texto: guardarPro.etiqueta,
            onSelect: () => void guardarPro.alternar(),
          }]),
          // Las dos caras pintadas y el CSS elige, como en `CaraCompartir`:
          // Chrome en macOS trae `navigator.share` y el menú decía «Compartir».
          {
            id: "compartir",
            icono: <CaraCompartir dedo={<Share2 className="h-4 w-4" />} raton={<Link2 className="h-4 w-4" />} />,
            texto: <CaraCompartir dedo={tMenu("share")} raton={tMenu("copyLink")} />,
            etiqueta: tMenu("share"),
            onSelect: shareProfile,
          },
          ...(isOwn ? [] : [{ id: "reportar", icono: <Flag className="h-4 w-4" />, texto: tMenu("report"), peligro: true, onSelect: () => { setMotivoReporte(undefined); setReportOpen(true); } }]),
          ...(isOwn ? [] : [{ id: "bloquear", icono: <Ban className="h-4 w-4" />, texto: tMenu("block"), peligro: true, onSelect: () => setBloqueando(true) }]),
  ];

  // The contact rows (phone, WhatsApp, website, networks) of «Información» (phones and tablets; computers have them in
  // the second side card, owner 2026-12-14).
  // WhatsApp written out like the phone (owner 2026-12-14), with the phone's gating: the number only when it is public
  // (telefono); otherwise just «WhatsApp». No valid number, no row.
  const waDigitosTelefono = (professional.whatsapp ?? "").replace(/\D/g, "").replace(/^506(?=\d{8}$)/, "");
  const waTextoTelefono = /^\d{8}$/.test(waDigitosTelefono) ? `+506 ${waDigitosTelefono.slice(0, 4)} ${waDigitosTelefono.slice(4)}` : null;
  const filasDeContacto = () => (
    <ContactRows lead={<>
              {telefono ? <li data-profile-contact-call><a href={`tel:+506${telefono}`} className={INFO_ROW} onClick={() => trackInteraction({ type: "phone_click", professionalId: professional.id, source: "profile", locale })}>
                <InfoRowBody icon={<Phone />} label={enLocale ? "Phone" : "Teléfono"} value={`+506 ${telefono.slice(0, 4)} ${telefono.slice(4)}`} link />
              </a></li> : puedeLlamar && <li data-profile-contact-call><ContactButton method="phone" professionalId={professional.id} professionalName={displayName.primaryMobile} categoryId={professional.categoryId ?? null} source="profile" isOwn={isOwn} label={enLocale ? "Call" : "Llamar"} className={FILA_DE_CONTACTO} /></li>}
              {waTextoTelefono && <li data-profile-contact-whatsapp><DirectChatLauncher professionalId={professional.id} professionalName={displayName.primaryMobile} categoryId={professional.categoryId ?? null} analyticsSource="profile" isOwn={isOwn} className={FILA_DE_CONTACTO}
                rowContent={<InfoRowBody icon={<WhatsAppLogo className="h-5 w-5" />} label="WhatsApp" value={telefono ? waTextoTelefono : undefined} />} /></li>}
            </>} rows={redesDelProfesional.map(({ k, href, Icon }) => ({
              key: k,
              label: k === "website" ? (enLocale ? "Website" : "Sitio web") : ({ instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", linkedin: "LinkedIn" } as Record<string, string>)[k] ?? k,
              href: href as string,
              value: shortUrl(href as string),
              icon: <Icon />,
              attrs: { "data-pro-chip": k },
              onClick: () => trackInteraction({ type: "external_link_click", professionalId: professional.id, source: "profile_social", locale, metadata: { channel: k } }),
            }))} />
  );

  const bloqueContacto = (conAncla: boolean) => (
    // Precio y zona son UN bloque («cuánto y dónde»): con 16 px entre los dos,
    // y la línea alta del precio, se leían como dos secciones sueltas.
    <div {...(conAncla ? { id: "perfil-contacto" } : {})} className="mx-auto flex w-full max-w-md flex-col gap-1.5 lg:max-w-none">
      <div>
        {(() => {
          const label = primaryPricingLabel(professional.pricing, professional.hourlyRate, locale);
          const { amount, unit, taxSuffix } = splitPricingLabel(label);
          return (
            <p className="leading-tight">
              <span className="text-xl font-bold text-[#009FD9]">{amount}</span>
              {unit && <span className="text-sm font-semibold text-[#52627a]"> {unit}</span>}
              {taxSuffix && <span className="text-[11px] font-semibold tracking-wide text-[#68778d]"> · {taxSuffix}</span>}
            </p>
          );
        })()}
      </div>
      {/* Horario de atención (630): «Atiende ahora · cierra a las 17:00», like the open status of places. */}
      {horario && <ProfileWorkHours hours={horario.hours} renderedAt={horario.renderedAt} />}
      <ProfessionalSchedule
        stacked
        pinBar={conAncla}
        professional={professional}
        activeCategory={activeCategory}
        categoryName={catLabel(professional.categoryId)}
        isOwn={isOwn}
        placeFallback={placeFallback}
        placeAddress={placeAddress}
        businessName={professional.businessName ?? ""}
        // «+N zonas» abre Información, que es donde vive la lista completa con
        // sus direcciones. Antes la ficha la tenía dos veces.
        // Las redes van después de esta tarjeta: si no hay, la raya que cierra
        // la ubicación no separa nada y queda suelta contra el borde.
        hayContenidoDespues={redesDelProfesional.length > 0}
        onResenar={() => {
          setActiveTab("resenas");
          if (!unaPagina) requestAnimationFrame(() => document.getElementById("resenas")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        }}
        onVerZonas={() => {
          setActiveTab("sobre");
          if (!unaPagina) requestAnimationFrame(() => document.getElementById("resenas")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        }}
      />
      {/* Las redes van DESPUÉS de los botones de contacto: son para creerle al
          profesional, no para contactarlo, así que no compiten con «Enviar
          mensaje» ni con «Llamar». Solo iconos, centrados. */}
      {(redesDelProfesional.length > 0 || professional.workplaces?.length) ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {redesDelProfesional.map(({ k, href, Icon }) => (
            <a
              key={k}
              data-pro-social-icon={k}
              href={href as string}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={k === "website" ? t("linksWebsite") : k}
              title={k === "website" ? t("linksWebsite") : k}
              onClick={() => trackInteraction({
                type: "external_link_click",
                professionalId: professional.id,
                source: "profile_social",
                locale,
                metadata: { channel: k },
              })}
              className={cn("grid h-9 w-9 place-items-center rounded-full border border-[#e5e7eb] text-[#52627a] transition-colors hover:border-[#009FD9] hover:text-[#009FD9]", yelpOn && "max-lg:hidden")}
            >
              <Icon className="h-4 w-4" />
            </a>
          ))}
          {yelpOn ? <WorkplaceDirectionsButton places={professional.workplaces} english={locale === "en"}/> : <WorkplaceDirections places={professional.workplaces} english={locale === "en"}/>}
        </div>
      ) : null}
    </div>
  );

  // REPORTAR VIVE EN EL «···», Y EN UN SOLO SITIO.
  // Estuvo pegado a WhatsApp y Llamar —donde parecía una tercera forma de
  // contactar—, y de ahí se mudó al pie de «Información». Cuando la ficha ganó
  // su «···» con guardar, compartir y reportar, quedaron los dos: la misma
  // acción dos veces en la misma pantalla, y la de abajo escondida al final de
  // una pestaña que casi nadie abre. Se queda la del menú, que es donde está en
  // las fichas de empleo, promoción y proyecto.

  // ── Phone layout shared with the business pages (profile-page/profile-layout.tsx, owner 2026-12-10) ──
  const lineaDeOficios = (() => {
    const oficios = serviciosDelPerfil.map((id) => catLabel(id)).filter(Boolean);
    return oficios.length > 2 ? `${oficios[0]} ${enLocale ? `and ${oficios.length - 1} more services` : `y ${oficios.length - 1} servicios más`}` : oficios.join(", ");
  })();
  // The place that was searched (as production does): who covers the whole country reads «Alajuela» to someone who
  // searched Alajuela (owner 2026-12-10).
  const zonaBuscada = (() => {
    const from = searchParams.get("from");
    if (!from) return null;
    try {
      const q = new URL(from, "https://contratacr.com").searchParams;
      const provincia = getProvinceBySlugOrId(q.get("provincia") ?? "");
      const canton = getCantonById(q.get("canton") ?? "");
      return canton && provincia ? `${canton.name}, ${provincia.name}` : provincia?.name ?? null;
    } catch {
      return null;
    }
  })();
  const zonaDeCabecera = zonaBuscada || professional.cantonName || professional.provinceName || (professional.coverage?.country ? (enLocale ? "All Costa Rica" : "Todo Costa Rica") : "");
  // Never an action the contact strip already has (owner 2026-12-09, «no repetir»): Llamar, WhatsApp and «Solicitar
  // cotización» live there (professional-schedule.tsx). Guardar and Compartir live only in the «…» (owner 2026-12-10).
  const accionesRapidas = yelpOn ? (
    <ProfileQuickActions className="mt-4 sm:col-span-3">
      <WorkplaceQuickDirections places={professional.workplaces} english={enLocale} className={QUICK_ACTION} listHref="#perfil-ubicacion" />
    </ProfileQuickActions>
  ) : null;

  // Services that take requests (same rule as ProfessionalSchedule): the radio list of the side card on computers.
  const serviciosDeLaTarjeta = (professional.professions?.length ? professional.professions : professional.categoryId ? [professional.categoryId] : [])
    .filter((id, i, all): id is string => !!id && all.findIndex((other) => !!other && canonicalServiceId(other) === canonicalServiceId(id)) === i && acceptsRequests(id))
    .map((id) => ({ id, label: catLabel(id) || id }));
  const puedeLlamar = professional.hasCallPhone ?? (!!professional.allowPhoneCall && !!(professional.callPhone || professional.whatsapp));
  const tieneWhatsapp = (professional.whatsapp ?? "").replace(/\D/g, "").length > 0;
  /** A contact button drawn as a row of the list. */
  const FILA_DE_CONTACTO = cn(INFO_ROW, "!h-auto !min-h-14 !justify-start !gap-3.5 !rounded-none !border-0 !bg-transparent !px-0 !text-[15px] !font-semibold !text-[#162543] !shadow-none [&>svg]:!box-border [&>svg]:!h-10 [&>svg]:!w-10 [&>svg]:!rounded-full [&>svg]:!bg-[#dbf0fa] [&>svg]:!p-2.5 [&>svg]:!text-[#162543]");

  // «Información», phones and the one-page profile: description and facts → Ubicación → Horario → Contacto.
  const informacionUnaPagina = () => {
    const ids = professional.professions?.length ? professional.professions : professional.categoryId ? [professional.categoryId] : [];
    const video = !!professional.videoconsulta && anyVideoConsultCategory(ids);
    const locales = publicWorkplaces(professional.workplaces);
    const dondeAtiende = serviceModalities({
      workplaces: professional.workplaces as CoverageArea[] | undefined,
      fallbackLocation: locationText,
      video,
      videoCountry: !!professional.coverage?.country,
      english: enLocale,
    });
    // On phones the fixed places live in «Ubicación» (with the map apps) and the video call is its own fact, so
    // «Dónde atiende» keeps only the home-visit zones there; computers show it whole, as before.
    const conZonas = ((professional.workplaces as CoverageArea[] | undefined) ?? []).some(coversArea) || (!professional.workplaces?.length && !!locationText);
    const hechos: Array<{ key: string; icon: ReactNode; label: string; value: ReactNode; className?: string }> = [];
    if (dondeAtiende) hechos.push({
      key: "service-location", icon: <MapPin />, label: t("whereServes"), value: dondeAtiende,
      className: cn("max-lg:[&_[data-service-modality=video]]:hidden", locales.length > 0 && "max-lg:[&_[data-service-modality=local]]:hidden", !conZonas && (locales.length > 0 || video) && "max-lg:hidden"),
    });
    // «Videoconsulta» is a fact here, no longer a line under a price in the header.
    if (video || professional.videoconsulta || professional.coverage?.country) hechos.push({ key: "video", icon: <Video />, label: enLocale ? "Video consultation" : "Videoconsulta", value: enLocale ? "Available" : "Disponible" });
    if (expYears > 0) hechos.push({ key: "exp", icon: <Briefcase />, label: enLocale ? "Experience" : "Experiencia", value: t("experienceYears", { years: expYears }) });
    if (professional.languages?.length) hechos.push({ key: "lang", icon: <Languages />, label: t("languages"), value: professional.languages.map((l) => languageLabel(l, locale)).join(" · ") });
    if (professional.insuranceNetworks?.length) hechos.push({ key: "ins", icon: <Shield />, label: t("insurers"), value: professional.insuranceNetworks.map((id) => insurerLabel(id)).join(" · ") });
    return (
      <div className={PROFILE_BLOCKS}>
        <section data-profile-about className={professional.bio || hechos.length > 0 ? undefined : "hidden"}>
          <h2 className={PROFILE_H2}>{t("tabs.sobre")}</h2>
          {professional.bio && <p className={cn(PROFILE_TEXT, "mt-4")}>{readableText(professional.bio)}</p>}
          {hechos.length > 0 && (
            <ul className={cn(INFO_LIST, "mt-3")}>
              {hechos.map((h) => <li key={h.key} data-profile-fact={h.key} className={cn(INFO_ROW, h.className)}><InfoRowBody icon={h.icon} label={h.label} value={h.value} /></li>)}
            </ul>
          )}
        </section>
        {locales.length > 0 && (
          <section id="perfil-ubicacion" className="scroll-mt-32" data-profile-location>
            <h2 className={PROFILE_H2}>{enLocale ? "Location" : "Ubicación"}</h2>
            <ul className="mt-4 flex flex-col gap-5 lg:max-w-xl">
              {locales.map((w) => (
                <li key={`${w.lat},${w.lng}`} className="space-y-3">
                  <p className="text-[15px] font-semibold leading-snug text-[#162543] [overflow-wrap:anywhere]">{w.name || sinCodigoDeMapa(w.address) || locationText}{w.name && sinCodigoDeMapa(w.address) && w.address !== w.name && <span className="block text-[14px] font-normal text-[#526277]">{sinCodigoDeMapa(w.address)}</span>}</p>
                  <MapAppButtons google={directionsUrl(w)!} waze={wazeUrl(w)!} en={enLocale} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {/* Computers show the same blocks as the phone (owner 2026-12-11); the side card keeps only the actions. */}
        {horario && (
          <section id="perfil-horario" className="scroll-mt-32 lg:[&_dl]:max-w-2xl">
            <h2 className={cn(PROFILE_H2, "mb-4")}>{enLocale ? "Opening hours" : "Horario"}</h2>
            <ProfileHoursBlock hours={horario.hours} renderedAt={horario.renderedAt} />
          </section>
        )}
        {/* Like Yelp (owner 2026-12-10): the phone number and WhatsApp first, then web and networks. */}
        {(redesDelProfesional.length > 0 || telefono || puedeLlamar || tieneWhatsapp) && (
          <section id="perfil-contacto-redes" className={cn("scroll-mt-32 lg:[&>ul]:max-w-3xl", yelpOn && "lg:hidden")} data-profile-contact>
            <h2 className={cn(PROFILE_H2, "mb-2")}>{enLocale ? "Contact" : "Contacto"}</h2>
            {filasDeContacto()}
          </section>
        )}
      </div>
    );
  };

  // «disponibilidad» ya no es una pestaña: si llega por un enlace viejo, se cae
  // en la primera que sí existe.
  const primeraPestana = TABS[0]?.id ?? "sobre";
  const tabEfectiva: Tab = activeTab === "disponibilidad" ? primeraPestana : activeTab;
  // Derivado durante el render (no en un efecto): así la pestaña nueva ya está
  // montada en el mismo cuadro en que se elige, sin un cuadro vacío.
  if (!pestanasVisitadas.has(tabEfectiva)) setPestanasVisitadas((previas) => new Set(previas).add(tabEfectiva));
  // Directory on (owner 2026-11-26): one page, every section shown; the tab row becomes shortcuts that scroll to each.
  const montada = (id: string) => unaPagina ? TABS.some((x) => x.id === id) : id === tabEfectiva || pestanasVisitadas.has(id);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* The «← Volver a resultados» bar is painted from the first frame (owner 2026-12-10: another header flashed first). */}
      <Navbar {...(directorioEncendido && !previewMode ? { seccionInicial: { title: enLocale ? "Back to results" : "Volver a resultados", menu: true, centrado: true } } : {})} />

      {/* El respiro final es solo eso: el alto de la barra de abajo ya lo
          descuenta el propio main (`position: fixed; bottom: barra`), y
          reservarlo otra vez dejaba 91 px de scroll contra el vacío. */}
      <main className="flex-1 pb-8 pt-4 lg:pt-8 [.ccr-native-app_&]:!pt-0 [.ccr-native-app_&]:!pb-6">
        <div className="mx-auto max-w-7xl px-4 pt-0 sm:px-6 lg:px-8 [.ccr-native-app_&]:pt-4">

          {/* Preview mode → a clear way back to the panel. Otherwise, back to search. */}
          {!previewMode && <RecordRecentVisit surface="profesionales" visita={visitaProfesional} />}
          {previewMode ? (
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-lg:pt-4">
              {/* Phones (owner 2026-11-27): «← Vista previa» in the bar, back to the panel; the button only from lg. */}
              <SectionHeaderTitle title={t("previewHeader")} fallbackHref="/dashboard/profesional" tambienEnLaWeb />
              <p className="text-sm text-[#6b7280] font-medium">{t("previewNote")}</p>
              <Link href="/dashboard/profesional" data-preview-back-to-panel className="max-lg:!hidden inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#009FD9] hover:bg-[#0089bb] text-white text-sm font-semibold px-4 py-2 transition-colors shrink-0">
                <ArrowLeft className="h-4 w-4" /> {t("backToPanel")}
              </Link>
            </div>
          ) : (
            <div className={cn(
              "-mx-4 mb-6 flex items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white px-4 py-2.5 sm:-mx-6 sm:px-6",
              // EN COMPUTADORA NO SE DIBUJA. La flecha del navegador ya está a
              // la izquierda de la dirección y hace exactamente eso; una segunda
              // dentro de la página duplica el camino. En el teléfono se queda,
              // que ahí no hay otra. (Prueba: sin-volver-en-computadora.spec.ts)
              "lg:hidden",
              // La barra superior toma el título y el «volver» SOLO en el teléfono
              // (ahí es donde dibuja «← Título»). En computadora la barra no lo
              // dibuja, así que ocultar el de la página dejaba la ficha sin ningún
              // «Volver a resultados»: se pintaba en el servidor y desaparecía al
              // montar, que era el parpadeo, y encima se perdía el enlace.
              navbarOwnsHeader && "max-lg:hidden",
            )}>
              <Link
                href={profileReturnHref}
                // Handled here (not by the app-wide «volver» click guard): back by the history whenever an in-app
                // screen is behind, the address only for a profile opened directly (see onBack above).
                data-volver-directo=""
                onClick={(e) => {
                  // Cover the destination while the origin route is resolving;
                  // returning to the assistant must not expose the old panel.
                  if (assistantReturn) window.dispatchEvent(new Event("contratacr:open-ai"));
                  if (hayPantallaAnterior()) { e.preventDefault(); volverHastaSalir(); }
                }}
                ref={(node) => { volverRef.current = node ? () => node.click() : null; }}
                className="inline-flex min-h-10 min-w-0 items-center gap-1.5 text-sm font-semibold text-[#374151] transition-colors hover:text-[#009FD9] lg:rounded-lg lg:px-2 lg:font-extrabold lg:text-[#162543] lg:hover:bg-[#eaf6fc]"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="break-words">{rotuloDeRegreso}</span>
              </Link>

            </div>
          )}

          {/* No unverified-identity notice in the client preview: the ABSENCE of the
              "Verificado" badge already communicates the unverified state. (The invite to
              verify lives in the pro's own panel.) */}

          {/* Directorio encendido, teléfono (2026-12-09): portada con la primera foto real de sus trabajos. */}
          {portada && (
            <>
              <CoverHero
                en={enLocale}
                src={r2Large(portada, 1280)}
                alt={displayName.primaryMobile}
                name={displayName.primaryFull}
                badge={professional.verificationStatus === "verified" ? <VerificationInfo soloToque /> : null}
                meta={[lineaDeOficios, zonaDeCabecera].filter(Boolean).join(" · ")}
                photos={fotosDeTrabajo.map((u) => r2Large(u, 1280))}
                rating={professional.reviewCount > 0 ? { average: professional.ratingAvg, label: t("reviewCountLabel", { count: professional.reviewCount }) } : null}
                avatar={<CoverAvatar src={professional.avatarUrl ? r2Thumb(professional.avatarUrl, 200) : null} initials={getInitials(displayName.primaryMobile)} className="h-[68px] w-[68px]" />}
              />
              {/* Computers (owner 2026-12-11): the same cover, wide, above both columns. */}
              <DesktopCover
                en={enLocale}
                src={r2Large(portada, 1600)}
                alt={displayName.primaryMobile}
                name={displayName.primaryFull}
                badge={professional.verificationStatus === "verified" ? <VerificationInfo soloToque /> : null}
                meta={[lineaDeOficios, zonaDeCabecera].filter(Boolean).join(" · ")}
                photos={fotosDeTrabajo.map((u) => r2Large(u, 1600))}
                rating={professional.reviewCount > 0 ? { average: professional.ratingAvg, label: t("reviewCountLabel", { count: professional.reviewCount }) } : null}
                avatar={<CoverAvatar src={professional.avatarUrl ? r2Thumb(professional.avatarUrl, 240) : null} initials={getInitials(displayName.primaryMobile)} className="h-[88px] w-[88px]" />}
              />
            </>
          )}
          {portadaDeMarca && (
            <div data-profile-brand-cover className="relative -mx-4 -mt-4 mb-3 grid h-[216px] place-items-center bg-[#009FD9] sm:-mx-6 lg:mx-0 lg:mt-0 lg:mb-6 lg:h-[260px] lg:rounded-2xl">
              <ImagePreviewDialog
                src={professional.avatarUrl}
                alt={professional.fullName}
                openLabel={t("openProfilePhoto")}
                closeLabel={t("close")}
              >
                <span data-profile-brand-avatar className="relative grid h-[136px] w-[136px] shrink-0 place-items-center overflow-hidden rounded-full bg-white shadow-lg ring-4 ring-white lg:h-[168px] lg:w-[168px]">
                  {professional.avatarUrl ? (
                    <FotoDeAvatar
                      src={r2Thumb(professional.avatarUrl, 480)}
                      alt={displayName.primaryMobile}
                      priority
                      iniciales={<span aria-hidden className="text-[40px] font-extrabold text-[#009FD9]">{getInitials(displayName.primaryMobile)}</span>}
                    />
                  ) : (
                    <span aria-hidden className="text-[40px] font-extrabold text-[#009FD9]">{getInitials(displayName.primaryMobile)}</span>
                  )}
                </span>
              </ImagePreviewDialog>
            </div>
          )}
          {/* Sin items-start: la columna derecha tiene que estirarse a lo alto de la
              fila para que su tarjeta pueda quedarse pegada al bajar. */}
          <div className="flex flex-col gap-6 lg:flex-row">

            {/* ── COLUMNA IZQUIERDA: identidad y secciones ── */}
            <div className="order-1 flex-1 min-w-0">
            {/* ── CABECERA ── En computadora: foto | nombre, oficio y cifras | acciones.
                Todo lo del centro arranca en la misma línea (antes las cifras
                colgaban debajo de la foto y el borde izquierdo quedaba en zigzag)
                y las dos acciones comparten renglón arriba a la derecha, del
                ancho de su texto. En el teléfono sigue centrado como estaba. */}
            {/* Directorio encendido (rediseño 26-nov-2026): portada, foto que la monta, cifras en píldoras y el
                contacto del teléfono en un panel suave. Con el directorio apagado sigue la tarjeta de siempre. */}
            {directoryOn ? (
              <ProfileHero
                en={locale === "en"}
                avatarUrl={professional.avatarUrl}
                initials={getInitials(displayName.primaryMobile)}
                altName={displayName.primaryMobile}
                name={<ProfileIdentityName testId="professional-profile-name" name={displayName.primaryFull}
                  badge={professional.verificationStatus === "verified" ? <VerificationInfo /> : null} />}
                subtitle={(() => {
                  // Owner 2026-11-26: with many services or zones the line says how many instead of growing.
                  const todos = ((professional.professions?.length ? professional.professions : [professional.categoryId]) as (string | null | undefined)[])
                    .map((id) => catLabel(id)).filter(Boolean) as string[];
                  const en = locale === "en";
                  const oficios = todos.length > 2
                    ? `${todos[0]} ${en ? `and ${todos.length - 1} more services` : `y ${todos.length - 1} servicios más`}`
                    : todos.join(", ");
                  const zonas = Array.isArray(professional.workplaces) ? professional.workplaces.length : 0;
                  const lugar = zonas > 1 ? (en ? `${zonas} service areas` : `${zonas} zonas de servicio`) : locationText;
                  return [oficios, lugar].filter(Boolean).join(" · ") || null;
                })()}
                facts={(() => {
                  // Featured review (Thumbtack, owner 2026-11-26): the latest one with text, quoted, opens Reseñas.
                  const destacada = professional.reviews?.find((x) => x.comment?.trim());
                  if (!destacada) return null;
                  return (
                    <button type="button" onClick={() => setActiveTab("resenas")} data-profile-featured-review
                      className="block w-full rounded-2xl bg-[#f5f8fb] px-4 py-3 text-left">
                      <span className="flex items-center gap-1 text-[13px] text-[#ff9b32]" aria-hidden>{"★".repeat(Math.round(destacada.rating))}</span>
                      <span className="mt-1 text-[14px] leading-snug text-[#334155]">{`"${destacada.comment.trim()}"`}</span>
                      <span className="mt-1 block text-[12.5px] font-semibold text-[#68778d]">{destacada.clientName}</span>
                    </button>
                  );
                })()}
                stats={(professional.reviewCount > 0 || expYears > 0) ? (
                  <p className="flex flex-wrap items-center gap-x-1.5 text-[13.5px] text-[#526277]">
                    {professional.reviewCount > 0 && (
                      <button type="button" onClick={() => setActiveTab("resenas")} className="inline-flex items-center gap-1">
                        <Star className="h-4 w-4 fill-[#ff9b32] text-[#ff9b32]" aria-hidden />
                        <span className="font-bold text-[#162543]">{professional.ratingAvg.toFixed(1)}</span>
                        <span>({professional.reviewCount})</span>
                      </button>
                    )}
                    {professional.reviewCount > 0 && expYears > 0 && <span aria-hidden>·</span>}
                    {expYears > 0 && <span>{t("experienceYears", { years: expYears })}</span>}
                  </p>
                ) : null}
                menu={<MenuFicha opciones={opcionesDeLaFicha} />}
                contact={bloqueContacto(true)}
              />
            ) : (
            <div data-profile-header className={cn("relative mb-6 rounded-2xl border border-[#e5e7eb] bg-white px-4 pb-4 pt-3.5 shadow-sm sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start sm:gap-x-5 sm:p-6 sm:pt-6", unaPagina && cn(PROFILE_HEADER_FLAT, profileHeaderSpacing(!!portada), portada && "lg:!mb-2 lg:!block", portadaDeMarca && "sm:!gap-x-0"))}>
                {/* En el teléfono: foto a la izquierda, y a su lado el nombre y
                    las cifras. Centrado ocupaba tres renglones para decir lo
                    mismo y empujaba los botones de contacto fuera de la
                    pantalla. En computadora sigue siendo la rejilla de
                    foto | nombre y cifras | acciones. */}
                <div className="flex min-w-0 flex-col items-start gap-2 text-left min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-3 sm:contents sm:gap-0">
                  <ImagePreviewDialog
                    src={professional.avatarUrl}
                    alt={professional.fullName}
                    openLabel={t("openProfilePhoto")}
                    closeLabel={t("close")}
                    className={cn("sm:col-start-1 sm:row-start-1 sm:row-span-2 sm:self-center lg:row-span-1", (portada || portadaDeMarca) && "!hidden")}
                  >
                    {/* LA FOTO LA PINTA EL SERVIDOR, Y LAS INICIALES SON LAS DEL
                        NOMBRE QUE SE LEE ARRIBA.
                        Con el avatar de Radix, la etiqueta <img> no existe hasta
                        que el NAVEGADOR carga la imagen: medido, el HTML del
                        servidor no traía la foto. Así que en cada recarga se
                        veían primero las iniciales y después la foto, siempre.
                        Y encima eran las del nombre personal —«MH» de Mateo
                        Herrera— mientras el título decía «Redes Bahía», que es
                        lo que Isaac reportó como «iniciales que no tienen nada
                        que ver». Una <img> normal viaja en el HTML y las
                        iniciales quedan DETRÁS: se ven solo si no hay foto. */}
                    <span data-profile-identity-avatar className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#EBF5FB] ${profileIdentityAvatarClass}`}>
                      {/* Las iniciales SOLO si no hay foto: detrás de un logo con
                          fondo transparente se veían por debajo del dibujo. */}
                      {!professional.avatarUrl && (
                        <span aria-hidden className="text-xl font-bold text-[#009FD9] sm:text-2xl">{getInitials(displayName.primaryMobile)}</span>
                      )}
                      {professional.avatarUrl && (
                        <FotoDeAvatar
                          src={r2Thumb(professional.avatarUrl, 320)}
                          alt={displayName.primaryMobile}
                          priority
                          iniciales={<span aria-hidden className="text-xl font-bold text-[#009FD9] sm:text-2xl">{getInitials(displayName.primaryMobile)}</span>}
                        />
                      )}
                    </span>
                  </ImagePreviewDialog>
                  <div className="w-full min-w-0 sm:col-start-2 sm:row-start-1 sm:w-auto lg:col-end-4 lg:self-center">
                    {/* En computadora el «···» va en el MISMO renglón del nombre
                        (a la altura del nombre y el sello), al final de la fila. */}
                    <div className="min-w-0 lg:flex lg:items-center lg:justify-between lg:gap-4">
                      <div data-verification-owner className={cn("min-w-0", portada && CARD_HIDDEN_WITH_COVER)}>
                        <ProfileIdentityName testId="professional-profile-name" name={displayName.primaryFull} className={yelpOn ? PROFILE_NAME_PHONE : ""}
                          badge={professional.verificationStatus === "verified" ? <VerificationInfo /> : null} />
                      </div>
                      <MenuFicha className={cn("hidden shrink-0 lg:block", portada && "lg:!hidden")} opciones={opcionesDeLaFicha} />
                    </div>
                    {/* Phones, directory on (owner 2026-12-10): the same lines as a business header — rating, trade · zone, open
                        status. With a cover the name and rating are on the photo. */}
                    {yelpOn && (!portada || professional.reviewCount === 0) && (
                      <ProfileRatingLine className={cn(portada && CARD_HIDDEN_WITH_COVER)} data-pro-rating-line={professional.reviewCount}>
                        {professional.reviewCount > 0 ? (
                          <button type="button" onClick={() => setActiveTab("resenas")} aria-label={`${professional.ratingAvg.toFixed(1)} · ${t("reviewCountLabel", { count: professional.reviewCount })}`} className="relative inline-flex min-h-0 min-w-0 items-center gap-1.5 after:absolute after:-inset-2 after:content-['']">
                            <ProfileRatingValue average={professional.ratingAvg.toFixed(1)} label={t("reviewCountLabel", { count: professional.reviewCount })} />
                          </button>
                        ) : <span>{enLocale ? "No reviews yet" : "Sin reseñas todavía"}</span>}
                      </ProfileRatingLine>
                    )}
                    {yelpOn && <ProfileMetaLine className={cn(portada && CARD_HIDDEN_WITH_COVER)} data-pro-trade-line items={[lineaDeOficios, zonaDeCabecera]} />}
                    {yelpOn && horario && <ProfileHeaderStatus hours={horario.hours} renderedAt={horario.renderedAt} href="#perfil-horario" />}
                    {/* La ubicación NO va aquí: las zonas de trabajo están en la
                        tarjeta de contacto, completas, y el cantón del perfil
                        repetía una de ellas a medias. */}
                  {/* Prueba social en una línea. Los casos de éxito NO van aquí:
                      tienen su propia pestaña y repetir la cifra gastaba un
                      renglón sin decir nada nuevo. */}
                  {/* Una línea, con las dos cifras juntas: a 40 px en computadora
                      se leían como dos datos sueltos. El ícono de cada una ya
                      marca dónde empieza la siguiente. */}
                  {(professional.reviewCount > 0 || expYears > 0) && (
                    <div className={cn("mt-1.5 flex flex-nowrap items-center gap-x-3 overflow-hidden text-[12.5px] text-[#68778d] sm:mt-3 sm:gap-x-5 sm:text-[13px]", portada && CARD_HIDDEN_WITH_COVER, yelpOn && "hidden")}>
                      {/* SIEMPRE una sola línea, en español e inglés: con «años
                          de experiencia» completo no cabía al lado de las
                          reseñas y se partía en dos renglones. */}
                      {professional.reviewCount > 0 && (
                        // Con etiqueta queda fuera de la regla de 44 px de alto
                        // mínimo de la app: estiraba el bloque del nombre y ya
                        // no quedaba centrado con la foto.
                        <button type="button" onClick={() => setActiveTab("resenas")} aria-label={`${professional.ratingAvg.toFixed(1)} · ${t("reviewCountLabel", { count: professional.reviewCount })}`} className="relative inline-flex min-w-0 items-center gap-1.5 after:absolute after:-inset-2 after:content-['']">
                          <Star className="h-3.5 w-3.5 shrink-0 fill-[#ff9b32] text-[#ff9b32]" />
                          <span className="text-[14px] font-bold text-[#162543] sm:text-[15px]">{professional.ratingAvg.toFixed(1)}</span>
                          <span className="whitespace-nowrap">{t("reviewCountLabel", { count: professional.reviewCount })}</span>
                        </button>
                      )}
                      {expYears > 0 && (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#009FD9]" />
                          <span className="text-[14px] font-bold text-[#162543] sm:text-[15px]">{expYears}</span>
                          <span className="whitespace-nowrap">{t("statYears")}</span>
                        </span>
                      )}
                    </div>
                  )}
                  </div>

                  </div>
                {/* En el teléfono, guardar y compartir viven en el «...» de la
                    barra de arriba, igual que en Empleos, Promociones y
                    Proyectos: son acciones sobre la ficha, no formas de
                    contactar, y dentro de la tarjeta le quitaban sitio a lo que
                    sí contacta. En computadora no hay barra de ficha, así que
                    siguen discretas arriba a la derecha. */}
                {/* En el teléfono, contactar vive AQUÍ: arriba, a la vista, sin
                    pestaña de por medio. En computadora sigue siendo la columna
                    de la derecha, que ya está siempre visible. */}
                {yelpOn ? (
                  <>
                    {accionesRapidas}
                    {/* Only the fixed contact strip: no price block, no location line, no chip row in the header
                        (owner 2026-12-10); prices are in Servicios and the networks in «Contacto». */}
                    <div id="perfil-contacto" className="sm:col-span-3 sm:mt-3 lg:hidden">
                      <ProfessionalSchedule stacked soloFranja professional={professional} activeCategory={activeCategory} categoryName={catLabel(professional.categoryId)} isOwn={isOwn} />
                    </div>
                  </>
                ) : <div className="mt-4 border-t border-[#eef2f6] pt-4 lg:hidden">{bloqueContacto(true)}</div>}
                {/* EL «···», COMO EN LAS DEMÁS SECCIONES. Aquí «Guardar» y
                    «Copiar enlace» iban sueltas en la esquina, escritas con su
                    rótulo: la misma ficha ofrecía sus acciones de dos formas
                    según la pantalla —menú en el teléfono, botones sueltos en
                    computadora— y ninguna otra sección lo hace. Mismas
                    opciones, mismo orden, mismo sitio. */}
                {/* EN LA FILA, NO EN LA ESQUINA. La tarjeta es una rejilla de
                    foto | nombre y cifras | acciones, y el «···» es la tercera
                    columna: flotando en la esquina de arriba quedaba huérfano a
                    500 px de lo último que hay escrito. Alineado con el nombre
                    se lee como lo que es —lo que se puede hacer con esta
                    ficha— y sigue cerrando la fila por la derecha, que es donde
                    está en Empleos, Promociones y Proyectos.
                    A LA ALTURA DEL NOMBRE, no del centro del bloque ni de la
                    esquina de la tarjeta: el menú es de ESTA ficha, y la ficha
                    es el nombre. Es la misma línea en la que va en Proyectos,
                    al final del renglón de quien publica. El `-mt-1.5` compensa
                    el respiro del botón para que el círculo case con el texto. */}
                {/* En computadora este «···» se esconde: va dentro del renglón
                    del nombre (ver arriba), con el bloque centrado con la foto. */}
                <MenuFicha className="hidden sm:col-start-3 sm:row-start-1 sm:-mt-1.5 sm:block sm:self-start lg:hidden" opciones={opcionesDeLaFicha} />
            </div>
            )}
            {/* The «Pida precio y disponibilidad» card was removed (owner 2026-12-10): «Cotizar» is always in the bottom strip and
                its form asks for the service first when the profile has several. */}
            <div id="resenas" className="scroll-mt-24 [.ccr-native-app_&]:scroll-mt-0">
              {/* One page: no card around the sections (they read as a box inside a box, owner 2026-12-10). */}
              <div className={directoryOn || unaPagina ? "" : "rounded-2xl border border-[#e5e7eb] bg-white shadow-sm"}>

                {unaPagina ? (
                  <SpyTabs tabs={TABS.map((x) => ({ id: `perfil-${x.id}`, label: x.label }))} label={t("profileSections")} nombre={displayName.primaryFull} nombreDe='[data-testid="professional-profile-name"]' />
                ) : (<>
                {/* Tab bar — sticks under the header on the phone so any section is one tap away. */}
                <div ref={barraPestanasRef} data-profile-tabs="" className={directoryOn
                  ? "group/carril relative sticky top-16 z-20 -mx-4 border-b border-[#e5e9ee] bg-white sm:mx-0 [.ccr-native-app_&]:top-[calc(var(--ccr-native-header-height,64px)_-_1px)]"
                  : "group/carril relative sticky top-16 z-20 rounded-t-2xl border-b border-[#e5e7eb] bg-white [.ccr-native-app_&]:top-[calc(var(--ccr-native-header-height,64px)_-_1px)] lg:static lg:rounded-t-2xl"}>
                  <FlechasDeCarril carril={carrilPestanasRef} />
                  <div
                    role="tablist"
                    aria-label={t("profileSections")}
                    ref={carrilPestanasRef}
                    style={{ maskImage: mascaraPestanas, WebkitMaskImage: mascaraPestanas }}
                    data-ccr-degradado={mascaraPestanas ? "" : undefined}
                    className="ccr-carril scrollbar-none flex overflow-x-auto scroll-smooth"
                  >
                    {TABS.map(tab => (
                      <button
                        key={tab.id}
                        role="tab"
                        aria-selected={tabEfectiva === tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                          "relative shrink-0 px-4 py-4 text-sm font-semibold transition-colors",
                          directoryOn && "mx-1 my-2.5 h-9 rounded-full px-4 py-0 text-[14px] font-bold first:ml-0",
                          directoryOn && (tabEfectiva === tab.id ? "bg-[#162543] text-white" : "bg-[#f1f4f8] text-[#162543] hover:bg-[#e6ecf2]"),
                        )}
                        style={directoryOn ? undefined : { color: tabEfectiva === tab.id ? "#009FD9" : "#6b7280" }}
                      >
                        {tab.label}
                        {!directoryOn && tabEfectiva === tab.id && (
                          <span className={directoryOn ? "absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-[#009FD9] sm:inset-x-4" : "absolute bottom-0 left-0 right-0 h-0.5 bg-[#009FD9] rounded-full"} />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                </>)}

                {/* Tab content */}
                <div className={unaPagina ? cn("flex flex-col pb-2 lg:[&_h2]:text-xl lg:[&_h2]:font-extrabold lg:[&_h2]:tracking-tight lg:[&_h2]:text-[#162543]", PROFILE_SECTIONS) : "p-6"}>

                  {/* ── TAB: Sobre mí ── */}
                  {montada("sobre") && <div id="perfil-sobre" data-profile-section="sobre" hidden={!unaPagina && tabEfectiva !== "sobre"} className={unaPagina ? "scroll-mt-36" : undefined}>{unaPagina ? informacionUnaPagina() : (() => {
                    // Facts in display order — each = brand-tint icon + uppercase label + value
                    // + an optional caption, laid out in a hairline-divided grid (owner mockup).
                    type Fact = { key: string; icon: ReactNode; label: string; value: ReactNode; caption?: ReactNode };
                    const facts: Fact[] = [];
                    const profileCategoryIds = (professional.professions && professional.professions.length > 0)
                      ? professional.professions
                      : (professional.categoryId ? [professional.categoryId] : []);
                    const offersVideoConsult = !!professional.videoconsulta && anyVideoConsultCategory(profileCategoryIds);
                    if (professional.languages && professional.languages.length > 0) facts.push({
                      key: "lang", icon: <Languages className="h-5 w-5" />, label: t("languages"),
                      value: professional.languages.map((l) => languageLabel(l, locale)).join(" · "),
                    });
                    if (professional.insuranceNetworks && professional.insuranceNetworks.length > 0) facts.push({
                      key: "ins", icon: <Shield className="h-5 w-5" />, label: t("insurers"),
                      value: professional.insuranceNetworks.map((id) => insurerLabel(id)).join(" · "),
                    });
                    const dondeAtiende = serviceModalities({
                      workplaces: professional.workplaces as CoverageArea[] | undefined,
                      fallbackLocation: locationText,
                      video: offersVideoConsult,
                      videoCountry: !!professional.coverage?.country,
                      english: locale === "en",
                    });
                    if (dondeAtiende) facts.unshift({
                      key: "service-location", icon: <MapPin className="h-5 w-5" />,
                      label: t("whereServes"), value: dondeAtiende,
                    });
                    return (
                      <div className="flex flex-col gap-6">
                        {professional.bio && (
                          <section>
                            <h2 className="text-lg font-semibold text-[#162543]">{t("tabs.sobre")}</h2>
                            <p className={cn("mt-2 whitespace-pre-line text-[15px] leading-7 text-[#3f4c63] [overflow-wrap:anywhere]", unaPagina && "max-lg:mt-4")}>
                              {professional.bio}
                            </p>
                          </section>
                        )}
                        {facts.length > 0 && (
                          <section className={professional.bio ? "border-t border-[#eef2f6]" : ""}>
                            <div className="divide-y divide-[#eef2f6]">
                              {facts.map((f) => (
                                <div key={f.key} className="flex items-start gap-3.5 py-4">
                                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center text-[#009FD9]">{f.icon}</span>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#68778d]">{f.label}</p>
                                    <div className="mt-1 text-[15px] font-semibold text-[#162543] [overflow-wrap:anywhere]">{f.value}</div>
                                    {f.caption && <div className="mt-1 text-xs leading-relaxed text-[#6b7280] [overflow-wrap:anywhere]">{f.caption}</div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </section>
                        )}
                      </div>
                    );
                  })()}</div>}

                  {/* ── TAB: Servicios ── */}
                  {montada("servicios") && <div id="perfil-servicios" data-profile-section="servicios" hidden={!unaPagina && tabEfectiva !== "servicios"} className={unaPagina ? "scroll-mt-36" : undefined}>{(() => {
                    // Text-only service cards: ONE card per service CATEGORY (the pro's professions),
                    // with its description, price and request action. Images belong to casos/photos.
                    const rawProfs = (professional.professions && professional.professions.length > 0)
                      ? professional.professions
                      : (professional.categoryId ? [professional.categoryId] : []);
                    const byCat = new Map<string, typeof services>();
                    for (const s of services) {
                      const cat = (s as { category?: string }).category || rawProfs[0] || "otro";
                      const arr = byCat.get(cat) ?? []; arr.push(s); byCat.set(cat, arr);
                    }
                    // Two ids with the same name («cctv» and «camaras_seguridad») are one service on screen (owner 2026-12-10).
                    const idPorNombre = new Map<string, string>();
                    for (const id of [...rawProfs.filter((c) => byCat.has(c)), ...byCat.keys()]) {
                      const nombre = getCategoryLabel(id, locale).trim().toLowerCase();
                      const primero = idPorNombre.get(nombre);
                      if (!primero) idPorNombre.set(nombre, id);
                      else if (primero !== id && byCat.has(id)) { byCat.set(primero, [...(byCat.get(primero) ?? []), ...(byCat.get(id) ?? [])]); byCat.delete(id); }
                    }
                    const profs = rawProfs.filter((c) => byCat.has(c));
                    // Cards = active service categories only; de-duplicated, profile order first.
                    const cats = [...profs, ...[...byCat.keys()].filter((c) => !profs.includes(c))]
                      .filter((c, i, a) => a.indexOf(c) === i);
                    return (
                      <div>
                        {/* «Destacados» removed from Servicios (owner 2026-12-10): verification, years and the rest already show elsewhere. */}
                        <h2 className={directoryOn ? "mb-1 text-xl font-extrabold tracking-tight text-[#162543]" : "text-lg font-semibold text-[#162543] mb-1"}>{t("servicesOffered")}</h2>
                        {/* Directory on (owner 2026-11-26): no generic subtitle; the services speak for themselves. */}
                        {directoryOn ? <div className="mb-4" /> : <p className={cn("text-sm text-[#68778d] mb-5", unaPagina && "max-lg:mb-4")}>{t("servicesOfferedSub")}</p>}
                        {/* The header no longer has a price block (owner 2026-12-10): a real general price shows here. */}
                        {unaPagina && (() => {
                          const general = primaryPricingLabel(professional.pricing, professional.hourlyRate, locale);
                          const porServicio = services.some((s) => s.priceAmount || (s.price && !/consultar|convenir|request/i.test(s.price)));
                          if (porServicio || !/\d/.test(general)) return null;
                          return <p className="mb-3 text-[15px] text-[#334155] lg:hidden" data-profile-general-price>{enLocale ? "Price: " : "Precio: "}<span className="font-bold text-[#162543]">{general}</span></p>;
                        })()}
                        {cats.length === 0 ? (
                          <FichaVacio icono="servicios" titulo={t("noServices")} />
                        ) : (
                          <>
                          <div className={directoryOn || unaPagina ? "divide-y divide-[#eef2f6]" : "grid grid-cols-1 gap-4 sm:grid-cols-2"} data-profile-services>
                            {cats.map((cat) => {
                              const items = byCat.get(cat) ?? [];
                              // ONE clean summary per service: its description + price (the model is
                              // services-only). No icon overlay on the photo; the action is a single
                              // "Solicitar servicio" that enters the existing request flow.
                              const rep = items.find((s) => s.description) ?? items.find((s) => s.price) ?? items[0];
                              const priced = items.find((s) => s.priceAmount || s.price || (s as { priceType?: string }).priceType === "a_convenir");
                              const priceLabel = priced
                                ? formatServicePrice(priced.priceAmount, priced.priceType, locale)
                                  ?? (priced.price ? addTaxIncludedToPriceLabel(priced.price.replaceAll("/hora", t("perHour")).replaceAll("Precio a consultar", t("priceConsult")).replaceAll("Consultar precio", t("priceConsult")), locale) : t("priceConsult"))
                                : t("priceConsult");
                              const title = getCategoryLabel(cat, locale);
                              const description = rep?.description?.trim() ?? "";
                              const serviceImageUrl = typeof (rep as { imageUrl?: unknown } | undefined)?.imageUrl === "string"
                                ? ((rep as { imageUrl: string }).imageUrl).trim()
                                : "";
                              const credential = rep as {
                                professionalCredentialLabel?: string;
                                professionalCredentialNumber?: string;
                                professionalCredentialIssuer?: string;
                              } | undefined;
                              const credentialNumber = credential?.professionalCredentialNumber?.trim();
                              const credentialLabel = credential?.professionalCredentialLabel?.trim() || t("professionalCredential");
                              const credentialIssuer = credential?.professionalCredentialIssuer?.trim();
                              const hasFullDescription = description.length > 150;
                              const priceParts = splitPricingLabel(priceLabel);
                              if (directoryOn || unaPagina) {
                                // Only what this service really says (owner 2026-12-10): no «Consultar precio» or «pida los
                                // detalles» repeated on every row; the quote button below already covers that.
                                const hasPrice = !!priced && priced.priceType !== "a_convenir" && priceLabel !== t("priceConsult");
                                // Text across the whole width, justified, and the service's photo under it; no icon when there
                                // is no photo (owner 2026-12-10).
                                return (
                                  <div key={cat} className="py-4 first:pt-0 last:pb-0" data-profile-service={cat}>
                                    <h3 className="text-[15.5px] font-bold leading-snug text-[#162543] [overflow-wrap:anywhere]">{title}</h3>
                                    {hasPrice && <p className="mt-0.5 text-[14px] font-bold text-[#007fae]">
                                      {priceParts.amount}{priceParts.unit && <span className="ml-1 text-[11px] font-semibold text-[#6b7280]">{priceParts.unit}</span>}
                                      {priceParts.taxSuffix && <span className="ml-1 text-[10px] font-semibold text-[#68778d]">{priceParts.taxSuffix}</span>}
                                    </p>}
                                    {description && <p lang="es" className="mt-1 hyphens-auto text-left text-sm sm:text-justify leading-relaxed text-[#526277] [overflow-wrap:anywhere]">{readableText(description)}</p>}
                                    {credentialNumber && <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-snug text-[#526277]">
                                      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#009FD9]" />
                                      <span className="min-w-0"><span className="font-bold text-[#162543]">{credentialLabel}:</span> {credentialNumber}{credentialIssuer && ` · ${credentialIssuer}`}</span>
                                    </p>}
                                    {serviceImageUrl && (
                                      <ImagePreviewDialog
                                        src={serviceImageUrl}
                                        alt={title}
                                        openLabel={t("viewImageFor", { title })}
                                        closeLabel={t("close")}
                                        className="mt-3 block w-full !rounded-2xl sm:max-w-md [&>.pointer-events-none]:!rounded-2xl"
                                        imageClassName="sm:max-w-[900px]"
                                      >
                                        <span className="block aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#eef2f6] sm:max-w-md">
                                          <ProgressiveImage src={r2Large(serviceImageUrl, 900)} alt={title} fit="cover" wrapperClassName="h-full w-full" />
                                        </span>
                                      </ImagePreviewDialog>
                                    )}
                                  </div>
                                );
                              }
                              return (
                                <article key={cat} className={directoryOn
                                  ? "flex flex-col overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white"
                                  : cn("flex flex-col overflow-hidden rounded-2xl sm:min-h-[280px] border border-[#e5e7eb] bg-white shadow-sm transition-colors hover:border-[#bdd7e5]", unaPagina && "max-lg:min-h-14 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:py-4 max-lg:shadow-none max-lg:first:pt-0 max-lg:last:pb-0")}>
                                  {serviceImageUrl && (
                                    <ImagePreviewDialog
                                      src={serviceImageUrl}
                                      alt={title}
                                      openLabel={t("viewImageFor", { title })}
                                      closeLabel={t("close")}
                                      className="block w-full"
                                      imageClassName="sm:max-w-[900px]"
                                    >
                                      <span className={cn("flex aspect-[16/9] w-full items-center justify-center overflow-hidden border-b border-[#e5e7eb] bg-[#eef2f6]", unaPagina && "max-lg:mb-3 max-lg:rounded-xl max-lg:border-b-0")}>
                                        <ProgressiveImage src={r2Large(serviceImageUrl, 900)} alt={title} fit="cover" wrapperClassName="h-full w-full" />
                                      </span>
                                    </ImagePreviewDialog>
                                  )}
                                  <div className={cn("flex flex-1 flex-col p-4 sm:p-5", unaPagina && "max-lg:p-0")}>
                                    {/* El nombre del servicio se lleva el renglón entero y
                                        el precio va debajo, en una sola línea. Compartiendo
                                        fila, «Desarrollo de apps móviles» se partía en dos
                                        mientras el precio se apilaba en tres a la derecha:
                                        dos columnas peleando por el mismo ancho. */}
                                    <h3 className="min-w-0 text-base font-bold leading-snug text-[#162543] [overflow-wrap:anywhere]">{title}</h3>
                                    <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 leading-tight">
                                      <span className="text-sm font-bold text-[#009FD9]">{priceParts.amount}</span>
                                      {priceParts.unit && <span className="text-[11px] font-semibold text-[#6b7280]">{priceParts.unit}</span>}
                                      {priceParts.taxSuffix && <span className="text-[10px] font-semibold tracking-wide text-[#68778d]">{priceParts.taxSuffix}</span>}
                                    </p>
                                    <div className="mt-2.5">
                                      {description ? (
                                        <>
                                        <p className="text-sm leading-relaxed text-[#526277] [overflow-wrap:anywhere]">{description}</p>
                                          <button
                                            type="button"
                                            onClick={() => hasFullDescription && setServiceDescriptionOpen({ title, description })}
                                            aria-hidden={!hasFullDescription}
                                            tabIndex={hasFullDescription ? 0 : -1}
                                            className={cn(
                                              "mt-1 text-left text-xs font-semibold text-[#009FD9] transition-colors hover:text-[#0089bb]",
                                              !hasFullDescription && "invisible pointer-events-none",
                                              !hasFullDescription && unaPagina && "max-lg:hidden"
                                            )}
                                          >
                                            {t("readFullDescription")}
                                          </button>
                                        </>
                                      ) : (
                                        <>
                                          <p className="text-sm leading-relaxed text-[#68778d]">{t("askForDetails")}</p>
                                        </>
                                      )}
                                    </div>
                                    <div className={cn("mt-3 space-y-2 text-sm", unaPagina && !credentialNumber && "max-lg:hidden")}>
                                      <p className="hidden items-center gap-2 text-[#162543]">
                                        <Banknote className="h-4 w-4 shrink-0 text-[#009FD9]" />
                                        <span className="font-bold [overflow-wrap:anywhere]">
                                          {priceParts.amount}
                                          {priceParts.unit && <span className="font-semibold text-[#6b7280]"> {priceParts.unit}</span>}
                                          {priceParts.taxSuffix && <span className="ml-1 text-[10px] font-semibold tracking-wide text-[#68778d]">{priceParts.taxSuffix}</span>}
                                        </span>
                                      </p>
                                      {credentialNumber && (
                                        <p className={cn("flex items-start gap-2 border-t border-[#eef2f6] pt-3 text-xs font-semibold leading-snug text-[#526277]", unaPagina && "max-lg:border-t-0 max-lg:pt-0")}>
                                          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#009FD9]" />
                                          <span className="min-w-0">
                                            <span className="font-bold text-[#162543]">{credentialLabel}:</span>{" "}
                                            <span>{credentialNumber}</span>
                                            {credentialIssuer && <span className="text-[#6b7280]"> · {credentialIssuer}</span>}
                                          </span>
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                          </>
                        )}
                        {cats.map((cat) => <PriceGuideLink key={cat} service={cat} locale={locale} className="mt-2" />)}
                      </div>
                    );
                  })()}</div>}

                  {/* "Disponibilidad" is NOT a content tab — the contact card already
                      shows the schedule (3-day strip + booking/contact), so a separate
                      section here would only duplicate it. */}

                  {/* ── TAB: Casos de éxito (grouped per profession/service) ── */}
                  {montada("promociones") && <div id="perfil-promociones" data-profile-section="promociones" hidden={!unaPagina && tabEfectiva !== "promociones"} className={unaPagina ? "scroll-mt-36" : undefined}>{(
                    <section className={cn("space-y-5", unaPagina && "max-lg:space-y-4")}>
                      <div>
                        <h2 className="text-lg font-semibold text-[#162543]">
                          {t("tabPromotions")}
                        </h2>
                        <p className="mt-1 text-sm text-[#68778d]">
                          {locale === "en"
                            ? "Active promotions from this professional."
                            : "Promociones activas de este profesional."}
                        </p>
                      </div>
                      {/* Una oferta se compra con los ojos: la foto manda, el
                          descuento va sobre ella y el precio se lee grande. La
                          fila con miniatura de 72 px las hacía todas iguales. */}
                      <div className="grid gap-4 sm:grid-cols-2">
                        {publicOffers.map((offer) => {
                          const cover = offer.image_urls?.[0];
                          const descuento = offerDiscountPercent(offer);
                          const antes = formatOfferBeforePrice(offer, locale === "en" ? "en" : "es");
                          return (
                            <Link
                              key={offer.id}
                              href={`${rutaPromocion(offer)}?from=${encodeURIComponent(`/profesionales/${routeSlug}?tab=promociones`)}`}
                              className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white transition-colors hover:border-[#bfe3f5]"
                            >
                              <span className="relative block aspect-[16/10] w-full overflow-hidden bg-[#eef2f6]">
                                {cover
                                  ? <ProgressiveImage src={r2Large(cover, 640)} alt={offer.title} fit="cover" wrapperClassName="h-full w-full" />
                                  : <span className="grid h-full w-full place-items-center"><BadgePercent className="h-8 w-8 text-[#9fc9dd]" /></span>}
                                {descuento && (
                                  <span className="absolute left-3 top-3 rounded-md bg-[#009fd9] px-2.5 py-1 text-[12px] font-extrabold leading-4 text-white shadow-sm">-{descuento}%</span>
                                )}
                              </span>
                              <span className="flex min-w-0 flex-1 flex-col gap-1 p-4">
                                <span className="text-[15px] font-extrabold leading-5 text-[#162543]">{offer.title}</span>
                                <span className="flex flex-wrap items-baseline gap-2">
                                  <span className="text-[17px] font-extrabold leading-6 text-[#007fae]">{formatOfferPrice(offer)}</span>
                                  {antes && <span className="text-[13px] font-semibold text-[#8794a7] line-through">{antes}</span>}
                                </span>
                                {offer.service_label && (
                                  <span className="mt-auto break-words pt-1 text-[13px] font-semibold leading-5 text-[#008fc3]">{offer.service_label}</span>
                                )}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </section>
                  )}</div>}

                  {montada("empleos") && <div id="perfil-empleos" data-profile-section="empleos" hidden={!unaPagina && tabEfectiva !== "empleos"} className={unaPagina ? "scroll-mt-36" : undefined}>{(
                    <section className={cn("space-y-5", unaPagina && "max-lg:space-y-4")}>
                      <div>
                        <h2 className="text-lg font-semibold text-[#162543]">
                          {t("tabJobs")}
                        </h2>
                        <p className="mt-1 text-sm text-[#68778d]">
                          {locale === "en"
                            ? "Open opportunities published by this professional."
                            : "Oportunidades abiertas publicadas por este profesional."}
                        </p>
                      </div>
                      {/* Cada vacante en su tarjeta: el salario, que es lo primero
                          que se mira, en grande, y la modalidad y la zona como
                          etiquetas. En una lista corrida se leían todas iguales. */}
                      <div className="grid gap-3">
                        {publicJobs.map((job) => (
                          <Link
                            key={job.id}
                            href={`${rutaEmpleo(job)}?from=${encodeURIComponent(`/profesionales/${routeSlug}?tab=empleos`)}`}
                            className="group flex min-w-0 items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4 transition-colors hover:border-[#bfe3f5] hover:bg-[#f8fcfe]"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block text-[15px] font-extrabold leading-5 text-[#162543]">
                                {job.title}
                              </span>
                              <span className="mt-1.5 block text-[15px] font-extrabold leading-5 text-[#007fae]">
                                {formatJobSalary(job)}
                              </span>
                              <span className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                                <span className="rounded-md bg-[#eef3f8] px-2 py-0.5 text-[12px] font-bold leading-5 text-[#52627a]">{WORKPLACE_TYPES[job.workplace_type]}</span>
                                {job.location_label && (
                                  <span className="min-w-0 break-words rounded-md bg-[#eef3f8] px-2 py-0.5 text-[12px] font-bold leading-5 text-[#52627a]">{job.location_label}</span>
                                )}
                              </span>
                            </span>
                            <ChevronRight className="h-5 w-5 shrink-0 text-[#9aa8ba]" />
                          </Link>
                        ))}
                      </div>
                    </section>
                  )}</div>}

                  {montada("casos") && <div id="perfil-casos" data-profile-section="casos" hidden={!unaPagina && tabEfectiva !== "casos"} className={unaPagina ? "scroll-mt-36" : undefined}>{(
                    <div className={cn("flex flex-col gap-6", unaPagina && "max-lg:gap-4")}>
                      <div>
                        <h2 className="text-lg font-semibold text-[#162543] mb-1">{unaPagina ? t("tabPhotos") : t("tabs.casos")}</h2>
                        <p className="text-sm text-[#68778d]">{t("casosSubtitle", { name: nombreDeSaludo(professional.fullName) })}</p>
                      </div>
                      {hasCasos ? (
                        (() => {
                          // NEW per-profession CASE model (sprint 493): each caso has a service title,
                          // recipient, date and up to 3 photos. Reads BOTH shapes — new cases (have
                          // `photos[]`) and legacy photos (`{url}`, grouped by profession into cases).
                          const svcs = professional.services ?? [];
                          const profsOrder = (professional.professions && professional.professions.length > 0)
                            ? professional.professions
                            : (professional.categoryId ? [professional.categoryId] : []);
                          const primaryProf = profsOrder[0] ?? "";
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          const profOf = (it: any) => casoProfession(it, svcs, primaryProf);
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          const raw: any[] = (professional.portfolioItems && professional.portfolioItems.length > 0)
                            ? professional.portfolioItems
                            : (professional.portfolioUrls ?? []).map((url) => ({ url }));
                          type Caso = { id: string; profession: string; title?: string; description?: string; recipient?: string; date?: string; photos: string[] };
                          const caseList: Caso[] = [];
                          const legacyByProf = new Map<string, string[]>();
                          for (const it of raw) {
                            if (Array.isArray(it?.photos) && it.id) {
                              caseList.push({ id: String(it.id), profession: it.profession ?? primaryProf, title: it.title, description: it.description, recipient: it.recipient, date: it.date, photos: it.photos });
                            } else if (it?.url) {
                              const prof = profOf(it) || primaryProf || "";
                              const arr = legacyByProf.get(prof) ?? []; arr.push(it.url); legacyByProf.set(prof, arr);
                            }
                          }
                          for (const [prof, photos] of legacyByProf) {
                            for (let i = 0; i < photos.length; i += 3) caseList.push({ id: `${prof}_${i}`, profession: prof, photos: photos.slice(i, i + 3) });
                          }
                          // Client-facing showcase: profession filter + a polished case-card grid.
                          return <CaseShowcase cases={caseList} professions={profsOrder} initialCaseId={searchParamFromUrl("case")} serviceBuscado={activeCategory ?? null} />;
                        })()
                      ) : (
                        <FichaVacio icono="casos" titulo={t("noCasos")} />
                      )}
                    </div>
                  )}</div>}

                  {/* ── TAB: Currículum (texto, sin imágenes) ── */}
                  {montada("certificaciones") && <div id="perfil-certificaciones" data-profile-section="certificaciones" hidden={!unaPagina && tabEfectiva !== "certificaciones"} className={unaPagina ? "scroll-mt-36" : undefined}>{hasCerts && (
                    <CvProfileDetails
                      professionalId={professional.id}
                      slug={professional.slug ?? slug}
                      hasFile={professional.hasCvFile}
                      value={cvProfile}
                      english={locale === "en"}
                      title={<h2 className="text-lg font-semibold text-[#162543]">{t("tabs.certificaciones")}</h2>}
                      legacyEducation={certificationsList.map(c => ({ title: c.name ?? "", organization: c.institution ?? "", period: c.year ?? "", description: "" }))}
                    />
                  )}</div>}

                  {/* ── TAB: Reseñas ── */}
                  {montada("resenas") && <div id="perfil-resenas" data-profile-section="resenas" hidden={!unaPagina && tabEfectiva !== "resenas"} className={unaPagina ? "scroll-mt-36" : undefined}>{(
                    <div>
                      <ReviewSection
                        professionalId={professional.id}
                        professionalName={displayName.primaryDesktop}
                        reviewCount={professional.reviewCount}
                        ratingAvg={professional.ratingAvg}
                        reviews={professional.reviews}
                        isAuthenticated={isAuthenticated}
                        onReviewSubmitted={reloadProfessional}
                        // Owner 2026-11-26: the reviews keep the summary with the rating bars while the directory is on.
                        variant={directorioEncendido ? "directory" : "classic"}
                        movimiento
                      />
                    </div>
                  )}</div>}



                </div>
              </div>
            </div>
            </div>

            {/* ── COLUMNA DERECHA (solo computadora): contacto siempre a la vista ── */}
            <aside className="order-2 hidden w-[380px] shrink-0 lg:block">
              {yelpOn ? (
                // Computers (owner 2026-12-14, Yelp): TWO stacked cards. 1) title + «Solicitar cotización». 2) the contact
                // rows (website, phone and WhatsApp written out, networks, «Zona de servicio» as plain text, «Cómo llegar» only
                // with a fixed place). A professional manages their own profile, so no «Sugerir un cambio» (that is for
                // directory businesses): only a discreet «Reportar este perfil» link under the card.
                <SideCards data-profile-side-card>
                  <SideCard data-profile-side-request>
                    <div className="flex items-center justify-between gap-3">
                      <p className={SIDE_TITLE}>{enLocale ? "Request a quote" : "Solicite una cotización"}</p>
                      {/* With the cover the name is on the photo, so the profile's «···» lives here (computers). */}
                      {portada && <MenuFicha className="-my-1.5 shrink-0" opciones={opcionesDeLaFicha} />}
                    </div>
                    {horario && <ProfileHeaderStatus hours={horario.hours} renderedAt={horario.renderedAt} href="#perfil-horario" className="mt-1.5" />}
                    {serviciosDeLaTarjeta.length > 1 && (
                      <fieldset className="mt-4" data-profile-side-services>
                        <legend className="mb-1 text-[15px] font-bold text-[#162543]">{enLocale ? "What type of service do you need?" : "¿Qué tipo de servicio necesita?"}</legend>
                        {serviciosDeLaTarjeta.map((sv) => (
                          <label key={sv.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 text-[15px] text-[#162543]">
                            <input type="radio" name="side-service" className="h-4 w-4 shrink-0 accent-[#009FD9]" checked={(servicioElegido || serviciosDeLaTarjeta[0]!.id) === sv.id} onChange={() => setServicioElegido(sv.id)} />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{sv.label}</span>
                          </label>
                        ))}
                      </fieldset>
                    )}
                    <div className="mt-4">
                      <ProfessionalSchedule stacked soloFranja servicioFijo={serviciosDeLaTarjeta.length > 1} pinBar={false} professional={professional} activeCategory={serviciosDeLaTarjeta.length > 1 ? (servicioElegido || serviciosDeLaTarjeta[0]!.id) : activeCategory} categoryName={catLabel(professional.categoryId)} isOwn={isOwn} onResenar={() => document.getElementById("perfil-resenas")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
                    </div>
                  </SideCard>
                  {(() => {
                    const sitio = redesDelProfesional.find((x) => x.k === "website");
                    const redes = redesDelProfesional.filter((x) => x.k !== "website");
                    const lugares = publicWorkplaces(professional.workplaces);
                    // Home-visit areas named by canton (province only for a whole province), never a route.
                    const zonas = Array.from(new Map((((professional.workplaces as CoverageArea[] | undefined) ?? []).filter(coversArea)).map((w): [string, ServiceAreaName] => [coverageKey(w),
                      w.level === "country" ? { level: "country", name: "" }
                      : w.level === "provincia" ? { level: "provincia", name: (w.provinciaId && getProvinceById(w.provinciaId)?.name) || "" }
                      : { level: "canton", name: (w.cantonId && getCantonById(w.cantonId)?.name) || "" }])).values()).filter((a) => a.level === "country" || a.name);
                    const zonaDeServicio = serviceAreaSentence(zonas.length ? zonas : !professional.workplaces?.length && professional.cantonName ? [{ level: "canton", name: professional.cantonName }] : [], enLocale);
                    const waDigits = (professional.whatsapp ?? "").replace(/\D/g, "").replace(/^506(?=\d{8}$)/, "");
                    // Same gating as the phone: the number is written out only when the professional made it public (telefono,
                    // accepts calls); otherwise the row still reads «WhatsApp», never an icon alone. No valid number, no row.
                    const waTexto = /^\d{8}$/.test(waDigits) ? (telefono ? `+506 ${waDigits.slice(0, 4)} ${waDigits.slice(4)}` : "WhatsApp") : null;
                    const hayFilas = !!sitio || !!telefono || puedeLlamar || !!waTexto || redes.length > 0 || lugares.length > 0 || !!zonaDeServicio;
                    if (!hayFilas) return isOwn ? null : <button type="button" data-profile-side-report onClick={() => { setMotivoReporte(undefined); setReportOpen(true); }} className="self-center px-2 py-1 text-[13px] font-medium text-[#68778d] underline-offset-2 hover:text-[#162543] hover:underline">{enLocale ? "Report this profile" : "Reportar este perfil"}</button>;
                    const trackWeb = (k: string) => () => trackInteraction({ type: "external_link_click", professionalId: professional.id, source: "profile_social", locale, metadata: { channel: k } });
                    return (<>
                      <SideCard data-profile-side-info>
                        <SideList>
                          {sitio && <li data-profile-side-website><a href={sitio.href as string} target="_blank" rel="noopener noreferrer" className={SIDE_ROW} onClick={trackWeb("website")}>
                            <SideRowBody text={shortUrl(sitio.href as string)} icon={<ExternalLink />} /></a></li>}
                          {telefono ? <li data-profile-contact-call><a href={`tel:+506${telefono}`} className={SIDE_ROW} onClick={() => trackInteraction({ type: "phone_click", professionalId: professional.id, source: "profile", locale })}>
                            <SideRowBody big text={`+506 ${telefono.slice(0, 4)} ${telefono.slice(4)}`} icon={<Phone />} /></a></li>
                          : puedeLlamar && <li data-profile-contact-call data-profile-number-masked className={cn(SIDE_ROW, "hover:!text-inherit")}>
                            <SideRowBody big text="+506 •••• ••••" icon={<Phone />} />
                            <ContactButton method="phone" professionalId={professional.id} professionalName={displayName.primaryMobile} categoryId={professional.categoryId ?? null} source="profile" isOwn={isOwn} label={enLocale ? "Show number" : "Ver número"} showIcon={false} className="order-first min-h-11 shrink-0 rounded-full border border-[#c9d5e1] bg-white px-4 text-[14px] font-bold text-[#007fae] hover:bg-[#f6f9fb]" /></li>}
                          {waTexto && <li data-profile-contact-whatsapp><DirectChatLauncher professionalId={professional.id} professionalName={displayName.primaryMobile} categoryId={professional.categoryId ?? null} analyticsSource="profile" isOwn={isOwn} className={SIDE_ROW_REVERSED} rowContent={<SideRowBody text={waTexto} sub={telefono ? "WhatsApp" : enLocale ? "Message on WhatsApp" : "Escríbale por WhatsApp"} icon={<WhatsAppLogo className="h-5 w-5" />} />} /></li>}
                          {redes.map(({ k, href, Icon }) => (
                            <li key={k}><a href={href as string} target="_blank" rel="noopener noreferrer" data-pro-chip={k} className={SIDE_ROW} onClick={trackWeb(k)}>
                              <SideRowBody text={({ instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", linkedin: "LinkedIn" } as Record<string, string>)[k] ?? k} icon={<Icon />} /></a></li>
                          ))}
                          {zonaDeServicio && <li data-profile-side-zones className={cn(SIDE_ROW, "hover:!text-inherit")}>
                            <SideRowBody text={enLocale ? "Service area" : "Zona de servicio"} sub={zonaDeServicio} icon={<MapPin />} /></li>}
                          {lugares.length > 0 && <li data-profile-side-directions><WorkplaceDirectionsButton places={professional.workplaces} english={enLocale} showAddress className={SIDE_ROW_REVERSED} /></li>}
                        </SideList>
                      </SideCard>
                      {!isOwn && <button type="button" data-profile-side-report onClick={() => { setMotivoReporte(undefined); setReportOpen(true); }} className="self-center px-2 py-1 text-[13px] font-medium text-[#68778d] underline-offset-2 hover:text-[#162543] hover:underline">{enLocale ? "Report this profile" : "Reportar este perfil"}</button>}
                    </>);
                  })()}
                </SideCards>
              ) : (
                <div className={directoryOn ? "sticky top-24 rounded-2xl border border-[#e5e9ee] bg-white p-6 shadow-lg" : "sticky top-20 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm"}>
                  {directoryOn && <p className="mb-3 text-[17px] font-extrabold leading-tight text-[#162543]">{t("contactThisProfessional")}</p>}
                  {bloqueContacto(false)}
                </div>
              )}
            </aside>

          </div>
            {/* Owner 2026-12-14: the similar professionals row spans the whole width (under both columns), not just the left one. */}
          {(directoryOn || unaPagina) && !!similaresIniciales?.length && <div className={unaPagina ? PROFILE_SIMILAR_BAND : undefined}><ProfileSimilar pros={similaresIniciales} en={locale === "en"} flush={unaPagina} /></div>}
        </div>
      </main>

      {serviceDescriptionOpen && (
        <Modal
          title={serviceDescriptionOpen.title}
          subtitle={t("description")}
          open={!!serviceDescriptionOpen}
          onClose={() => setServiceDescriptionOpen(null)}
          closeLabel={t("close")}
          // Ancha como la de editar: con descripciones de hasta 2000
          // caracteres, a 512 px quedaba una columna larga y angosta.
          size="lg"
        >
          <p className="whitespace-pre-line text-[15px] leading-7 text-[#374151] [overflow-wrap:anywhere]">
            {serviceDescriptionOpen.description}
          </p>
        </Modal>
      )}

      {/* La hoja del «...» de la barra del teléfono: el MISMO componente, las
          mismas opciones y el mismo orden que en Empleos, Promociones y
          Proyectos. El botón que la abre lo dibuja la barra de arriba. */}
      <MenuFicha
        controlado={{ abierto: menuFichaAbierto, onCambio: setMenuFichaAbierto }}
        opciones={opcionesDeLaFicha}
      />

      {bloqueando && (
        <BloquearUsuarioModal nombre={displayName.primaryFull} profileId={professional.profileId} onClose={() => setBloqueando(false)} onBloqueado={() => setBloqueado(true)} />
      )}
      {reportOpen && (
        <ReportProfileModal
          professionalName={displayName.primaryDesktop}
          professionalSlug={slug}
          motivoInicial={motivoReporte}
          bloqueo={isOwn ? undefined : { profileId: professional.profileId, onBloqueado: () => setBloqueado(true) }}
          onClose={() => setReportOpen(false)}
        />
      )}

      {/* Room for the pinned action bar on phones, so the footer stays reachable. */}
      {avisoCompartir}
      {PRO_UI_ENABLED && isOwn && <div className="mx-auto w-full max-w-6xl px-4"><PromotionHistory key={professional.id} contentType="profile" contentId={professional.id}/></div>}
      {ofrecerProyecto && !isOwn && (
        <AvisoNoLogroContactar
          contexto="profesional"
          href={`/publicar-solicitud${professional.professions?.[0] && acceptsRequests(professional.professions[0]) ? `?categoria=${encodeURIComponent(professional.professions[0])}` : ""}`}
          onCerrar={() => setOfrecerProyecto(false)}
        />
      )}
      {/* Aquí vivía una SEGUNDA franja de contacto —«Disponibilidad · WhatsApp
          · Llamar»— con su propio alto y su propio relleno, que solo salía si
          alguien llegaba por un enlace viejo a ?tab=disponibilidad: una pestaña
          que ya no existe, y una agenda que el app ya no reserva. La ficha
          contacta por la misma franja que el resto de las secciones. */}
      <LandingFooter />
    </div>
  );
}
