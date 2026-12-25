"use client";
import {PRO_UI_ENABLED} from '@/lib/pro/enabled-client';
import { Link } from "@/i18n/navigation";
import { Star } from "lucide-react";

import { PublicReservations } from "@/components/pro/public-reservations";
import { getProfessionalDisplayName } from "@/lib/display-name";

import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { getCategoryLabel, normalizeText } from "@/lib/data/categories";
import { PROVINCES, getCantonById } from "@/lib/data/cr-geography";
import { rotuloDeCobertura } from "@/lib/search/rotulo-de-cobertura";
import { isFixedWorkplace, sinCodigoDeMapa, soloNombraLaZona } from "@/lib/public-workplaces";
import { useLocale, useTranslations } from "next-intl";
import { MapPin, Video } from "lucide-react";
import { SelfActionModal, SELF_MSG } from "./self-action-modal";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { AccionesAlPie } from "@/components/ui/acciones-al-pie";
import { ContactButton } from "@/components/professionals/contact-button";
import { ContactPaused } from "@/components/professionals/contact-paused";
import { SolicitarCotizacion } from "@/components/professionals/solicitar-cotizacion";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { useSiteFeatures } from "@/components/site-features";
import { Carril } from "@/components/ui/carril";
import { nombreDeSaludo } from "@/lib/nombres";

/**
 * Dónde atiende y cómo contactarlo: la parte de abajo de cada tarjeta de
 * /profesionales y la tarjeta de contacto de la ficha.
 *
 * Aquí vivió el calendario de citas (horarios por día, «Ver disponibilidad»).
 * En toda la historia de producción hubo CERO citas y el 8-oct-2026 se borró
 * entero; si vuelve en una versión pro, está en el historial de git.
 */

interface ProfessionalScheduleProps {
  professional: ProfessionalCardData;
  categoryName: string;
  /** When the client searched a specific profession (contact context). */
  activeCategory?: string;
  /** False when the searched service does not support video consultations: the
   *  card then hides the Videoconsulta place even if the profile has it on. */
  videoConsultApplies?: boolean;
  /** True when the viewer owns this profile — no self-service actions. */
  isOwn?: boolean;
  /** The LEFT-column professional info (photo, name, price, tags, rating),
   *  rendered by the card and slotted in so this component owns the desktop
   *  two-column layout. */
  info?: ReactNode;
  /** Card only, computers (lg+, owner 2026-12-12, Yelp model): the square photo at the LEFT of the card. Hidden on phones. */
  desktopMedia?: ReactNode;
  /** Card only, computers: lines right UNDER the location (status, price, review snippet, work thumbnails). Hidden on phones. */
  desktopAfterLocation?: ReactNode;
  /** Card only, computers: the left side of the bottom row (service pills); the action button sits on its right. */
  desktopFooterStart?: ReactNode;
  /** Fallback location label (province/cantón) shown only when the pro has no
   *  named workplaces, so the card always says WHERE they work. */
  placeFallback?: string;
  /** Fallback address line ("cantón, provincia") for the no-workplace case. */
  placeAddress?: string;
  /** Business/brand name — bolded as the venue prefix on a real workplace address. */
  businessName?: string;
  /** Abre la lista completa de zonas (la pestaña Información de la ficha). */
  onVerZonas?: () => void;
  /** Lo que va a la derecha de la zona, en la misma fila (el precio en la
   *  tarjeta de resultados): «dónde y cuánto» en un solo renglón. */
  alLadoDeLaZona?: ReactNode;
  /**
   * Debajo de esta tarjeta viene algo más —las redes del profesional, que las
   * pinta la ficha—. Sin eso, la raya que cierra la ubicación no separa nada:
   * queda una línea suelta contra el borde de la tarjeta.
   */
  hayContenidoDespues?: boolean;
  /** Perfil con el directorio encendido: «Reseñar» de la franja abre la pestaña Reseñas (la ficha sabe cómo). */
  onResenar?: () => void;
  /** STACKED single-column layout for the professional-profile contact card:
   *  location → buttons. Default false = the /profesionales card layout. */
  stacked?: boolean;
  /** Stacked only: false for the desktop side card, so the page mounts ONE strip fixed to the bottom of the phone. */
  pinBar?: boolean;
  /** Stacked only: just the contact strip, without the location lines (the phone profile of the directory shows them
   *  in its header and in «Información», profile-page/profile-layout.tsx). */
  soloFranja?: boolean;
  /** The caller already asked which service (side card radio list): the form does not ask again. */
  servicioFijo?: boolean;
  /** Explicit video-consultation search result: show that place only. */
  forceContactOnly?: boolean;
  /** Preferred place when search context should show a specific location/modality. */
  preferredLocationId?: string;
  /** Lo que la persona buscó (cantón o provincia): un lugar de trabajo de toda la
   *  provincia o de todo el país se muestra como «Atiende en Atenas», no como
   *  «Provincia de Alajuela», y va primero. */
  searchedPlace?: SearchedPlace;
  /** Restrict to the preferred location when the search matched only that modality. */
  restrictToPreferredLocation?: boolean;
}

export type SearchedPlace = { cantonId?: string; cantonName?: string; provinceId?: string; provinceName?: string };

// Un lugar de trabajo que cubre una provincia entera o el país entero. Los viejos
// no traen `level`: se reconocen por el nombre con el que se guardaron.
function cubreProvinciaEntera(w: { level?: string; cantonId?: string; provinciaId?: string; name?: string }, nombre: string) {
  return w.level === "provincia" || (!w.cantonId && !!w.provinciaId) || /^Toda la provincia de\s/i.test(nombre) || /^All of .+ province$/i.test(nombre);
}
function cubrePaisEntero(w: { level?: string; id?: string }, nombre: string) {
  return w.level === "country" || w.id === "wp_todo_costa_rica" || /^Todo Costa Rica$/i.test(nombre) || /^All of Costa Rica$/i.test(nombre);
}

export function ProfessionalSchedule({ professional, categoryName, searchedPlace, videoConsultApplies = true, activeCategory, isOwn = false, info, desktopMedia, desktopAfterLocation, desktopFooterStart, placeFallback = "", placeAddress = "", businessName = "", onVerZonas, alLadoDeLaZona, stacked = false, pinBar = true, soloFranja = false, servicioFijo = false, forceContactOnly = false, preferredLocationId, restrictToPreferredLocation = false, hayContenidoDespues = false, onResenar }: ProfessionalScheduleProps) {
  // ¿Se buscó una zona? Con una zona en la búsqueda, todo lo que sale la cubre.
  const zonaBuscada = Boolean(searchedPlace?.cantonName?.trim() || searchedPlace?.provinceName?.trim());
  const t = useTranslations("schedule");
  const uiLocale = useLocale();
  // Owner 2026-11-26: contact buttons exactly as in production (WhatsApp and Llamar); «Reseñar» only inside Reseñas.
  // The directory-on chip variants below stay but are off.
  const directoryOn = false as boolean;
  const siteFeatures = useSiteFeatures();
  // Qué ubicación se está buscando, para poner delante los lugares que sirven.
  const searchParams = useSearchParams();
  const searchProvince = searchParams.get("provincia");
  const searchCanton = getCantonById(searchParams.get("canton") ?? "");
  const analyticsArea = { provinceId: PROVINCES.some(p => p.id === searchProvince) ? searchProvince : searchCanton?.provinceId ?? null, cantonId: searchCanton?.id ?? null };
  // When the pro acts on their OWN card we block the action with a friendly modal
  // instead of hiding the buttons (the card looks identical to a client's view).
  const [selfMsg, setSelfMsg] = useState<string | null>(null);

  function locTabLabel(label: string): string {
    return label
      // The stored name is always Spanish; in English the card says «Alajuela province».
      .replace(/^(?:Toda la )?provincia de\s+(.+)$/i, uiLocale === "en" ? "$1 province" : "Provincia de $1")
      .replace(/^All of (.+) province$/i, "$1 province")
      // Sin zona buscada, quien cubre todo el país dice «Atiende en todo el país».
      .replace(/^(Todo Costa Rica|All of Costa Rica)$/i, t("atiendeTodoElPais"));
  }
  // Street address for the detail line shown UNDER the location tabs. Only physical
  // workplaces have one — coverage zones (cov_*) / videoconsulta / general don't.
  function locAddress(id: string | null): string {
    if (!id || id === "general" || id === "videoconsulta" || id.startsWith("cov_")) return "";
    const place = professional.workplaces?.find((w) => w.id === id);
    return place?.receivesClients === false ? "" : sinCodigoDeMapa(place?.address);
  }
  /** The saved address was only a map code and its zone: no street to show, at most canton and province. */
  function locSinCalle(id: string | null): boolean {
    const guardada = professional.workplaces?.find((w) => w.id === id)?.address?.trim() ?? "";
    const legible = sinCodigoDeMapa(guardada);
    return legible !== guardada && soloNombraLaZona(legible, professional.cantonName, professional.provinceName, placeAddress);
  }
  // ── SERVICE LOCATIONS ── the pro's named WORKPLACES (plus videoconsulta), keyed
  // by id. `cov_*` is travel coverage, not a place, so it never becomes a row.
  const locationOptions = useMemo(() => {
    const map = new Map<string, string>(); // id -> label, insertion-ordered
    const videoLabel = t("videoconsulta");
    const normalizedVideoLabel = videoLabel.trim().toLocaleLowerCase();
    // Quien buscó «Atenas» y encuentra a alguien que cubre toda Alajuela debe
    // leer el lugar EXACTAMENTE como lo lee en quien tiene Atenas fijo —«Atenas,
    // Alajuela»—, no «Provincia de Alajuela» ni un rótulo aparte: la cobertura
    // es real y el lugar buscado es el que confirma que sí le sirve. Va primero
    // en la fila. Sin cantón buscado no se re-rotula nada: quien cubre el país
    // sigue diciendo «Todo Costa Rica».
    // Buscar UNA PROVINCIA entera es igual de concreto que buscar un cantón: quien
    // cubre Alajuela debe leerse «Alajuela», no «Toda la provincia de Alajuela».
    // El rótulo largo suena a promesa vaga al lado de quien dice «Atenas», y la
    // cobertura es exactamente la que se pidió: decirla con el nombre del lugar
    // buscado la pone en igualdad, sin exagerar nada.
    const lugarBuscado = searchedPlace?.cantonName
      ? [searchedPlace.cantonName, searchedPlace.provinceName].filter(Boolean).join(", ")
      : searchedPlace?.provinceName?.trim() || "";
    // ¿ESTÁ en la zona buscada? Un lugar suyo de UN cantón dentro de ella (el
    // cantón buscado, o cualquiera de la provincia buscada) o, si no, el cantón
    // de su perfil. Entonces la tarjeta dice ese lugar («Belén, Heredia») y no
    // la cobertura amplia, que solo se usa para quien no está en la zona.
    const enLaZona = (cantonId: string | undefined) => {
      if (!cantonId) return false;
      if (searchedPlace?.cantonId) return cantonId === searchedPlace.cantonId;
      return !!searchedPlace?.provinceId && getCantonById(cantonId)?.provinceId === searchedPlace.provinceId;
    };
    const normal = (texto: string | undefined) => normalizeText(texto ?? "").trim();
    const yaAtiendeElCanton = !!lugarBuscado && (professional.workplaces ?? []).some((w) => {
      const lugar = w as { cantonId?: string; level?: string; name?: string };
      return (enLaZona(lugar.cantonId) && (!lugar.level || lugar.level === "canton")) || (lugar.name?.trim() ?? "") === lugarBuscado;
    });
    // Sin lugar propio en la zona, pero su perfil dice que vive en ella.
    const perfilEnLaZona = !!lugarBuscado && !yaAtiendeElCanton && !!professional.cantonName?.trim() && (searchedPlace?.cantonName
      ? normal(professional.cantonName) === normal(searchedPlace.cantonName)
      : normal(professional.provinceName) === normal(searchedPlace?.provinceName));
    // Una sola regla, tres rótulos (decisión de Isaac, 13-nov-2026):
    //   está en la zona → su lugar · cubre la provincia → «Provincia de X» ·
    //   cubre el país → «Todo Costa Rica».
    // `video`: la cobertura es solo por videoconsulta y lleva esa marca; el resto
    // de la cobertura se lee solo con el nombre del lugar buscado, sin ícono.
    let cobertura: { id: string; lugar: string; pais: boolean; video?: boolean } | null = null;
    let fijo: string | null = null;
    let mismoEsLocal = false;
    const amplios = new Set<string>();
    const primero = new Map<string, string>();
    for (const w of professional.workplaces ?? []) {
      if (w.receivesClients === false && w.homeService === false) continue;
      const rawLabel = (w as { label?: unknown }).label;
      const label = w.name?.trim() || (typeof rawLabel === "string" ? rawLabel.trim() : "");
      const isVideoWorkplace = label.trim().toLocaleLowerCase() === normalizedVideoLabel || (w as { type?: unknown }).type === "video";
      if (isVideoWorkplace && !videoConsultApplies) continue;
      const id = isVideoWorkplace ? "videoconsulta" : (w.id || (professional.workplaces?.length === 1 ? "general" : ""));
      if (!id || !label) continue;
      const lugar = w as { level?: string; cantonId?: string; provinciaId?: string; name?: string; id?: string };
      const cubreLaProvinciaBuscada = !!lugarBuscado && cubreProvinciaEntera(lugar, label)
        && ((!!searchedPlace?.provinceId && lugar.provinciaId === searchedPlace.provinceId) || (!!searchedPlace?.provinceName && label.includes(searchedPlace.provinceName)));
      const cubreElPaisYBuscaronLugar = !!lugarBuscado && cubrePaisEntero(lugar, label);
      if (!isVideoWorkplace && !yaAtiendeElCanton && (cubreLaProvinciaBuscada || cubreElPaisYBuscaronLugar)) {
        // La provincia gana al país: es lo más puntual que calza.
        if (!cobertura || (cobertura.pais && !cubreElPaisYBuscaronLugar)) {
          cobertura = { id, pais: cubreElPaisYBuscaronLugar, lugar: rotuloDeCobertura(t, { lugarBuscado }) };
        }
        continue;
      }
      if (!isVideoWorkplace && (cubreProvinciaEntera(lugar, label) || cubrePaisEntero(lugar, label))) amplios.add(id);
      map.set(id, label);
    }
    if (lugarBuscado && !yaAtiendeElCanton && !cobertura && professional.coverage?.country) {
      // Solo la casilla «cubro todo Costa Rica», sin lugar guardado: si además
      // da videoconsulta, la cobertura es por video.
      cobertura = { id: "pais", pais: true, lugar: rotuloDeCobertura(t, { lugarBuscado }), video: videoConsultApplies && !!professional.videoconsulta };
    }
    // Sin lugar en la zona y sin cobertura, pero con videoconsulta: la tarjeta dice
    // el lugar buscado con la marca «Videoconsulta», no el local de otra zona.
    if (lugarBuscado && !yaAtiendeElCanton && !cobertura && !perfilEnLaZona && videoConsultApplies && professional.videoconsulta) {
      cobertura = { id: "videoconsulta", pais: false, lugar: lugarBuscado, video: true };
    }
    if (perfilEnLaZona && cobertura) {
      // Vive en la zona: es su lugar, sin marca.
      cobertura = { ...cobertura, video: false, lugar: searchedPlace?.cantonName ? lugarBuscado : [professional.cantonName, professional.provinceName].filter(Boolean).join(", ") };
    }
    if (cobertura) {
      // Si ese rótulo ya es uno de sus lugares, se usa ese: dos iguales parecerían un error.
      const mismo = Array.from(map.keys()).find((id) => normal(map.get(id)) === normal(cobertura!.lugar));
      fijo = mismo ?? cobertura.id;
      mismoEsLocal = !!mismo;
      primero.set(fijo, mismo ? map.get(mismo)! : cobertura.lugar);
    }
    // Con zona buscada, sus lugares DENTRO de ella van antes que los de fuera.
    if (lugarBuscado && !fijo) {
      const dentro = new Set((professional.workplaces ?? [])
        .filter((w) => enLaZona((w as { cantonId?: string }).cantonId) || (w.name?.trim() ?? "") === lugarBuscado)
        .map((w) => w.id));
      const ordenados = [...map].sort(([a], [b]) => Number(dentro.has(b)) - Number(dentro.has(a)));
      map.clear();
      for (const [id, label] of ordenados) map.set(id, label);
    }
    // Lo concreto delante, la cobertura amplia detrás: «Belén, Heredia +1»
    // dice más que «Todo Costa Rica +1», con o sin zona buscada.
    if (amplios.size) {
      const ordenados = [...map].sort(([a], [b]) => Number(amplios.has(a)) - Number(amplios.has(b)));
      map.clear();
      for (const [id, label] of ordenados) map.set(id, label);
    }
    for (const [id, label] of Array.from(map)) { if (!primero.has(id)) primero.set(id, label); }
    map.clear();
    for (const [id, label] of primero) map.set(id, label);
    const hasVideoOption = map.has("videoconsulta") || Array.from(map.values()).some((label) => label.trim().toLocaleLowerCase() === normalizedVideoLabel);
    if (videoConsultApplies && (professional.videoconsulta || professional.coverage?.country) && !hasVideoOption) {
      map.set("videoconsulta", videoLabel);
    }
    // `fijo`: el rótulo de la regla manda; ningún reordenamiento lo saca del frente.
    // `marca`: solo la lleva el lugar de la cobertura por videoconsulta.
    const marcaDelFijo = !mismoEsLocal && cobertura?.video ? ("videoconsulta" as const) : undefined;
    return Array.from(map, ([id, label]) => ({ id, label, fijo: id === fijo, marca: id === fijo ? marcaDelFijo : undefined }));
  }, [professional.cantonName, professional.provinceName, professional.coverage?.country, professional.workplaces, professional.videoconsulta, searchedPlace, t, videoConsultApplies]);

  const visibleLocationOptions = useMemo(() => {
    if ((forceContactOnly || restrictToPreferredLocation) && preferredLocationId) {
      const preferred = locationOptions.find((o) => o.id === preferredLocationId);
      if (preferred) return [preferred];
    }
    if (locationOptions.length <= 1) return locationOptions;
    // El lugar buscado va primero: es la razón por la que este perfil apareció.
    const rotuloBuscado = searchedPlace?.cantonName
      ? [searchedPlace.cantonName, searchedPlace.provinceName].filter(Boolean).join(", ")
      : null;
    return locationOptions
      .map((option, index) => ({ option, index, buscado: !!rotuloBuscado && option.label === rotuloBuscado }))
      .sort((a, b) => Number(b.buscado) - Number(a.buscado) || a.index - b.index)
      .map(({ option }) => option);
  }, [forceContactOnly, locationOptions, preferredLocationId, restrictToPreferredLocation, searchedPlace]);

  const effectiveId = visibleLocationOptions.length > 0
    ? (visibleLocationOptions.find((o) => preferredLocationId && o.id === preferredLocationId)?.id
      ?? visibleLocationOptions[0].id)
    : null;

  // ── LOCATION line (LEFT column, under the rating) — the main place, how many
  // more, and the selected place's street address. Always shown, so a card
  // always says WHERE they work; without named workplaces it falls back to the
  // province/cantón.
  const hasRealLoc = visibleLocationOptions.length > 0;
  const locTabs = hasRealLoc
    ? visibleLocationOptions
    : (placeFallback ? [{ id: "__fallback", label: placeFallback }] : []);
  // Los lugares que se muestran no pueden ser "los dos primeros de la lista":
  // si alguien busca en Cartago y el profesional atiende en San José, Heredia y
  // Cartago, la tarjeta enseñaba los dos que NO le sirven y escondía el bueno
  // detrás del "+2". Se ordenan poniendo delante los que coinciden con la
  // ubicación que se está buscando.
  const zonasBuscadas = useMemo(() => {
    const terminos: string[] = [];
    const ubicacion = searchParams?.get("ubicacion");
    if (ubicacion) terminos.push(ubicacion);
    const cantonId = searchParams?.get("canton");
    const provinciaId = searchParams?.get("provincia");
    for (const provincia of PROVINCES) {
      if (provinciaId && provincia.id === provinciaId) terminos.push(provincia.name);
      for (const canton of provincia.cantons) {
        if (cantonId && canton.id === cantonId) terminos.push(canton.name, provincia.name);
      }
    }
    return terminos.flatMap((termino) => normalizeText(termino).split(/[\s,]+/)).filter((parte) => parte.length >= 4);
  }, [searchParams]);

  const coincideConLaBusqueda = useMemo(() => {
    if (zonasBuscadas.length === 0) return () => false;
    return (option: { id: string; label: string }) => {
      if ((option as { fijo?: boolean }).fijo) return true;
      const texto = normalizeText(`${option.label} ${locAddress(option.id)}`);
      return zonasBuscadas.some((parte) => texto.includes(parte));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zonasBuscadas, professional.workplaces]);

  const locTabsOrdenados = useMemo(() => {
    // Ahora la fila muestra UNA zona: con dos ya importa cuál va primero.
    if (locTabs.length <= 1 || zonasBuscadas.length === 0) return locTabs;
    const cerca = locTabs.filter(coincideConLaBusqueda);
    if (cerca.length === 0) return locTabs;
    return [...cerca, ...locTabs.filter((option) => !cerca.some((c) => c.id === option.id))];
  }, [locTabs, zonasBuscadas, coincideConLaBusqueda]);

  const primaryLocationTabs = locTabsOrdenados;
  // La fila es una sola línea informativa —la zona principal y cuántas más
  // hay—; la lista completa vive en Información.
  const zonasRestantes = Math.max(0, primaryLocationTabs.length - 1);
  // Con una zona buscada, solo quien tiene un lugar en el mapa (local fijo con
  // coordenadas) lleva el ícono de ubicación. El resto —cubre la provincia o el
  // país, o solo videoconsulta— dice únicamente el nombre del lugar buscado; la
  // videoconsulta además lleva su marca.
  const principal = primaryLocationTabs[0] as { id: string; marca?: "videoconsulta" } | undefined;
  const idsConLocalEnMapa = new Set((professional.workplaces ?? [])
    .filter((w) => isFixedWorkplace(w) && w.receivesClients !== false)
    .map((w) => w.id));
  const sinIcono = zonaBuscada && !!principal && principal.id !== "__fallback" && !idsConLocalEnMapa.has(principal.id);
  const marcaPrincipal = zonaBuscada ? principal?.marca : undefined;
  const zonaPrincipalEsVideo = !sinIcono && (primaryLocationTabs[0]?.id === "videoconsulta"
    || (!hasRealLoc && videoConsultApplies && !!(professional.videoconsulta || professional.coverage?.country)));
  // Address under the tabs: follow the selected tab. If a workplace has no exact
  // address, show that tab label instead of falling back to another location from
  // the search result.
  const isVideoLocation = effectiveId === "videoconsulta";
  const workplaceAddr = hasRealLoc && effectiveId && !isVideoLocation ? locAddress(effectiveId) : "";
  const selectedLocationLabel = hasRealLoc && effectiveId && !isVideoLocation
    ? visibleLocationOptions.find((o) => o.id === effectiveId)?.label?.trim() ?? ""
    : "";
  const sinCalle = Boolean(workplaceAddr) && locSinCalle(effectiveId);
  const addressLineRaw = isVideoLocation
    ? ""
    : hasRealLoc
      ? ((sinCalle ? placeAddress : workplaceAddr) || selectedLocationLabel)
      : (placeAddress || "");
  // The tabs row already names the place: a "whole province" note or a repeat of
  // the selected tab adds nothing, so only REAL street addresses render below.
  const addressLine = /^(toda la provincia|all of )/i.test(addressLineRaw.trim()) || (selectedLocationLabel.trim() !== "" && addressLineRaw.trim() === selectedLocationLabel.trim())
    ? ""
    : addressLineRaw;
  const venueName = workplaceAddr && !sinCalle ? businessName.trim() : "";
  const locationControl = locTabs.length > 0 ? (
    <div
      // On a card nothing here is a control: the tap goes through to the card's own link (this line was a dead strip in
      // the middle of it). Only a real link or button inside (the price) keeps its tap.
      className={`relative z-30 w-full min-w-0 ${onVerZonas ? "" : "pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto"}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative">
        {/* UNA zona, no la lista entera. La lista completa —con sus direcciones
            y la videoconsulta— ya vive en Información, así que aquí estaba
            repetida: seis zonas gastaban tres renglones del sitio más caro de
            la ficha y empujaban los botones de contactar hacia abajo. Arriba
            queda lo justo para saber si sirve, y «+N zonas» lleva a la lista.
            En la tarjeta el precio va a la derecha; si no caben los dos, baja
            el precio a su propia línea y la zona se lee entera con su «+N». */}
          <div data-testid="professional-card-location-row" className={`flex min-w-0 items-center gap-x-3 gap-y-1.5 ${alLadoDeLaZona ? "flex-wrap" : ""}`}>
          <p className={`flex min-w-0 items-center gap-x-1.5 gap-y-1 text-[12px] font-semibold leading-5 text-[#6b7280] ${alLadoDeLaZona ? "max-w-full flex-auto flex-nowrap" : "flex-wrap"}`} aria-label={t("location")}>
            <span className="inline-flex min-w-0 items-center gap-1">
              {sinIcono ? null : zonaPrincipalEsVideo ? <Video className="h-3 w-3 shrink-0" /> : <MapPin className="h-3 w-3 shrink-0" />}
              <span className={alLadoDeLaZona ? "min-w-0 break-words" : "min-w-0"}>{locTabLabel(primaryLocationTabs[0].label)}</span>
            </span>
            {marcaPrincipal && (
              <span data-testid="professional-card-location-mark" data-mark={marcaPrincipal} className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium leading-5 text-[#6b7280] before:content-['·'] before:mr-1">
                <Video className="h-3 w-3 shrink-0" />
                {t("videoconsulta")}
              </span>
            )}
            {/* «+N zonas más» cuando dice algo.
                En la FICHA es un botón que abre Información con la lista entera.
                En una TARJETA de resultados depende de si se buscó una zona:
                  · con zona buscada, sobra — que la tarjeta aparezca ya
                    significa que la cubre, y el contador contesta algo que
                    nadie preguntó;
                  · sin zona buscada, hace falta — es lo único que avisa de que
                    este profesional trabaja en más sitios que el que se lee, y
                    tocar la tarjeta lleva a la lista completa. */}
            {zonasRestantes > 0 && (onVerZonas || !zonaBuscada) && (
              onVerZonas ? (
                <button
                  type="button"
                  onClick={onVerZonas}
                  aria-label={t("moreZones", { count: zonasRestantes })}
                  // La etiqueta lo saca de la regla de 44 px de alto mínimo de la
                  // app (globals.css): estiraba la fila entera y metía ~12 px de
                  // aire invisible arriba de la zona. El área de toque sigue
                  // grande con el ::after.
                  className="relative min-h-0 shrink-0 rounded-sm font-bold text-[#007fae] underline-offset-2 after:absolute after:-inset-3 after:content-[''] hover:underline"
                >
                  {t("moreZones", { count: zonasRestantes })}
                </button>
              ) : (
                // En la tarjeta basta «+5»: el ícono de ubicación ya dice de qué.
                <span className="shrink-0 font-bold text-[#52627a]" aria-label={t("moreZones", { count: zonasRestantes })}>+{zonasRestantes}</span>
              )
            )}
          </p>
          {alLadoDeLaZona}
          </div>
      </div>
      {/* mt-4: el mismo aire arriba de esta línea que el que hay entre la línea
          de arriba y el precio (con mt-1 quedaba pegada a la zona). */}
      {(addressLine || hayContenidoDespues) && <div className="mt-4 h-px w-full bg-[#e5e7eb]" aria-hidden />}
      {addressLine && (
        <p className="mt-1.5 text-[11px] leading-snug text-[#6b7280]">
          {venueName && <span className="font-semibold text-[#374151]">{venueName} · </span>}
          {addressLine}
        </p>
      )}
    </div>
  ) : null;

  // Self-action notice — rendered in every branch so the pro's own card shows the
  // same buttons as a client's but blocks the action with a friendly explanation.
  const selfModal = (
    <SelfActionModal open={!!selfMsg} onClose={() => setSelfMsg(null)} message={selfMsg ?? ""} />
  );

  // Direct-contact actions. WhatsApp shows whenever a number exists; "Llamar" only
  // when the pro enabled phone contact. Both are blocked on the pro's OWN card.
  // `stacked` = vertical (one above the other) — used for the PRIVATE case where
  // these are the only actions; otherwise they share ONE compact row so adding
  // "Llamar" above "Solicitar servicio" never adds a line.
  // Numbers are redacted for guests; the flags say whether the action exists.
  const showCall = professional.hasCallPhone ?? (!!professional.allowPhoneCall && !!(professional.callPhone || professional.whatsapp));

  const contactSource = stacked ? "profile" : "search";
  // Secundario del app: píldora blanca con borde. Con icono, como el resto de
  // los botones de contacto: «Llamar» sin él se leía como una etiqueta.
  // Dos altos, uno por sitio: en la tarjeta de /buscar el botón mide 44 px,
  // como el resto de la tarjeta; en la franja pegada al fondo del perfil mide
  // 48, exactamente lo que mide «Publicar» en Crear proyecto. La franja es la
  // misma pantalla en todas las secciones y tiene que medir lo mismo en todas.
  const secondaryContactBase = "w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white py-0 text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb] disabled:opacity-60";
  // Card only: from lg the button sits at the bottom right of the card at its own width (owner 2026-12-12, Yelp model).
  const secondaryContactClass = `h-11 text-[13px] font-bold ${secondaryContactBase} lg:h-9 lg:w-auto lg:px-4`;
  // En la franja el botón es el mismo que «Publicar» en Crear proyecto: 48 px
  // de alto y el rótulo a 16 px semibold. A 13 px la acción que trajo a la
  // persona se leía como una nota al pie.
  const secondaryContactBarClass = `h-12 text-base font-semibold ${secondaryContactBase}`;
  // Profile page uses the short label "Llamar"; /buscar keeps "Contáctanos por llamada".
  const renderCall = (className = secondaryContactClass, label = t("callShort")) => (
    <ContactButton
      method="phone"
      professionalId={professional.id}
      professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop}
      contextTitle={categoryName}
      categoryId={activeCategory ?? null}
      source={contactSource}
      isOwn={isOwn}
      onSelfAction={() => setSelfMsg(SELF_MSG.call)}
      className={className}
      label={label}
    />
  );
  const messageButtonBase = "w-full rounded-full py-0";
  const messageButtonClass = `h-11 text-[13px] font-bold ${messageButtonBase} lg:h-9 lg:w-auto lg:px-4`;
  const messageButtonBarClass = `h-12 text-base font-semibold ${messageButtonBase}`;
  // El verde lo pone la variante «whatsapp» del botón, igual que en el resto
  // del app: aquí solo va la medida de la tarjeta.
  const searchMessageButtonClass = messageButtonClass;
  // El rótulo «WhatsApp» lo pone el propio lanzador y es el mismo en todo el
  // app; aquí solo se le da la medida de la tarjeta.
  const whatsappDeLaTarjeta = (
    <DirectChatLauncher categoryId={activeCategory} searchArea={analyticsArea} professionalId={professional.id} professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop} contextTitle={categoryName} isOwn={isOwn} onSelfAction={() => setSelfMsg(SELF_MSG.whatsapp)} analyticsSource={stacked ? "profile" : "search"} className={searchMessageButtonClass} buttonLabel={directoryOn || showCall ? "WhatsApp" : t("whatsappLong")} />
  );
  const contactButtonsClassic = showCall ? (
    // Uno al lado del otro, con el rótulo corto (dueño, 22-dic-2026: tarjetas más bajas para que quepan más en pantalla).
    <div className="grid grid-cols-2 gap-2 lg:flex lg:justify-end">
      {whatsappDeLaTarjeta}
      {renderCall()}
    </div>
  ) : (
    whatsappDeLaTarjeta
  );
  // Directory on (test, owner 2026-11-26, like Google Maps): small chips with icon and word — WhatsApp (green, the main
  // contact), Llamar and Reseña — in one row that slides if it does not fit.
  const chip = "!h-8 !w-auto shrink-0 whitespace-nowrap !rounded-full !border-0 !bg-[#eaf7fd] !px-3 !text-[12.5px] !font-bold !text-[#0083b0] hover:!bg-[#d9f0fb]";
  const contactButtons = !directoryOn ? contactButtonsClassic : (
    <Carril className="scrollbar-none relative z-10 -mx-1 flex gap-1.5 overflow-x-auto overscroll-x-contain px-1 pb-0.5 [touch-action:pan-x_pan-y]" data-pro-card-actions="">
      <DirectChatLauncher categoryId={activeCategory} searchArea={analyticsArea} professionalId={professional.id} professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop} contextTitle={categoryName} isOwn={isOwn} onSelfAction={() => setSelfMsg(SELF_MSG.whatsapp)} analyticsSource="search" className={chip} buttonLabel="WhatsApp" />
      <Link href={`/profesionales/${professional.slug}#resenas`} prefetch={false} data-pro-card-review className={`${secondaryContactBase} ${chip}`}><Star className="h-3.5 w-3.5 shrink-0" aria-hidden />{t("reviewShort")}</Link>
      {showCall && renderCall(`${secondaryContactBase} ${chip}`)}
    </Carril>
  );

  // Perfil: agendar manda y ocupa su propia línea; debajo, escribir y llamar
  // comparten fila. El correo salió de aquí: repetía el mensaje y mandaba la
  // conversación fuera del app.
  // 2026-11-30 (Isaac): en el perfil, la acción principal es «Solicitar cotización» (las preguntas guiadas del servicio,
  // solo a este profesional). Escribir y llamar siguen debajo, como secundarias. Solo donde el directorio está
  // encendido (test), que es la misma condición con la que el servidor acepta la solicitud; producción, igual que hoy.
  // 2026-12-09: only for services that take requests (accepts-requests.ts, the single source of truth): a walk-in business
  // service keeps WhatsApp/Llamar as its contact.
  const servicioCandidato = siteFeatures.directorySections.length > 0 ? (activeCategory || professional.categoryId || "") : "";
  const servicioDeCotizacion = servicioCandidato && acceptsRequests(servicioCandidato) ? servicioCandidato : "";
  // The profile's services that take requests: with 2+, the form asks which one first (the profile's
  // «Pida precio y disponibilidad» card, which did that, was removed on 2026-12-10).
  const serviciosDeCotizacion = (professional.professions?.length ? professional.professions : professional.categoryId ? [professional.categoryId] : [])
    .filter((id, i, all): id is string => !!id && all.indexOf(id) === i && acceptsRequests(id))
    .map((id) => ({ id, label: getCategoryLabel(id, uiLocale) || id }));
  const solicitarCotizacion = servicioDeCotizacion ? (
    <SolicitarCotizacion
      professionalId={professional.id}
      professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop}
      saludo={nombreDeSaludo(professional.businessName || professional.fullName, Boolean(professional.businessName))}
      categoryId={servicioDeCotizacion}
      categoryName={categoryName || getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop}
      services={servicioFijo ? undefined : serviciosDeCotizacion}
      servicioBuscado={activeCategory}
      isOwn={isOwn}
      onSelfAction={() => setSelfMsg(SELF_MSG.whatsapp)}
      className={messageButtonBarClass}
      corto={showCall}
    />
  ) : null;
  // Search result card (owner 2026-12-10, same rule as the profile): where the service takes requests, «Solicitar
  // cotización» (it ends in WhatsApp or the app) and Llamar; elsewhere WhatsApp and Llamar as before.
  const enPausa = professional.contactPaused === true;
  const botonesDeTarjeta = enPausa ? <ContactPaused className="lg:min-h-9 lg:w-auto" /> : servicioDeCotizacion ? (
    <div className={`grid gap-2 lg:flex lg:justify-end ${showCall ? "grid-cols-2" : "grid-cols-1"}`} data-pro-card-quote>
      <SolicitarCotizacion
        professionalId={professional.id}
        professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop}
        saludo={nombreDeSaludo(professional.businessName || professional.fullName, Boolean(professional.businessName))}
        categoryId={servicioDeCotizacion}
        categoryName={categoryName || getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop}
        services={serviciosDeCotizacion}
        servicioBuscado={activeCategory}
        isOwn={isOwn}
        onSelfAction={() => setSelfMsg(SELF_MSG.whatsapp)}
        className={`${messageButtonClass} !min-h-11 !text-[13px] lg:!min-h-9`}
        corto={showCall}
      />
      {showCall && renderCall()}
    </div>
  ) : contactButtons;
  const chatLauncher = (
    <DirectChatLauncher
      categoryId={activeCategory}
      searchArea={analyticsArea}
      professionalId={professional.id}
      professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop}
      contextTitle={categoryName}
      isOwn={isOwn}
      onSelfAction={() => setSelfMsg(SELF_MSG.whatsapp)}
      analyticsSource="profile"
      tone={solicitarCotizacion ? "outline" : "primary"}
      className={messageButtonBarClass}
    />
  );
  const profileContactButtons = enPausa ? <ContactPaused className="min-h-12 text-[15px]" /> : (
    <>
      {/* «Ver disponibilidad» dejó de ser la acción principal: en toda la
          historia hubo CERO reservas y solo 2 profesionales de 289 publicaron
          horarios, mientras que por WhatsApp salieron 95 contactos en dos meses.
          Lo que la ficha ofrece ahora es contactar, por donde el profesional
          dijo que lo contacten. */}
      {/* Con agenda son tres acciones y las dos de contacto comparten fila; sin
          agenda solo hay dos y cada una ocupa su propio renglón, a lo ancho:
          media píldora para la única forma de contactar se leía como algo menor. */}
      {/* Las dos formas de contactar comparten renglón: escribir a la izquierda,
          llamar a la derecha. El botón mide lo mismo que «Publicar» en Crear
          proyecto —48 px de alto y el rótulo a 16— y lo único que cambia es que
          aquí hay dos acciones y cada una se lleva media franja. */}
      {/* 2026-12-10 (owner): always ONE row, one action left and one right: «Cotizar» + WhatsApp where the service
          takes requests (Llamar stays in the chips at the top of the profile), else WhatsApp + Llamar. */}
      {/* 2026-12-10 (owner, «¿no será mejor solo solicitar cotización?»): where the service takes requests, ONE way to write:
          «Solicitar cotización» (its questions, then WhatsApp or the app with the answers), with Llamar next to it; the form
          keeps a «Prefiero escribir directo por WhatsApp» link for a quick question. Elsewhere WhatsApp + Llamar. */}
      {showCall ? (
        <div className="grid grid-cols-2 gap-2" data-profile-bar-pair>
          {solicitarCotizacion ?? chatLauncher}
          {renderCall(secondaryContactBarClass)}
        </div>
      ) : (
        solicitarCotizacion ?? chatLauncher
      )}
    </>
  );


  // Directory on (owner 2026-11-26): the profile's sticky strip uses the same brand chips as the result card —
  // WhatsApp, Llamar, Reseñar — 40 px tall and sharing the row, instead of the two 48 px buttons.
  const barChip = "!min-h-11 min-w-0 flex-1 !rounded-full !border-0 !bg-[#eaf7fd] !px-3 !text-[13.5px] !font-bold !text-[#0083b0] hover:!bg-[#d9f0fb]";
  // 2026-11-26 redesign: WhatsApp is the solid brand pill (the action that converts); Llamar and Reseñar stay soft.
  const barChipPrimary = `${barChip} !bg-[#009FD9] !text-white hover:!bg-[#0089bb] [&_svg]:!text-white`;
  const profileChips = enPausa ? <ContactPaused /> : (
    <div className="flex w-full gap-2" data-pro-profile-actions>
      <DirectChatLauncher categoryId={activeCategory} searchArea={analyticsArea} professionalId={professional.id} professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop} contextTitle={categoryName} isOwn={isOwn} onSelfAction={() => setSelfMsg(SELF_MSG.whatsapp)} analyticsSource="profile" className={barChipPrimary} buttonLabel="WhatsApp" />
      {/* Two actions, left and right (owner 2026-12-10): Llamar when there is a phone, else Reseñar. */}
      {showCall ? renderCall(`${secondaryContactBase} ${barChip}`) : <button type="button" onClick={onResenar} data-pro-profile-review className={`${secondaryContactBase} ${barChip}`}><Star className="h-4 w-4 shrink-0" aria-hidden />{t("reviewShort")}</button>}
    </div>
  );
  // Compact strip: less padding than the 48 px-button strip, same safe area.
  const compactBar = "flex flex-col gap-2 max-sm:border-[#e5e9ee] max-sm:bg-white max-sm:px-4 max-sm:pt-2.5 max-sm:pb-[calc(env(safe-area-inset-bottom)+0.75rem)] max-sm:shadow-[0_-8px_24px_rgba(22,37,67,0.08)]";
  if (stacked && directoryOn) {
    return (
      <>
        <div className="flex flex-col gap-3">
          {locationControl}
          {PRO_UI_ENABLED && !enPausa ? <PublicReservations professional={professional.id} professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop} service={categoryName} isOwn={isOwn} pinned pinnedClass={compactBar} fallback={profileChips}/> : <AccionesAlPie className={compactBar}>{profileChips}</AccionesAlPie>}
        </div>
        {selfModal}
      </>
    );
  }

  if (stacked) {
    return (
      <>
        <div className="flex flex-col gap-3">
          {!soloFranja && locationControl}

          {/* En el teléfono, contactar vive en su propia franja pegada al
              fondo, igual que en Crear proyecto: la ficha es larga —servicios,
              reseñas, casos— y el botón que trajo a la persona quedaba a mitad
              de camino, arriba, y desaparecía apenas bajaba a leer. En
              computadora se queda donde estaba: ahí la columna de contacto ya
              está siempre a la vista. */}
          {/* Con agenda, la franja del teléfono es WhatsApp + «Agendar»; mientras se consulta y sin agenda, WhatsApp +
              Llamar, en la misma franja: no salta. En la tarjeta de computadora «Agendar» va debajo. */}
          {(() => {
            const strip = PRO_UI_ENABLED && !enPausa ? <PublicReservations professional={professional.id} professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop} service={categoryName} isOwn={isOwn} pinned={pinBar} fallback={profileContactButtons} companion={chatLauncher} bookClass={messageButtonBarClass}/> : <AccionesAlPie className="flex flex-col gap-2">{profileContactButtons}</AccionesAlPie>;
            // Always on screen (owner 2026-12-10): the strip no longer hides while the contact card is visible.
            return strip;
          })()}
        </div>
        {selfModal}
      </>
    );
  }

  return (
    <>
      {/* MOBILE (<lg) = SINGLE column: [info + location] then the contact buttons — unchanged. COMPUTERS (lg+, owner
          2026-12-12, Yelp's result card): the square photo on the LEFT (`desktopMedia`, only with real photos) and ONE
          column on its right: name, rating, location, the lines under it (`desktopAfterLocation`) and a bottom row with
          the service pills on the left and the action at its own size on the right. No vertical divider, no empty rail.
          The extra wrappers are plain flex columns with the same gap on phones, and the desktop-only slots are
          `hidden` there, so the phone card renders as before. */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
        {desktopMedia && <div className="hidden shrink-0 lg:block">{desktopMedia}</div>}
        <div className="flex min-w-0 flex-col gap-3 lg:flex-1 lg:gap-2">
          <div className="flex min-w-0 flex-col gap-2.5 lg:gap-1">
            {info}
            {locationControl}
            {desktopAfterLocation && <div className="hidden min-w-0 flex-col gap-1 lg:flex">{desktopAfterLocation}</div>}
          </div>
          <div className="relative z-10 flex min-w-0 flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2">
            {desktopFooterStart && <div className="hidden min-w-0 lg:flex">{desktopFooterStart}</div>}
            <div className="min-w-0 lg:ml-auto">
              {PRO_UI_ENABLED && !enPausa ? <PublicReservations professional={professional.id} professionalName={getProfessionalDisplayName(professional.fullName, professional.businessName).primaryDesktop} service={categoryName} isOwn={isOwn} fallback={botonesDeTarjeta}/> : botonesDeTarjeta}
            </div>
          </div>
        </div>
      </div>
      {selfModal}
    </>
  );
}
