"use client";
import { CandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { BotonDelAsistente } from "@/components/asistente/boton-de-cabecera";
import { LoadFailed } from "@/components/error/load-failed";
import {PRO_UI_ENABLED} from '@/lib/pro/enabled-client';
import { ProjectQuoteAction } from "./project-quote-action";
import { PromotionHistory } from "@/components/pro/promotion-history";
import { useSiteFeatures } from "@/components/site-features";
import { PHONE_DIRECTORY_HEADER } from "@/lib/directory/phone-header";
import { SectionBrand } from "@/components/layout/section-brand";
import { useMarketplaceFeed } from "@/hooks/use-marketplace-feed";
import { MarketplaceFeedFeedback } from "@/components/marketplace/feed-loading";
import { feedFacets, inCategory, type FeedPage } from "@/lib/marketplace/feed";
import { BOARD_COLUMNS, BoardFilters, BoardFiltersColumn, categoryGroup, dateGroup, zoneGroup } from "@/components/marketplace/board-filters";
import { conFiltroDeFecha } from "@/lib/marketplace/filtros-por-volumen";

import { InlineIdentityName } from "@/components/ui/inline-identity-name";

import { ProfilePhotoPreview } from "@/components/ui/profile-photo-preview";

import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { rutaProyecto } from "@/lib/marketplace-url";
import { formatPersonDisplayName } from "@/lib/display-name";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { createElement, useEffect, useMemo, useState, cloneElement } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { ArrowLeft, ClipboardList, Loader2, Menu, Phone, X } from "lucide-react";
import { createPortal } from "react-dom";
import { Link, useRouter } from "@/i18n/navigation";
import { HeaderAccountLink } from "@/components/landing/landing-navbar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { useNativeApp } from "@/hooks/use-native-app";
import { MarketplaceClearFilters, MarketplaceFilterChip, MarketplaceNavbarPortal, MarketplaceSearch } from "@/components/marketplace/marketplace-controls";
import { ScrollRail } from "@/components/ui/scroll-rail";
import { useHairlineOnScroll } from "@/components/util/use-hairline-on-scroll";
import { cn, getInitials } from "@/lib/utils";
import { VolverAPublicar } from "@/components/marketplace/volver-a-publicar";
import { safeMarketplaceReturnHref } from "@/lib/navigation/marketplace-return";
import { PanelEmptyState } from "@/components/ui/content-loading";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { marketplaceLocale } from "@/lib/marketplace-copy";
import { type ProyectoPublico } from "@/lib/proyectos";
import { VerificationInfo } from "@/components/ui/verification-info";
import { MenuProyecto } from "@/components/projects/menu-proyecto";
import { PublishProjectModal, proyectoParaEditar, type ProyectoParaEditar } from "@/components/projects/publish-project-modal";
import { AccionesAlPie } from "@/components/ui/acciones-al-pie";
import { SaveItemButton } from "@/components/saved/save-item-button";
import { CABECERA_BOTON, CABECERA_FILA, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { getCategoryGroupIcon } from "@/lib/data/category-group-visuals";
import { categoryIcon } from "@/lib/visuals/section-visuals";
import { CategoryIcon } from "@/lib/visuals/section-icon";
import { cuandoSePublico } from "@/lib/cuando-se-publico";
import { reemplazarDireccionSiCambia } from "@/lib/reemplazar-direccion";
import { SolicitudPropuestas, irAPropuesta } from "@/components/projects/solicitud-propuestas";
import { useVistaConPropuesta } from "@/lib/projects/propuestas-enviadas";
import { conBotonDePropuesta, type SolicitudVista } from "@/lib/projects/solicitud-view";

const COPY = {
  es: {
    titulo: "Solicitudes",
    // Cada tablero pregunta por lo suyo: aquí se buscan PROYECTOS, no
    // profesionales. «¿Qué servicio estás buscando?» es la frase de /buscar, y
    // repetida aquí parecía que la pantalla buscaba a quién contratar.
    buscar: "Buscar solicitud",
    abrirMenu: "Abrir menú",
    notificaciones: "Notificaciones",
    publicar: "Publicar una solicitud",
    // «Fecha», igual en los tres tableros. «Publicado» a secas se leía como
    // un estado —¿publicado o no?— y no como «cuándo se publicó».
    loQueNecesita: "Lo que necesita",
    fecha: "Fecha",
    cualquierFecha: "Cualquier fecha",
    hoy: "Últimas 24 horas",
    semana: "Última semana",
    mes: "Último mes",
    misProyectos: "Mis solicitudes",
    administrar: "Administrar solicitud",
    editar: "Editar",
    administrarCorto: "Administrar",
    ubicacion: "Ubicación",
    volver: "Volver a solicitudes",
    ficha: "Solicitud",
    escribir: "WhatsApp",
    enviarPropuesta: "Enviar propuesta",
    cambiarPropuesta: "Cambiar propuesta",
    algoMas: "Algo más",
    llamar: "Llamar",
    publicado: "Publicado por",
    vacio: "Todavía no hay solicitudes",
    vacioSub: "Las nuevas solicitudes aparecerán aquí. Solicitudes es para pedir un servicio; si busca contratar personal, publique un empleo en Empleos.",
    sinResultados: "No encontramos solicitudes",
    sinResultadosSub: "Pruebe otra búsqueda o cambie los filtros.",
    verTodos: "Ver todas las solicitudes",
    sinContacto: "Este cliente no dejó un WhatsApp.",
    noPublicado: "Esta solicitud ya no recibe mensajes.",
    falloEditar: "No pudimos cargar su solicitud. Intente de nuevo en un momento.",
    fallo: "No pudimos abrir WhatsApp. Intente de nuevo en un momento.",
    necesitaCuenta: "Entre con su cuenta profesional para escribirle por WhatsApp o llamarle.",
    ingresar: "Ingresar",
    crearCuenta: "Crear cuenta profesional",
    cerrar: "Cerrar",
    pideCuentaTitulo: "Contacte a este cliente",
    // La llamada solo existe si el cliente la habilitó al publicar.
    necesitaCuentaConLlamada: "Entre con su cuenta profesional para escribirle por WhatsApp o llamarle.",
    necesitaCuentaSoloWhatsapp: "Entre con su cuenta profesional para escribirle por WhatsApp.",
    esTuyo: "Esta solicitud es suya.",
    todoElPais: "Todo Costa Rica",
    cuenta: (n: number) => `${n} ${n === 1 ? "solicitud" : "solicitudes"}`,
    publicarCorto: "Publicar solicitud",
    servicio: "Servicio",
    todosLosServicios: "Todos los servicios",
    zona: "Zona",
    nuevas: "Nuevas",
  },
  en: {
    titulo: "Requests",
    buscar: "Search requests",
    abrirMenu: "Open menu",
    notificaciones: "Notifications",
    publicar: "Post a request",
    loQueNecesita: "What they need",
    fecha: "Date posted",
    cualquierFecha: "Any date",
    hoy: "Past 24 hours",
    semana: "Past week",
    mes: "Past month",
    misProyectos: "My requests",
    administrar: "Manage request",
    editar: "Edit",
    administrarCorto: "Manage",
    ubicacion: "Location",
    volver: "Back to requests",
    ficha: "Request",
    escribir: "WhatsApp",
    enviarPropuesta: "Send proposal",
    cambiarPropuesta: "Change proposal",
    algoMas: "Anything else",
    llamar: "Call",
    publicado: "Posted by",
    vacio: "There are no requests yet",
    vacioSub: "New requests will appear here. Requests are for asking for a service; to hire staff, post a job under Jobs.",
    sinResultados: "No requests found",
    sinResultadosSub: "Try another search or change the filters.",
    verTodos: "View all requests",
    sinContacto: "This client did not leave a WhatsApp number.",
    noPublicado: "This request is no longer taking messages.",
    falloEditar: "We could not load your request. Try again in a moment.",
    fallo: "We could not open WhatsApp. Try again in a moment.",
    necesitaCuenta: "Sign in with your professional account to message or call them.",
    ingresar: "Sign in",
    crearCuenta: "Create a professional account",
    cerrar: "Close",
    pideCuentaTitulo: "Contact this client",
    necesitaCuentaConLlamada: "Sign in with your professional account to message or call them.",
    necesitaCuentaSoloWhatsapp: "Sign in with your professional account to message them on WhatsApp.",
    esTuyo: "This request is yours.",
    todoElPais: "All Costa Rica",
    cuenta: (n: number) => `${n} ${n === 1 ? "request" : "requests"}`,
    publicarCorto: "Post a request",
    servicio: "Service",
    todosLosServicios: "All services",
    zona: "Area",
    nuevas: "New",
  },
} as const;

/** Escribirle al cliente. El número no está en la página: se pide al tocar, y
 *  la ruta exige cuenta profesional (ver /api/contact/project-lead). */
// solicitud: lo que ve el profesional en la ficha. Si ya envió su propuesta el botón dice «Cambiar propuesta»; elegida, no
// elegida o cerrada la solicitud ya no hay formulario al que bajar, y el botón sobra.
// (2026-12-01, revisión visual: seguía diciendo «Enviar propuesta» encima de «Su propuesta»).
function BotonEscribir({ proyecto, className = "", solicitud = null }: { proyecto: ProyectoPublico; className?: string; solicitud?: SolicitudVista | null }) {
  const locale = marketplaceLocale(useLocale());
  const copy = COPY[locale];
  const [cargando, setCargando] = useState(false);
  // El aviso del app, no el del navegador: `window.alert` sale con la letra y
  // los botones del sistema, en el idioma del sistema, y encima bloquea la
  // página. Aquí se está contactando a alguien: es el peor momento para eso.
  const { dialogNode, showMessage } = useAppDialog();
  const routerContacto = useRouter();
  const [pideCuenta, setPideCuenta] = useState(false);
  const irA = (ruta: string) => { setPideCuenta(false); routerContacto.push(`${ruta}?redirect=${encodeURIComponent(window.location.pathname)}`); };
  // SIN SESIÓN: SU PROPIA VENTANA (3-oct-2026). Con el aviso genérico decía
  // «WhatsApp» y solo «Entendido»: no era de proyectos y no tenía salida útil.
  // Ícono de Proyectos, para qué hace falta la cuenta, entrar o crear la
  // cuenta profesional, y la X para salir. Al entrar vuelve a este proyecto.
  const ventanaCuenta = pideCuenta && typeof document !== "undefined" ? createPortal(
    <div className="fixed inset-0 z-[1400] flex items-center justify-center bg-[#071426]/45 px-5" role="dialog" aria-modal="true" aria-labelledby="pide-cuenta-titulo" onClick={() => setPideCuenta(false)}><CandadoDeFondo />
      <div className="relative w-full max-w-sm rounded-[28px] bg-white px-6 pb-6 pt-8 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => setPideCuenta(false)} aria-label={copy.cerrar} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full text-[#526277] hover:bg-[#f1f5f9]">
          <X className="h-5 w-5" />
        </button>
        <span className="ccr-caja-icono mx-auto grid h-16 w-16 place-items-center rounded-full"><ClipboardList className="h-8 w-8" strokeWidth={1.6} /></span>
        <h2 id="pide-cuenta-titulo" className="mt-4 text-xl font-extrabold text-[#162543]">{copy.pideCuentaTitulo}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-[#526277]">{proyecto.allow_phone_contact ? copy.necesitaCuentaConLlamada : copy.necesitaCuentaSoloWhatsapp}</p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          {/* Blanco con borde: el mismo estilo que «Registrarme» del menú (teléfono y PC). */}
          <button type="button" onClick={() => irA("/registro/profesional")} className="min-h-12 min-w-0 rounded-full border border-[#d6dde5] bg-white px-3 py-2 text-[15px] font-bold leading-tight text-[#162543] hover:bg-[#f8fafc]">{copy.crearCuenta}</button>
          <button type="button" onClick={() => irA("/login")} className="min-h-12 min-w-0 rounded-full bg-[#009FD9] px-3 py-2 text-[15px] font-bold leading-tight text-white hover:bg-[#0089bb]">{copy.ingresar}</button>
        </div>
      </div>
    </div>,
    document.body,
  ) : null;

  async function abrir(canal: "whatsapp" | "llamada" = "whatsapp") {
    setCargando(true);
    try {
      const res = await fetch("/api/contact/project-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: proyecto.id, channel: canal }),
      });
      const payload = (await res.json().catch(() => ({}))) as { href?: string; tel?: string; code?: string; error?: string; unavailable?: boolean; metaConversion?: import("@/lib/analytics/growth-contract").MetaConversion | null };
      // El servidor dice POR QUÉ, no solo que no. Antes cualquier fallo caía en
      // «este cliente no dejó un WhatsApp» —hasta cuando el proyecto sí tenía
      // teléfono y lo que pasaba era otra cosa—, así que el aviso mentía y el
      // dueño del proyecto quedaba señalado sin motivo.
      // SIN SESIÓN, EL AVISO LLEVA A ENTRAR (3-oct-2026): antes solo decía
      // «Entendido» y el profesional que quería escribir se quedaba sin camino.
      // Al entrar vuelve a este mismo proyecto.
      if (res.status === 401) { setPideCuenta(true); return; }
      const aviso = payload.unavailable && payload.error ? payload.error
        : res.status === 403 ? copy.necesitaCuenta
        : res.status === 409 ? copy.esTuyo
        : payload.code === "sin_whatsapp" ? copy.sinContacto
        : payload.code === "no_publicado" ? copy.noPublicado
        : !res.ok || !payload.href ? copy.fallo
        : null;
      if (aviso) { await showMessage({ title: copy.escribir, description: aviso }); return; }
      trackMetaConversion(payload.metaConversion);
      if (canal === "llamada" && payload.tel) { window.location.href = payload.tel; return; }
      window.open(payload.href, "_blank", "noopener,noreferrer");
    } finally {
      setCargando(false);
    }
  }

  // SOLICITUD CON PROPUESTAS (migración 650): no se pide el WhatsApp del cliente, se le manda una propuesta. En la
  // ficha el botón abre la ventana por pasos; en la lista abre la ficha con esa ventana.
  if (proyecto.contact_mode === "proposals") {
    if (solicitud && !conBotonDePropuesta(solicitud)) return null;
    return (
      <button
        type="button"
        data-enviar-propuesta
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!irAPropuesta()) routerContacto.push(`${rutaProyecto(proyecto)}?propuesta=1`); }}
        className={cn("inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-4 text-base font-semibold text-white transition hover:bg-[#0089bb]", className)}
      >
        <span className="break-words">{solicitud?.own && solicitud.own.status !== "withdrawn" ? copy.cambiarPropuesta : copy.enviarPropuesta}</span>
      </button>
    );
  }
  if (!proyecto.allow_direct_contact) return null;
  // El mismo acomodo que la ficha del profesional: las dos formas de contactar
  // COMPARTEN RENGLÓN —escribir a la izquierda, llamar a la derecha—, cada una
  // con media franja. Cuando solo hay una, ocupa el ancho completo: media
  // píldora para la única forma de contactar se lee como algo menor.
  const botonEscribir = (
    <button
      type="button"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); void abrir(); }}
      disabled={cargando}
      // 48 px de alto: el botón vive en la franja del fondo y ahí mide lo
      // mismo que «Publicar» en Crear proyecto.
      className={cn("inline-flex min-h-12 w-full items-center justify-center gap-1.5 ccr-boton-whatsapp rounded-full px-4 text-base font-semibold text-white transition disabled:opacity-60", !proyecto.allow_phone_contact && className)}
    >
      {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppLogo />}
      {copy.escribir}
    </button>
  );
  return (
    <>
    {/* SOLO SI QUIEN PUBLICÓ LO AUTORIZÓ. No se puede saber si un número está
        en WhatsApp —Meta no lo expone—, así que cuando no lo está el proyecto
        queda sin forma de contacto. Esto lo resuelve, pero por proyecto y con
        permiso: que a alguien le llamen es decisión suya. Hoy se enciende a
        mano desde el panel; si resulta que hace falta seguido, se agrega la
        casilla al formulario de publicar. */}
    {proyecto.allow_phone_contact ? (
      <div className={cn("grid grid-cols-2 gap-2", className)}>
        {botonEscribir}
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); void abrir("llamada"); }}
          disabled={cargando}
          className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-4 text-base font-semibold text-[#162543] transition hover:border-[#b9c8d6] hover:bg-[#f6f9fb] disabled:opacity-60"
        >
          <Phone className="h-4 w-4" />
          {copy.llamar}
        </button>
      </div>
    ) : botonEscribir}
    {dialogNode}
    {ventanaCuenta}
    </>
  );
}

/**
 * La foto de quien publica, en la misma caja redonda que el logo del empleador
 * en Empleos. Muchas veces es la foto de su perfil profesional, porque la
 * cuenta es la misma. Sin foto van sus iniciales —no el ícono del rubro: es una
 * persona, no una categoría—, y sin nombre queda el ícono del rubro como antes.
 */
function FotoDeQuienPublica({ proyecto, grande = false }: { proyecto: ProyectoPublico; grande?: boolean }) {
  const medida = grande ? "h-14 w-14" : "h-11 w-11 sm:h-12 sm:w-12";
  if (proyecto.client_avatar_url) {
    return (
      <ProfilePhotoPreview src={proyecto.client_avatar_url} name={proyecto.client_name} className={medida} />
    );
  }
  // Las mismas iniciales que en Mensajes y reseñas: nombre y primer apellido.
  const letras = getInitials(proyecto.client_name.trim().replace(/\s+/g, " "));
  if (letras) {
    return (
      <span aria-hidden className={cn("ccr-caja-icono grid shrink-0 place-items-center rounded-full font-extrabold", medida, grande ? "text-lg" : "text-base")}>
        {letras}
      </span>
    );
  }
  const Icono = proyecto.category_id ? categoryIcon(proyecto.category_id) : getCategoryGroupIcon(null);
  return (
    <span aria-hidden className={cn("ccr-caja-icono grid shrink-0 place-items-center rounded-full", medida)}>
      {createElement(Icono,{className:grande?"h-6 w-6":"h-5 w-5",strokeWidth:1.8})}
    </span>
  );
}

/** «Plomería: una fuga» already names the service: repeating it under the title says it twice. */
function tituloDiceServicio(proyecto: ProyectoPublico): boolean {
  const servicio = (proyecto.category_name ?? "").trim().toLocaleLowerCase("es");
  return !!servicio && proyecto.title.trim().toLocaleLowerCase("es").startsWith(servicio);
}

/** Lo que se guarda de una solicitud, para pintarla en Favoritos sin ir a buscarla. */
function retrato(proyecto: ProyectoPublico) {
  return {
    title: proyecto.title,
    location_label: proyecto.location_label,
    employer_name: proyecto.client_name,
  };
}

// La tarjeta de la lista es un RESUMEN, como en Empleos y Promociones: qué
// necesitan, de qué servicio, dónde y cuándo se pidió. La descripción, escribir
// y guardar viven dentro, en la ficha — la tarjeta de un empleo tampoco cuenta
// la vacante entera, y con el texto puesto cada tarjeta medía distinto según lo
// que escribió quien publicó.
//
// Antes cada tarjeta traía la descripción larga y sus dos botones, así que el
// tablero era una pared de botones verdes y un proyecto con mucho texto se
// comía la pantalla entero. Y escribirle a alguien por WhatsApp no es un gesto
// que uno quiera ofrecer sobre algo que apenas se ojeó: cuesta un mensaje y la
// primera impresión. Se decide adentro, con el proyecto leído.
function Tarjeta({ proyecto, en, ahora, elegida = false, alLadoDesde = 1024, onElegir }: { proyecto: ProyectoPublico; en: boolean; ahora: number; elegida?: boolean; /** Ancho desde el que la ficha se ve al lado; por debajo, la fila abre su página. */ alLadoDesde?: number; onElegir?: () => void }) {
  const copy = COPY[en ? "en" : "es"];
  return (
    <article data-marketplace-row="proyectos"
      // En computadora la ficha se abre AL LADO, como en Empleos y
      // Promociones: la tarjeta la elige sin salir de la lista. En el teléfono
      // no hay lado, así que sigue abriendo su pantalla.
      onClick={(e) => {
        if (!onElegir || !window.matchMedia(`(min-width: ${alLadoDesde}px)`).matches) return;
        e.preventDefault();
        onElegir();
      }}
      aria-current={elegida ? "true" : undefined}
      // 2026-12-10 (owner: «como Empleos»): the same row as JobRow in jobs-board.tsx, line for line. Same padding,
      // height, gaps, title size and blue, the name as the second line (Empleos puts the employer there), then where
      // and when, then the answers where Empleos puts the workplace. On computers, where and service share a line and
      // the date goes right, in grey, like the salary line of a job.
      className={cn(
        "relative overflow-hidden border-b border-[#e5e7eb] bg-white px-3 py-3 transition sm:max-lg:last:border-b-0 hover:bg-[#f8fafc] sm:px-4 lg:min-h-0",
        elegida && "lg:bg-[#eef9fd] lg:shadow-[inset_4px_0_0_#162543]",
      )}
    >
      {/* El título en azul de enlace, igual que en Empleos: es lo único que
          dice «esto se abre». En azul marino la fila se leía como un dato más y
          nada invitaba a tocarla. */}
      {/* 2026-12-10: el ícono del servicio (el mismo de toda la app) en vez de la cara de quien publica: en una lista de
          solicitudes se busca primero QUÉ se pide. El nombre sigue abajo, con su verificación. */}
      <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
        <CategoryIcon id={proyecto.category_id ?? ""} size="lg" className="sm:h-12 sm:w-12" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-extrabold leading-tight text-[#005eaa] [overflow-wrap:anywhere] lg:text-base"><Link href={rutaProyecto(proyecto)} className="after:absolute after:inset-0">{proyecto.title}</Link></h2>
          <InlineIdentityName className="mt-0.5 text-sm font-semibold text-[#101d35]" name={formatPersonDisplayName(proyecto.client_name || "", "mobile")} badge={proyecto.client_verified ? <VerificationInfo audience="client" /> : null} />
          {/* TELÉFONO: dónde y cuándo, como la línea de un empleo. */}
          <p className="mt-0.5 break-words text-sm text-[#52627a] lg:hidden">
            {proyecto.location_label || copy.todoElPais}
            {cuandoSePublico(proyecto.created_at, en, ahora) && <>
              <span aria-hidden="true" className="mx-1.5 text-[#9aa8b8]">&middot;</span>
              {cuandoSePublico(proyecto.created_at, en, ahora)}
            </>}
          </p>
          {/* COMPUTADORA: dónde y de qué servicio (si el título no lo dice ya) en una línea; la fecha va a la derecha. */}
          <div className="mt-0.5 hidden items-baseline justify-between gap-3 lg:flex">
            <span className="min-w-0 break-words text-[13px] text-[#52627a]">
              {proyecto.location_label || copy.todoElPais}
              {!tituloDiceServicio(proyecto) && proyecto.category_name && <>
                <span aria-hidden="true" className="mx-1.5 text-[#9aa8b8]">&middot;</span>
                {proyecto.category_name}
              </>}
            </span>
            <span className="shrink-0 text-xs text-[#8794a7]">{cuandoSePublico(proyecto.created_at, en, ahora)}</span>
          </div>
          {/* Lo que respondió al publicar («Casa», «Esta semana»): se ve de qué se trata sin abrir. */}
          {proyecto.answer_chips && proyecto.answer_chips.length > 0 && (
            <ul data-solicitud-respuestas className="mt-1 flex flex-wrap gap-1.5">
              {proyecto.answer_chips.map((valor) => (
                <li key={valor} className="break-words rounded-full bg-[#f1f4f7] px-2.5 py-0.5 text-xs font-medium text-[#60708a]">{valor}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

export function ProjectsBoard({
  proyectos: initialProjects,
  initialFeed,
  loadFailed = false,
  currentUserId,
  detalle = null,
  volverA = null,
  misProyectos = [],
  solicitud: solicitudDelServidor = null,
}: {
  proyectos: ProyectoPublico[];
  initialFeed?: FeedPage<ProyectoPublico>;
  /** The server could not read the list: say so instead of «Todavía no hay solicitudes». */
  loadFailed?: boolean;
  currentUserId: string | null;
  detalle?: ProyectoPublico | null;
  /** Dirección de regreso que trajo la ficha (`?from=`), validada antes de usarse. */
  volverA?: string | null;
  /** Los que publicó quien mira: su ficha no ofrece escribirse ni guardarse. */
  misProyectos?: string[];
  /** Solicitud con propuestas (650): respuestas, fotos y propuestas, resueltas en el servidor. */
  solicitud?: SolicitudVista | null;
}) {
  const solicitud = useVistaConPropuesta(solicitudDelServidor);
  // Directory on (test), phones: brand ▾ and this screen's search share the first row, like the home header.
  const siteFeatures = useSiteFeatures();
  const dirHeader = PHONE_DIRECTORY_HEADER && siteFeatures.directorySections.length > 0;
  const locale = marketplaceLocale(useLocale());
  const en = locale === "en";
  const copy = COPY[locale];
  const nativeApp = useNativeApp();
  // Se puede llegar con la búsqueda puesta en la dirección, como en Empleos y
  // Promociones: un enlace a /solicitudes?q=fontaneria tiene que abrir ya
  // filtrado, si no el enlace miente.
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get("q")?.trim() ?? "");
  const [lugar, setLugar] = useState(() => searchParams.get("location")?.trim() ?? "");
  // Con el directorio encendido (test): un solo botón «Filtros», y solo cuando ya hay suficientes solicitudes.
  const filtrosEnHoja = siteFeatures.directorySections.length > 0;
  const [categoria, setCategoria] = useState(() => filtrosEnHoja ? searchParams.get("categoria")?.trim() || "all" : "all");
  const [publicado, setPublicado] = useState(() => {
    const valor = searchParams.get("published") ?? "";
    return filtrosEnHoja && ["1", "7", "30"].includes(valor) ? valor : "all";
  });
  // La misma línea de arriba que Empleos y Promociones: aparece al bajar, no
  // desde el primer momento. Proyectos la traía siempre puesta y de otro gris,
  // así que la misma barra se veía distinta según la sección.
  const { cabeceraRef, conLinea } = useHairlineOnScroll();
  // Lo escrito también SALE a la dirección, como en Empleos y Promociones: sin
  // esto una búsqueda de proyectos no se podía compartir ni recargar —la
  // dirección se quedaba en /solicitudes aunque hubiera filtros puestos—. Con un
  // respiro de 300 ms para no reescribir la barra en cada tecla.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const q = query.trim();
      if (q) params.set("q", q); else params.delete("q");
      const donde = lugar.trim();
      if (donde) params.set("location", donde); else params.delete("location");
      if (filtrosEnHoja) {
        if (categoria !== "all") params.set("categoria", categoria); else params.delete("categoria");
        if (publicado !== "all") params.set("published", publicado); else params.delete("published");
      }
      const cadena = params.toString();
      reemplazarDireccionSiCambia(`${window.location.pathname}${cadena ? `?${cadena}` : ""}`);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, lugar, categoria, publicado, filtrosEnHoja]);
  // La ficha que se ve a la derecha en computadora. Llegando por
  // /solicitudes/[id] es esa; si no, la primera de la lista.
  const [elegidoId, setElegidoId] = useState<string | null>(detalle?.id ?? null);
  // Editar el proyecto propio, igual que en Empleos y Promociones: el mismo
  // formulario de publicar, con lo escrito puesto.
  const [editando, setEditando] = useState<ProyectoParaEditar | null>(null);
  const router = useRouter();
  // De una solicitud guiada, sus respuestas y sus fotos vienen con la ficha que se abrió; de otra de la lista, se piden.
  const [abriendoEdicion, setAbriendoEdicion] = useState(false);
  const { dialogNode: avisoDeEdicion, showMessage: avisarEdicion } = useAppDialog();
  async function editar(p: ProyectoPublico) {
    if (p.contact_mode !== "proposals") { setEditando(proyectoParaEditar(p)); return; }
    if (solicitud?.projectId === p.id && solicitud.editable) {
      setEditando({ ...proyectoParaEditar({ ...p, contact_mode: null }), guiada: { respuestas: solicitud.editable.answers, fotos: solicitud.photos, servicioFijo: solicitud.editable.fixedService } });
      return;
    }
    setAbriendoEdicion(true);
    try {
      const res = await fetch("/api/projects?role=client", { cache: "no-store" });
      const fila = res.ok ? ((await res.json()).projects as Parameters<typeof proyectoParaEditar>[0][] | undefined)?.find((x) => x.id === p.id) : null;
      if (fila) setEditando(proyectoParaEditar(fila)); else await avisarEdicion({ title: copy.editar, description: copy.falloEditar });
    } catch { await avisarEdicion({ title: copy.editar, description: copy.falloEditar }); } finally { setAbriendoEdicion(false); }
  }
  function elegir(id: string) {
    setElegidoId(id);
    // La dirección sigue a la ficha, para que se pueda compartir o recargar.
    const base = window.location.pathname.replace(/\/solicitudes(?:\/[^/]*)?$/, "/solicitudes");
    window.history.replaceState(null, "", `${base}/${id}${window.location.search}`);
  }

  // Reuse the server feed clock on the first render: a minute boundary
  // between SSR and hydration must not change the initial text.
  const [ahora, setAhora] = useState(() => Date.parse(initialFeed?.asOf ?? "") || 0);
  useEffect(() => { queueMicrotask(() => setAhora(Date.now())); }, []);
  const feed=useMarketplaceFeed("proyectos",detalle?undefined:initialFeed,{q:query,location:lugar,published:publicado,categoria},locale);
  const proyectos=useMemo(()=>feed.enabled?feed.items??[]:initialProjects,[feed.enabled,feed.items,initialProjects]);
  const resultTotal=feed.enabled?feed.total:undefined;
  const catalogueSize=feed.enabled?feed.catalogTotal:proyectos.length;
  // Los servicios que de verdad hay en el tablero, no el catálogo entero: se
  // ofrecen como sugerencias del buscador, que es donde se escribe el servicio.
  const serviciosSugeridos = useMemo(() => {
    if(feed.enabled)return feed.suggestions;
    const vistos = new Set<string>();
    for (const proyecto of proyectos) if (proyecto.category_name) vistos.add(proyecto.category_name);
    return [...vistos].sort((a, b) => a.localeCompare(b, "es"));
  }, [proyectos,feed.enabled,feed.suggestions]);

  // UN filtro, no cuatro: de un proyecto solo se sabe el servicio, la zona y
  // cuándo se publicó, y los dos primeros ya son el buscador. La fecha es lo
  // único que no se puede escribir —y lo que más le importa a quien busca
  // trabajo: un pedido de hoy vale más que uno de hace un mes—. Inventar más
  // filtros sería poner controles que no tienen qué filtrar.
  const filtrados = useMemo(() => {
    if(feed.enabled)return proyectos;
    const termino = query.trim().toLowerCase();
    const zona = lugar.trim().toLowerCase();
    return proyectos.filter((p) => {
      if (publicado !== "all" && ahora > 0 && ahora - new Date(p.created_at).getTime() > Number(publicado) * 86_400_000) return false;
      // Sin zona escrita, un proyecto «Todo Costa Rica» entra en cualquier
      // búsqueda: no tiene lugar contra el cual comparar.
      if (zona && !(p.location_label ?? "").toLowerCase().includes(zona)) return false;
      if (!inCategory(p.category_id, categoria)) return false;
      if (!termino) return true;
      return `${p.title} ${p.description} ${p.category_name ?? ""} ${p.location_label ?? ""}`.toLowerCase().includes(termino);
    });
  }, [ahora, categoria, lugar, proyectos, publicado, query,feed.enabled]);
  const lugaresSugeridos = useMemo(
    () => feed.enabled?feed.locations:[...new Set(proyectos.map((p) => p.location_label?.trim()).filter((v): v is string => Boolean(v)))],
    [proyectos,feed.enabled,feed.locations],
  );


  const buscador = (
    <MarketplaceSearch
      value={query}
      onChange={setQuery}
      placeholder={copy.buscar}
      suggestions={serviciosSugeridos}
      recentStorageKey="ccr-project-search-recents"
      visitSurface="proyectos"
      // La misma pareja que en /buscar: servicio y ubicación, nada más. Los
      // chips de servicio debajo preguntaban lo mismo por segunda vez.
      secondary={{
        value: lugar,
        onChange: setLugar,
        placeholder: copy.ubicacion,
        ariaLabel: copy.ubicacion,
        suggestions: lugaresSugeridos,
        icon: "location",
        clearLabel: en ? "Clear location" : "Limpiar ubicación",
      }}
    />
  );

  // Mismo trato que en Empleos y Promociones: la acción de publicar es una
  // pastilla compacta al lado de «Mis proyectos», no un bloque azul a lo ancho.
  // Quien entra aquí viene a LEER lo que la gente necesita; publicar es la
  // acción del otro lado del mostrador.
  const acciones = (
    // Dos columnas solo cuando hay dos botones: sin sesión queda uno solo, y en
    // una rejilla de dos se quedaba a media pantalla mientras que en Empleos y
    // Promociones ocupa todo el ancho.
    <div className={currentUserId ? "grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center [&>*]:w-full sm:[&>*]:w-auto" : "flex w-full sm:w-auto [&>*]:w-full sm:[&>*]:w-auto"}>
      {currentUserId && (
        <Link
          href="/dashboard/profesional?tab=sent_projects"
          data-solicitudes-mias
          className="inline-flex min-h-9 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-3 text-center text-[13px] font-bold text-[#162543] transition hover:border-[#b9c8d6] hover:bg-[#f6f9fb] lg:h-11 lg:whitespace-nowrap lg:px-5 lg:text-sm"
        >
          {copy.misProyectos}
        </Link>
      )}
      <Link
        // `desde` viaja para que la flecha de atrás devuelva AQUÍ y no deje a
        // la persona dentro del panel, en una lista que no fue a buscar.
        href="/publicar-solicitud?desde=proyectos" prefetch={false}
        data-solicitudes-publicar
        className="inline-flex min-h-9 items-center justify-center rounded-full bg-[#009fd9] px-3 text-center text-[13px] font-bold text-white transition hover:bg-[#008fc3] lg:h-11 lg:whitespace-nowrap lg:px-6 lg:text-sm"
      >
        {copy.publicar}
      </Link>
    </div>
  );

  // 2026-12-10 (owner: «como Empleos»): the same header as Empleos on phones and computers. On phones, pinned at the top:
  // the search, ONE sliding row of filter chips and the two buttons («Mis solicitudes» and «Publicar una solicitud»),
  // in Empleos' order and with its classes (jobs-board.tsx, renderFilters / renderActions). The same chips sit next to
  // the title on computers. The count only shows when something was searched or filtered, like Empleos.
  // (Esa fila de pastillas es la de producción; con el directorio encendido la reemplaza la hoja de abajo.)
  const hayFiltro = !!(query.trim() || lugar.trim() || publicado !== "all" || categoria !== "all");
  const servicioElegido = serviciosSugeridos.includes(query.trim()) ? query.trim() : "all";
  const zonas = useMemo(
    () => [...new Set(lugaresSugeridos.map((l) => l.split(",").at(-1)?.trim() ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")),
    [lugaresSugeridos],
  );
  const zonaElegida = zonas.includes(lugar.trim()) ? lugar.trim() : "all";
  const filtros = (
    <>
      {serviciosSugeridos.length > 0 && (
        <MarketplaceFilterChip
          label={copy.servicio}
          value={servicioElegido}
          onChange={(v) => setQuery(v === "all" ? "" : v)}
          options={[["all", copy.todosLosServicios], ...serviciosSugeridos.map((v) => [v, v] as [string, string])]}
        />
      )}
      {zonas.length > 0 && (
        <MarketplaceFilterChip
          label={copy.zona}
          value={zonaElegida}
          onChange={(v) => setLugar(v === "all" ? "" : v)}
          options={[["all", copy.todoElPais], ...zonas.map((v) => [v, v] as [string, string])]}
        />
      )}
      {/* A toggle, drawn with the exact trigger of MarketplaceFilterChip so it reads as one more chip. */}
      <button
        type="button"
        data-solicitudes-nuevas
        aria-pressed={publicado === "7"}
        onClick={() => setPublicado((v) => (v === "7" ? "all" : "7"))}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[13px] font-bold sm:gap-1.5 sm:px-3.5",
          publicado === "7" ? "border-[#009fd9] bg-[#eaf7fc] text-[#007fae]" : "border-[#cbd7e2] bg-white text-[#24344d]",
        )}
      >
        {copy.nuevas}
      </button>
    </>
  );
  const facets = filtrosEnHoja ? (feed.enabled ? feed.facets : feedFacets("proyectos", proyectos, { q: query, location: lugar, published: publicado, categoria })) : undefined;
  // 2026-12-16 (dueño: «Solicitudes no tiene filtros»): sin mínimo de solicitudes. 2026-12-22: cada grupo ofrece solo lo que
  // tiene solicitudes y cambia la lista (opcionesUtiles). Zona escribe el mismo «location» que la «Ubicación» de producción; la Fecha sigue la regla de producción (desde 30, conFiltroDeFecha).
  const grupos = filtrosEnHoja
    ? [
        ...categoryGroup(facets, categoria, setCategoria, locale),
        ...zoneGroup(facets, lugar, setLugar, locale),
        ...dateGroup({ show: conFiltroDeFecha(catalogueSize), facets, title: copy.fecha, value: publicado, onChange: setPublicado, labels: [copy.cualquierFecha, copy.hoy, copy.semana, copy.mes] }),
      ]
    : [];
  // The place written in the search is not a filter, and clearing keeps it (owner 2026-12-27; same rule as the professionals and the businesses).
  const filtrosActivos = (categoria !== "all" ? 1 : 0) + (publicado !== "all" ? 1 : 0);
  const quitarFiltros = filtrosActivos > 0 ? () => { setCategoria("all"); setPublicado("all"); } : undefined;
  // Computadora: los mismos grupos en la columna izquierda de las búsquedas, sin botón (dueño, 22-dic-2026).
  const columna = !detalle && grupos.length > 0;
  const hoja = grupos.length > 0 ? (
    <BoardFilters
      kind="requests"
      groups={grupos}
      activeCount={filtrosActivos}
      total={feed.loading ? undefined : resultTotal ?? filtrados.length}
      onClear={quitarFiltros}
    />
  ) : null;
  const limpiarFiltros = (
    <MarketplaceClearFilters
      conSeparador
      activos={filtrosEnHoja ? filtrosActivos : [servicioElegido !== "all", zonaElegida !== "all", publicado !== "all"].filter(Boolean).length}
      onClear={() => {
        if (filtrosEnHoja) { setCategoria("all"); setPublicado("all"); return; }
        if (servicioElegido !== "all") setQuery("");
        if (zonaElegida !== "all") setLugar("");
        setPublicado("all");
      }}
    />
  );

  return (
    // El MISMO lienzo que Empleos y Promociones. Proyectos se quedaba con el
    // gris del cuerpo y las tres pantallas hermanas tenían dos fondos distintos.
    // En el teléfono el lienzo es BLANCO, el mismo blanco de la lista: con el
    // gris debajo, al terminar las tarjetas quedaba una franja gris suelta
    // entre la última y el pie —un fondo que solo se ve donde no hay nada—. En
    // pantalla grande el gris sí hace falta: ahí la lista es una tarjeta que
    // flota y necesita algo detrás.
    // Con dirección propia (/solicitudes/[id]) la pantalla es una PÁGINA que se
    // desplaza sobre gris, como la de un empleo o una promoción; sin ella es un
    // tablero de alto fijo con la lista y la ficha lado a lado.
    <main className={cn(
      "min-h-[calc(100vh-72px)] bg-white text-[#162543] sm:bg-white",
      detalle
        ? "lg:bg-white"
        // El tablero no desplaza la página: se desplaza la lista, como en
        // Empleos y Promociones (regla data-ccr-tablero-fijo en layout.tsx).
        : "ccr-tablero-fijo lg:flex lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:flex-col lg:overflow-hidden lg:bg-white",
    )}>
      <section
        ref={cabeceraRef}
        className={cn(
          "ccr-cabecera-pegada ccr-tope-seguro ccr-marketplace-sticky sticky top-0 z-20 border-b bg-white transition-colors duration-200 lg:hidden",
          conLinea ? "border-[#e5e7eb]" : "border-transparent",
        )}
      >
        {/* Dentro de una ficha la barra es la de una ficha, igual que en Empleos
            y Promociones: flecha para volver, el nombre de la pantalla y, a la
            derecha, guardar. «Volver a proyectos» era un enlace suelto dentro
            del contenido, que es donde nadie busca cómo salir. */}
        {detalle ? (
          <div className={CABECERA_FILA_FICHA}>
            <Link
              // Desde el panel, la flecha devuelve a la lista exacta de donde
              // se vino (pestaña y etapa); sin origen, al tablero.
              href={safeMarketplaceReturnHref(volverA, "/solicitudes")}
              data-native-back="project-detail"
              aria-label={copy.volver}
              className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}
            >
              <ArrowLeft className={CABECERA_GLIFO} />
            </Link>
            <h1 className={CABECERA_TITULO}>{copy.ficha}</h1>
            {/* Guardar y compartir juntos dentro del «...», igual que en
                Empleos y Promociones. Abajo queda solo lo que contacta. */}
            <MenuProyecto
              grande
              className="absolute right-3"
              proyectoId={detalle.id}
              titulo={detalle.title}
              guardar={misProyectos.includes(detalle.id) ? undefined : { snapshot: retrato(detalle), userId: currentUserId }}
              clienteNombre={detalle.client_name}
              esPropio={misProyectos.includes(detalle.id)}
            />
          </div>
        ) : (
        <div className={CABECERA_FILA}>
          <BotonDelAsistente className="order-last" />
          <button data-ccr-menu-burger=""
            type="button"
            onClick={() => window.dispatchEvent(new Event("ccr:open-mobile-menu"))}
            aria-label={copy.abrirMenu}
            className={cn(CABECERA_BOTON, "-ml-2.5")}
          >
            <Menu className="h-5 w-5" strokeWidth={2.5} />
          </button>
          <SectionBrand title={copy.titulo} compact={dirHeader} />
          {dirHeader && <div data-section-header-search className="min-w-0 flex-1">{buscador}</div>}
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {/* Sin sesión va la cuenta; la campana queda para quien ya entró. */}
            {currentUserId ? <NotificationBell scope="all" /> : !nativeApp && <HeaderAccountLink />}
          </div>
        </div>
        )}
        {!detalle && (
          <>
            {/* 2026-12-10 (owner): pinned like Empleos: search, one sliding row of chips, then the two buttons. */}
            {!dirHeader && <div className="flex items-center gap-2 px-4 pb-3"><div className="min-w-0 flex-1">{buscador}</div>{filtrosEnHoja && hoja && <div data-solicitudes-filtros>{cloneElement(hoja, { compact: true })}</div>}</div>}
            {filtrosEnHoja
              ? dirHeader && hoja && <div data-solicitudes-filtros className="px-4 pb-3">{hoja}</div>
              : <div data-solicitudes-filtros>
                  <ScrollRail className="ccr-chip-row flex gap-1 px-4 pb-3 sm:gap-1.5">{filtros}</ScrollRail>
                </div>}
            <div data-solicitudes-encabezado className="px-4 pb-3">{acciones}</div>
          </>
        )}
      </section>

      <MarketplaceNavbarPortal>
        <section className="hidden h-full bg-transparent lg:block">
          <div className="flex h-full w-full items-center py-2"><div className="w-full">{buscador}</div></div>
        </section>
      </MarketplaceNavbarPortal>

      <div className={cn("relative z-30 hidden shrink-0 border-b border-[#e5e7eb] bg-white", !detalle && "lg:block")}>
        <div className={cn("mx-auto flex items-center justify-between gap-4 py-2.5", columna ? BOARD_COLUMNS.width : "max-w-7xl px-6")}>
                      {/* SIN RAYA ENTRE EL TÍTULO Y LOS FILTROS. Separaba dos cosas que
                no compiten: el nombre de la sección es texto y los filtros son
                pastillas con contorno, así que ya se distinguen solos. Era
                además la única raya vertical del app —todo lo demás separa en
                horizontal o con aire— y el aire que ya hay basta. */}
<div className="flex shrink-0 items-baseline gap-2 pr-4">
            {/* El nombre de la pantalla, a la vista: antes era solo para lectores
                de pantalla y la barra arrancaba en frío con los filtros —quien
                llegaba de Google no sabía en qué sección estaba—.
                EL CONTEO SOLO CUANDO DICE ALGO: «cuántos quedaron» tras buscar o
                filtrar. Sin filtros es el inventario entero, un dato que no le
                sirve a nadie y que le compite al título; en el teléfono ya se
                hacía así y en computadora no. Y la raya divisoria solo si hay
                filtros al otro lado: sin ellos separaba el título de la nada. */}
            <div><h1 className={CABECERA_TITULO}>{copy.titulo}</h1></div>
            {hayFiltro && filtrados.length > 0 && (
              <span className="text-[13px] font-semibold text-[#68778d]">
                {copy.cuenta(resultTotal??filtrados.length)}{lugar.trim() ? ` · ${lugar.trim()}` : ""}
                {!columna && limpiarFiltros}
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 overflow-visible">{!filtrosEnHoja && filtros}</div>
          <div className="flex shrink-0 gap-2">{acciones}</div>
        </div>
      </div>

      {(() => {
        const elegido = (elegidoId ? filtrados.find((p) => p.id === elegidoId) ?? (detalle?.id === elegidoId ? detalle : null) : null) ?? filtrados[0] ?? null;
        // En el teléfono: con /solicitudes/[id] se ve SOLO la ficha; si no, solo
        // la lista. En computadora, las dos a la vez.
        const fichaEnMovil = !!detalle;
        const ficha = fichaEnMovil ? detalle : elegido;
        return (
          // El MISMO armado que Empleos y Promociones en computadora: fondo
          // blanco, la lista y la ficha pegadas a la barra de filtros, y un solo
          // borde donde se juntan. Antes Proyectos era una tarjeta angosta
          // flotando sobre gris, y la ficha se abría en otra pantalla.
          <div className={cn(
            "mx-auto w-full px-0 py-0 sm:max-w-[46rem] sm:px-6 sm:py-5",
            !columna && "lg:px-6",
            // Las MISMAS medidas que la página de un empleo: 6xl de ancho y la
            // ficha centrada en 760 px con su tarjeta de 320 al lado.
            detalle ? "lg:max-w-6xl lg:pb-8 lg:pt-8" : cn("ccr-tablero-cuerpo lg:min-h-0 lg:flex-1 lg:py-0", columna ? BOARD_COLUMNS.body : "lg:max-w-7xl"),
          )}>
            {columna && <BoardFiltersColumn groups={grupos} activeCount={filtrosActivos} onClear={quitarFiltros} />}
            {/* La salida, arriba y a la izquierda, con la misma forma que en
                Empleos y Promociones. */}
            {/* En computadora no hay flecha de volver: la del navegador ya
                está y hace lo mismo. Ver la nota de la ficha de una promoción. */}
            <div className={cn(
              "ccr-panel-tablero sm:overflow-hidden sm:rounded-[22px] sm:border sm:border-[#e5e7eb] sm:bg-white sm:shadow-[0_12px_34px_-28px_rgba(15,23,42,0.55)]",
              detalle
                // `ccr-ficha-pagina`: las rayas verticales del tablero las pone
                // una regla del documento (layout.tsx), que le gana a
                // `lg:border-0`. En una PÁGINA de ficha no hay dos columnas que
                // separar, y esa raya quedaba suelta a la derecha de la tarjeta,
                // bajando por el gris hasta el final.
                // FLEX CON UTILIDADES NORMALES, no una rejilla con valor
                // arbitrario: `lg:grid-cols-[minmax(0,1fr)_320px]` depende de
                // que Tailwind genere esa clase, y donde no la generó quedaba
                // `lg:grid` con UNA columna y las dos tarjetas salían apiladas.
                ? "ccr-ficha-pagina lg:flex lg:items-start lg:gap-5 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none"
                : "lg:h-full",
              // UNA DIRECCIÓN PROPIA ABRE UNA PÁGINA PROPIA, como en Empleos y
              // Promociones: /solicitudes/[id] muestra SOLO el proyecto, también
              // en computadora. Con la lista al lado, «Ver proyecto» desde el
              // panel devolvía al tablero con algo seleccionado, no a la ficha.
              !detalle && "ccr-tablero-marco",
              columna && BOARD_COLUMNS.frame,
              !detalle && (filtrados.length > 0 || feed.loading) && (columna ? BOARD_COLUMNS.grid : "lg:grid lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]"),
              fichaEnMovil && "max-sm:overflow-visible max-sm:border-0 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none",
            )}>
              <section className={cn(
                "ccr-marketplace-card-list ccr-lista-tablero min-w-0 bg-white lg:h-full lg:overflow-y-auto",
                (filtrados.length > 0 || feed.loading) && "ccr-lista-tablero",
                columna && BOARD_COLUMNS.list,
                detalle && "hidden",
              )}>
                {/* Con cero, el vacío ya lo dice. Igual que Empleos: el conteo solo tras buscar o filtrar. */}
                {hayFiltro && filtrados.length > 0 && (
                  <div className="border-b border-[#e5e7eb] px-4 py-3 lg:hidden">
                    <p className="font-bold">{copy.cuenta(resultTotal ?? filtrados.length)}{limpiarFiltros}</p>
                    {lugar.trim() && <p className="text-xs text-[#68778d]">{lugar.trim()}</p>}
                  </div>
                )}
                {loadFailed ? (
                  <LoadFailed className="min-h-full" />
                ) : filtrados.length === 0 && !feed.loading && !feed.error ? (
                  // El MISMO vacío que Empleos y Promociones: plano, mismo
                  // texto y una salida. Este decía «Probá otra búsqueda» —el
                  // único en voseo del app— y no ofrecía cómo volver.
                  // En computadora la lista ocupa el alto entero de la pantalla:
                  // con el vacío midiendo sus 20rem de siempre, el aviso quedaba
                  // arriba de una losa blanca enorme y parecía que la página se
                  // había cortado. Ocupando el alto disponible se centra, que es
                  // lo que hace que un vacío se lea como una respuesta y no como
                  // un error de dibujo.
                  <PanelEmptyState
                    className="min-h-full"
                    plano
                    icon={ClipboardList}
                    title={catalogueSize === 0 ? copy.vacio : copy.sinResultados}
                    description={catalogueSize === 0 ? copy.vacioSub : copy.sinResultadosSub}
                    action={catalogueSize === 0 ? (
                      <Link href="/publicar-solicitud?desde=proyectos" prefetch={false} className="inline-flex items-center justify-center rounded-full bg-[#009fd9] px-5 text-sm font-bold text-white transition hover:bg-[#008fc3]">
                        {copy.publicarCorto}
                      </Link>
                    ) : catalogueSize > 0 ? (
                      <button
                        type="button"
                        onClick={() => { setQuery(""); setLugar(""); setPublicado("all"); setCategoria("all"); }}
                        className="inline-flex items-center justify-center rounded-full border border-[#b9d9e8] bg-white px-5 text-sm font-bold text-[#007fae] transition hover:bg-[#f1f9fc]"
                      >
                        {copy.verTodos}
                      </button>
                    ) : undefined}
                  />
                ) : (
                  <div className="ccr-lista-viva" data-results-updating={feed.updating||undefined} aria-busy={feed.updating||undefined} inert={feed.updating}>
                    {filtrados.map((proyecto) => (
                      <Tarjeta key={proyecto.id} proyecto={proyecto} en={en} ahora={ahora} elegida={elegido?.id === proyecto.id} alLadoDesde={columna ? 1280 : 1024} onElegir={() => elegir(proyecto.id)} />
                    ))}
                    <MarketplaceFeedFeedback feed={feed}/>
                  </div>
                )}
              </section>
              {ficha && (
                <section className={cn(
                  "min-w-0",
                  !fichaEnMovil && (columna ? "max-xl:hidden" : "max-lg:hidden"),
                  detalle
                    ? "lg:min-w-0 lg:flex-1"
                    : cn("lg:h-full lg:overflow-y-auto lg:bg-white", filtrados.length === 0 && "lg:col-span-2"),
                )}>
                  {/* Sin la lista al lado, la ficha no se estira a lo ancho de
                      la pantalla: el ancho de lectura se queda, como en la
                      página de un empleo. */}
                  <div className={cn("mx-auto w-full px-0 pt-0 sm:px-6 sm:pb-10", detalle ? "lg:max-w-none lg:px-0 lg:pb-0" : "lg:max-w-none lg:p-0")}>
                    <article className={cn(
                      "relative bg-white px-5 pt-6 max-sm:pb-6 sm:p-7",
                      // Flat on its own page, like the phone and the profiles (parity audit 2026-12-11: no box beside the
                      // contact card); only the card on the right keeps its border.
                      detalle && "lg:px-0 lg:pt-0",
                    )}>
                      {/* En computadora no hay barra de ficha: guardar y compartir
                          van en la esquina, a la altura del título, como en Empleos. */}
                      {/* El mismo encabezado que la ficha de un empleo: ícono, título,
                          de qué es, y dónde y cuándo. «Publicado por…» es un dato
                          del encabezado; al pie, con su propia línea, era un
                          renglón huérfano debajo de la descripción. */}
                      <div className="flex items-start gap-4">
                        <FotoDeQuienPublica proyecto={ficha} grande />
                        <div className="min-w-0 flex-1">
                          {/* Quién publica va PRIMERO y, al final de esa misma
                              línea, el «···» con compartir adentro —el orden de
                              LinkedIn—. El título va debajo, a todo el ancho. */}
                          <div className="flex min-w-0 items-center gap-2">
                            {/* Arriba, quien publica —nombre completo y foto—,
                                igual que el empleador en Empleos y el
                                profesional en Promociones. Con solo el nombre de
                                pila la línea no decía nada; con el nombre
                                entero y la cara, el profesional sabe a quién le
                                va a contestar. */}
                            {/* `flex-1`: el nombre se queda con el espacio libre
                                en vez de que se lo lleve un separador vacío. Con
                                un `<span className="flex-1" />` al lado, el hueco
                                crecía y el nombre se recortaba primero: «Mateo
                                Herrera Solís» salía como «Mateo…» teniendo medio
                                renglón de sobra. */}
                            {/* El check verifica a quien publica, no el proyecto. */}
                            <div data-verification-owner className="flex min-w-0 flex-1 items-center gap-1">
                              <InlineIdentityName className="font-semibold text-[#52627a]" name={formatPersonDisplayName(ficha.client_name || "")} badge={ficha.client_verified ? <VerificationInfo audience="client" /> : null} />
                            </div>
                            {/* SIN MARCA «Tu proyecto» EN LA FICHA. La tarjeta
                                de acciones ya lo dice más fuerte que una
                                etiqueta: donde en una ajena dice «WhatsApp» y
                                «Guardar», en la propia dice «Administrar». Es
                                exactamente como se sabe en Empleos y en
                                Promociones, que no llevan marca en ninguna
                                parte. Era lo único que hacía distinta a esta
                                sección. */}
                            <MenuProyecto grande className="-my-2.5 -mr-2 hidden shrink-0 lg:block" proyectoId={ficha.id} titulo={ficha.title} guardar={misProyectos.includes(ficha.id) ? undefined : { snapshot: retrato(ficha), userId: currentUserId }} clienteNombre={ficha.client_name} esPropio={misProyectos.includes(ficha.id)} />
                          </div>
                          <h2 className="mt-0.5 text-2xl font-extrabold leading-tight text-[#162543] [overflow-wrap:anywhere]">{ficha.title}</h2>
                          {/* El rubro se toca y filtra: «ver más de esto» sin
                              escribirlo. Un chip aparte preguntaba lo mismo que
                              el buscador, que ya sugiere los rubros del tablero. */}
                          {ficha.category_name && !tituloDiceServicio(ficha) && (
                            <button type="button" onClick={() => setQuery(ficha.category_name ?? "")} className="mt-1 inline-flex font-semibold text-[#008fc3] hover:underline">
                              {ficha.category_name}
                            </button>
                          )}
                          {/* Where and when, once, right under the title (2026-12-10: was a grid of uppercase labels
                              that also repeated the service). */}
                          <p data-solicitud-donde-cuando className="mt-1 break-words text-sm text-[#52627a]">
                            {ficha.location_label || copy.todoElPais}
                            {cuandoSePublico(ficha.created_at, en, ahora) && <>
                              <span aria-hidden="true" className="mx-1.5 text-[#9aa8b8]">&middot;</span>
                              {cuandoSePublico(ficha.created_at, en, ahora)}
                            </>}
                          </p>
                        </div>
                      </div>
                      {/* COMPUTADORA: las acciones van justo debajo del título, en una
                          fila que se queda pegada arriba del panel al bajar por la
                          descripción. Antes estaban al final de la ficha y el «···»
                          flotaba solo en la esquina. */}
                      <div className={cn("sticky top-0 z-10 -mx-7 mt-4 hidden items-center gap-2 border-b border-[#eef2f6] bg-white px-7 py-3", !detalle && "lg:flex")}>
                        {misProyectos.includes(ficha.id) ? (
                          <Link
                            href={`/dashboard/profesional?tab=sent_projects&project=${ficha.id}`}
                            className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#b9d9e8] px-6 text-base font-semibold text-[#007fae] transition hover:bg-[#f1f9fc]"
                          >
                            {copy.administrar}
                          </Link>
                        ) : (
                          <>
                            <BotonEscribir proyecto={ficha} className="w-auto min-w-[9.5rem] px-6" solicitud={solicitud?.projectId === ficha.id ? solicitud : null} />
                            <SaveItemButton grande className="w-auto px-6" itemType="project" itemId={ficha.id} snapshot={retrato(ficha)} userId={currentUserId} />
                          </>
                        )}
                      </div>
                      {/* Los datos en rejilla de etiqueta y valor, la misma de la
                          ficha de un empleo. Aquí el servicio, la zona y la fecha
                          iban sueltos bajo el título y la ficha se quedaba sin el
                          bloque de datos que sí tienen empleos y promociones. */}
                      {/* UNA LÍNEA, NO DOS. La fila de acciones ya cierra con
                          su línea; si el bloque de datos abría con otra, quedaban
                          dos rayas separadas por 24 px de nada —y de dos grises
                          distintos—. De 1024 px en adelante, donde esa fila
                          existe, los datos arrancan bajo su línea. En el
                          teléfono no hay fila de acciones, así que ahí el bloque
                          sí pone la suya. Es la misma regla que ya usaba la
                          ficha de un empleo. */}
                      {/* Cerrada (por inactividad, cancelada o finalizada): solo
                          su dueño llega aquí, y la reactiva sin ir al panel. */}
                      {misProyectos.includes(ficha.id) && (ficha.status === "cancelled" || ficha.status === "completed") && (
                        <VolverAPublicar tipo="proyecto" id={ficha.id} className="mt-5" />
                      )}
                      {(() => {
                        const vista = solicitud && solicitud.projectId === ficha.id ? solicitud : null;
                        return vista ? <SolicitudPropuestas vista={vista} parte="detalles" /> : null;
                      })()}
                      {(!(solicitud && solicitud.projectId === ficha.id) || ficha.description.trim()) && <h3 className="mt-7 text-lg font-bold text-[#162543]">{solicitud && solicitud.projectId === ficha.id ? copy.algoMas : copy.loQueNecesita}</h3>}
                      {/* El texto no llega al borde de la tarjeta. A 892 px la línea
                          medía 110 caracteres y el ojo se pierde al saltar de
                          renglón; LinkedIn e Indeed usan entre 90 y 100. La
                          tarjeta se queda grande y el párrafo se lee. */}
                      <p className="ccr-justificado mt-3 whitespace-pre-line break-words text-sm leading-7 text-[#43536b] [overflow-wrap:anywhere]">{ficha.description}</p>
                      {solicitud && solicitud.projectId === ficha.id && <SolicitudPropuestas vista={solicitud} parte="propuestas" />}
                      {ficha.allow_direct_contact&&ficha.contact_mode!=="proposals"&&!misProyectos.includes(ficha.id)&&<ProjectQuoteAction projectId={ficha.id}/>}
                      {PRO_UI_ENABLED && misProyectos.includes(ficha.id) && <PromotionHistory key={ficha.id} contentType="project" contentId={ficha.id}/>}
                      {/* TELÉFONO: lo que contacta, en la franja de abajo; guardar
                          y compartir viven en el «···» de la barra de arriba. */}
                      {/* En la franja de abajo va lo que se hace con esta
                          ficha: escribirle a quien la publicó o, si es suya,
                          administrarla. */}
                      {(misProyectos.includes(ficha.id) || ficha.contact_mode !== "proposals" || solicitud?.projectId !== ficha.id || conBotonDePropuesta(solicitud)) && <AccionesAlPie className="mt-4 sm:max-w-xs lg:hidden">
                        {misProyectos.includes(ficha.id) ? (
                          <Link
                            href={`/dashboard/profesional?tab=sent_projects&project=${ficha.id}`}
                            className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-[#b9d9e8] px-5 text-base font-semibold text-[#007fae] transition hover:bg-[#f1f9fc]"
                          >
                            {copy.administrar}
                          </Link>
                        ) : (
                          <BotonEscribir proyecto={ficha} solicitud={solicitud?.projectId === ficha.id ? solicitud : null} />
                        )}
                      </AccionesAlPie>}
                    </article>
                  </div>
                </section>
              )}
              {/* LA MISMA TARJETA QUE EN PROMOCIONES Y EMPLEOS: el dato que
                  define la publicación arriba, quién la puso, y debajo lo que
                  se hace con ella. En un proyecto el dato que define no es un
                  precio —no lo tiene— sino el servicio que se pide. */}
              {detalle && ficha && (
                <aside className="hidden h-fit w-80 shrink-0 rounded-lg border border-[#e5e7eb] bg-white p-5 lg:sticky lg:top-6 lg:block">
                  {/* UNA SOLA LÍNEA EN LA TARJETA, la que separa los DATOS de
                      la ACCIÓN. Quién publicó es un dato más, igual que el
                      servicio de arriba: la raya entre los dos partía el bloque
                      de datos en dos por nada. Empleos ya tenía una sola. */}
                  <p className="text-sm text-[#43536b]">
                    {copy.publicado} <span className="font-bold text-[#162543]">{formatPersonDisplayName(ficha.client_name)}</span>
                  </p>
                  <div className="mt-4 flex flex-col gap-2 border-t border-[#eef2f6] pt-4">
                    {misProyectos.includes(ficha.id) ? (
                      // Dos acciones, una a cada lado, con los rótulos cortos:
                      // la misma fila que la ficha de un empleo o una promoción.
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => void editar(ficha)}
                          disabled={abriendoEdicion}
                          className="inline-flex min-h-11 w-full min-w-0 items-center justify-center rounded-full bg-[#009fd9] px-3 text-sm font-bold text-white transition hover:bg-[#008fc3]"
                        >
                          <span className="break-words">{copy.editar}</span>
                        </button>
                        <Link
                          href={`/dashboard/profesional?tab=sent_projects&project=${ficha.id}`}
                          className="inline-flex min-h-11 w-full min-w-0 items-center justify-center rounded-full border border-[#b9d9e8] px-3 text-sm font-bold text-[#007fae] transition hover:bg-[#f1f9fc]"
                        >
                          <span className="break-words">{copy.administrarCorto}</span>
                        </Link>
                      </div>
                    ) : (
                      <>
                        <BotonEscribir proyecto={ficha} solicitud={solicitud?.projectId === ficha.id ? solicitud : null} />
                        <SaveItemButton grande itemType="project" itemId={ficha.id} snapshot={retrato(ficha)} userId={currentUserId} />
                      </>
                    )}
                  </div>
                </aside>
              )}
            </div>
          </div>
        );
      })()}
      {avisoDeEdicion}
      {editando && (
        <PublishProjectModal
          editar={editando}
          onClose={() => setEditando(null)}
          // Recargar del servidor: el título lo vuelve a derivar el API, así
          // que lo que se ve tiene que venir de allá, no adivinarse aquí.
          onSuccess={() => router.refresh()}
        />
      )}
    </main>
  );
}
