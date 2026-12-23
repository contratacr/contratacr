"use client";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { withBar } from "@/components/layout/tap-feedback";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { sinBarraDeAbajo } from "@/lib/rutas-sin-barra";
import { esServicioDelCatalogo } from "@/lib/data/categories";
import { esRutaDeBusqueda } from "@/lib/buscar-url";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bell, MessageSquareText, Search, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useNativeApp } from "@/hooks/use-native-app";
import { useAuth } from "@/hooks/use-auth";
import { useMode } from "@/hooks/use-mode";
import { canOffer } from "@/lib/auth/capabilities";
import { HojaDeCrear } from "@/components/mobile/hoja-de-crear";
import { useAvisosPorVer } from "@/hooks/use-avisos-por-ver";
import { precargarUnaVez, yaPrecargada } from "@/lib/precargar-una-vez";
import { useDirectMessageUnread } from "@/hooks/use-direct-message-unread";
import { cn } from "@/lib/utils";

// La barra vive en el armazón, montada una sola vez, y NO dentro de cada
// página: cuando se montaba con la página se desmontaba y volvía a montarse en
// cada navegación, y eso es lo que se veía como parpadeo. Ahora el contenido
// cambia debajo y la barra sigue ahí, quieta, como en Instagram o Facebook.
export function NativeBottomNav() {
  const nativeApp = useNativeApp();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("header");
  const tNav = useTranslations("bottomNav");
  const { user, avatarUrl } = useAuth();
  const mensajesPorLeer = useDirectMessageUnread(!!user);
  const isPro = canOffer(user);
  const { mode } = useMode(isPro);

  const navRef = useRef<HTMLElement>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [asistenteAbierto, setAsistenteAbierto] = useState(false);
  const createDestination = `${pathname}?${searchParams.toString()}`;
  const [createFrom, setCreateFrom] = useState<string | null>(null);
  const hojaDeCrear = createFrom === createDestination;
  // Cierra en el mismo render que recibe el destino, sin descubrir la pantalla
  // anterior mientras navega ni volver a abrir la hoja al regresar atrás.
  if (createFrom !== null && createFrom !== createDestination) setCreateFrom(null);
  const [buscadorAbierto, setBuscadorAbierto] = useState(false);
  // La opción tocada se enciende EN EL ACTO; la dirección llega después.
  // Esperarla hacía parecer que el toque no había hecho nada.
  const [tocada, setTocada] = useState<{ indice: number; desde: string } | null>(null);
  useEffect(() => {
    const alCambiar = (event: Event) => setBuscadorAbierto(!!(event as CustomEvent<{ abierto?: boolean }>).detail?.abierto);
    window.addEventListener("ccr:buscador-nativo", alCambiar);
    return () => window.removeEventListener("ccr:buscador-nativo", alCambiar);
  }, []);
  // Si la pantalla nueva no llega (o era la misma), el toque anotado caduca.
  useEffect(() => {
    if (!tocada) return;
    const id = window.setTimeout(() => setTocada(null), 4000);
    return () => window.clearTimeout(id);
  }, [tocada]);
  const avisosPorVer = useAvisosPorVer(nativeApp);

  // El estado real de la ventana del asistente, anunciado por ella misma. El
  // marcado por "pendiente" se limpiaba con cualquier navegación de fondo y la
  // marca caía a la ruta de abajo (/buscar) con el asistente aún abierto.
  useEffect(() => {
    const alCambiar = (event: Event) => setAsistenteAbierto(Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open));
    const alCerrar = () => setAsistenteAbierto(false);
    window.addEventListener("contratacr:ai-open-changed", alCambiar);
    window.addEventListener("contratacr:close-ai", alCerrar);
    return () => {
      window.removeEventListener("contratacr:ai-open-changed", alCambiar);
      window.removeEventListener("contratacr:close-ai", alCerrar);
    };
  }, []);
  useEffect(() => {
    const abrirCrear = () => setCreateFrom(createDestination);
    window.addEventListener("ccr:abrir-crear", abrirCrear);
    return () => window.removeEventListener("ccr:abrir-crear", abrirCrear);
  }, [createDestination]);
  const pendingTimer = useRef<number | null>(null);

  const panelHref = "/dashboard/profesional";
  const primaryPanelHref = isPro && mode === "offer" ? `${panelHref}?mode=offer` : `${panelHref}?mode=use`;
  const nativePanelHref = user ? primaryPanelHref : `/login?redirect=${encodeURIComponent(rutaConIdioma(locale, panelHref))}`;

  // Publicar ocupa la pantalla entera: ahí la barra no va.
  // Pantalla completa o de detalle: sin barra (ver src/lib/rutas-sin-barra.ts).
  // SIN `hydrated`. `useNativeApp` se lee con `useSyncExternalStore`, así que
  // ya trae el valor bueno en el commit de hidratación; el `hydrated` extra
  // hacía que el PRIMER commit dijera «no visible» y el efecto de abajo BORRARA
  // la clase `ccr-native-bottom-nav-visible` que el servidor y el script de
  // arranque habían puesto. Esa clase gobierna el relleno inferior de `main` y
  // varias alturas: quitarla y reponerla un cuadro después es un salto de
  // maquetación en CADA arranque, además de la barra apareciendo de la nada.
  // La búsqueda cuenta solo para el login pedido por una sección (`?redirect=`).
  const visible = nativeApp && !sinBarraDeAbajo(pathname, `?${searchParams.toString()}`);

  // Solo una pestaña encendida a la vez: mientras hay una pendiente, manda esa.
  const isActive = useCallback(
    (href: string) => {
      // El asistente ya no es una pestaña: mientras cubre la pantalla no hay
      // ninguna encendida, porque ninguna es el lugar donde estás.
      if (asistenteAbierto) return false;
      const base = href.split("?")[0] ?? href;
      if (pendingHref) return pendingHref === href;
      // El panel es UN solo lugar. Esta rama distinguía la pestaña de
      // Cotizaciones de la del panel porque las dos vivían en la barra; ahora
      // Cotizaciones está en el menú, así que estar en el panel —en la pestaña
      // que sea— enciende el panel.
      if (base === panelHref) return (pathname ?? "").startsWith(panelHref);
      // /profesionales/construccion/alajuela sigue siendo Profesionales; un perfil no.
      if (base === "/profesionales") return esRutaDeBusqueda(pathname, esServicioDelCatalogo);
      return pathname === base;
    },
    [asistenteAbierto, pathname, pendingHref],
  );

  const prepare = useCallback(
    (href: string) => {
      if (pendingTimer.current) window.clearTimeout(pendingTimer.current);
      setPendingHref(href);
      router.prefetch(href);
      pendingTimer.current = window.setTimeout(() => setPendingHref(null), 2500);
    },
    [router],
  );

  // Al llegar, se suelta el pendiente y manda la ruta real.
  useEffect(() => {
    const id = window.setTimeout(() => setPendingHref(null), 0);
    return () => window.clearTimeout(id);
  }, [pathname]);

  // Precarga de las pestañas UNA sola vez por sesión y escalonada (antes era en
  // cada navegación, las cinco a la vez: con sesión son renders pesados y el
  // siguiente toque del usuario esperaba detrás de ellos).
  // La barra se vuelve a montar con la pantalla: el registro es de la sesión
  // (src/lib/precargar-una-vez.ts), no del montaje.
  useEffect(() => {
    if (!visible) return;
    const destinos = ["/", ...(EMPLEOS_VISIBLE ? ["/empleos"] : []), "/solicitudes", "/promociones", primaryPanelHref].filter((d) => !yaPrecargada(d));
    const ids = destinos.map((destino, i) => window.setTimeout(() => precargarUnaVez(router, destino), 1500 + i * 400));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [pathname, primaryPanelHref, router, visible]);

  const irA = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>, href: string) => {
      if (!nativeApp) return;
      event.preventDefault();
      event.stopPropagation();
      // Con el asistente encima, la pestaña primero lo aparta.
      if (asistenteAbierto) window.dispatchEvent(new Event("contratacr:close-ai"));
      const [base, consulta = ""] = href.split("?");
      // PROFESIONALES ABRE EL BUSCADOR, no la página: Servicio y ubicación con
      // Recientes y Los más buscados, el teclado arriba, en el acto y sin pedir
      // nada al servidor. La búsqueda se carga cuando se elige qué buscar. Si
      // en esta pantalla no hay buscador que lo atienda, se va a la página.
      if (base === "/profesionales") {
        const pedido = new CustomEvent("ccr:open-native-search", { detail: { atendido: false } });
        window.dispatchEvent(pedido);
        if (pedido.detail.atendido) return;
      }
      setTocada({ indice: base === "/profesionales" ? 0 : base === "/notificaciones" ? 3 : 4, desde: pathname ?? "" });
      if (pathname === base || (base === "/profesionales" && esRutaDeBusqueda(pathname, esServicioDelCatalogo))) {
        // Misma RUTA no siempre es el mismo lugar: las secciones del panel viven
        // en ?tab=, una búsqueda con resultados en ?q=, un listado filtrado en
        // sus propios parámetros. Todo eso está MÁS ADENTRO que la portada de la
        // pestaña, así que el toque devuelve ahí —como en cualquier app— y solo
        // sube al tope cuando ya se está en la portada.
        const objetivo = new URLSearchParams(consulta);
        const propios = new Set(objetivo.keys());
        const masAdentro = [...searchParams.keys()].some((clave) => !propios.has(clave));
        // Dos pestañas pueden compartir ruta (Panel y Cotizar): si la actual no
        // trae los parámetros de la que se tocó, hay que navegar, no subir.
        const yaAhi = [...objetivo.entries()].every(([clave, valor]) => searchParams.get(clave) === valor);
        if (masAdentro || !yaAhi) {
          prepare(href);
          if (base === "/profesionales") withBar(rutaConIdioma(locale, href)); // its link does not start the bar (data-no-tap-bar)
          router.push(href);
          return;
        }
        document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      prepare(href);
      if (base === "/profesionales") withBar(rutaConIdioma(locale, href));
      router.push(href);
    },
    [asistenteAbierto, locale, nativeApp, pathname, prepare, router, searchParams],
  );

  // El alto real de la barra es lo que el contenido reserva por debajo.
  // De capa (antes de pintar): con useEffect la pantalla nueva se pintaba UN
  // cuadro con lo de la anterior (barra de abajo, cabecera) y luego cambiaba.
  useLayoutEffect(() => {
    if (!visible || !navRef.current) return;
    const nav = navRef.current;
    const root = document.documentElement;
    const medir = () => root.style.setProperty("--ccr-native-bottom-nav-height", `${Math.ceil(nav.getBoundingClientRect().height)}px`);
    medir();
    const observer = new ResizeObserver(medir);
    observer.observe(nav);
    window.addEventListener("resize", medir);
    window.visualViewport?.addEventListener("resize", medir);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", medir);
      window.visualViewport?.removeEventListener("resize", medir);
      root.style.removeProperty("--ccr-native-bottom-nav-height");
    };
  }, [visible]);

  // De capa (antes de pintar): con useEffect la pantalla nueva se pintaba UN
  // cuadro con lo de la anterior (barra de abajo, cabecera) y luego cambiaba.
  useLayoutEffect(() => {
    const roots = [document.documentElement, document.body];
    roots.forEach((root) => root.classList.toggle("ccr-native-bottom-nav-visible", visible));
    return () => roots.forEach((root) => root.classList.remove("ccr-native-bottom-nav-visible"));
  }, [visible]);

  // La barra real ya montó: se retira la franja provisional del arranque.
  useEffect(() => {
    if (!visible) return;
    document.documentElement.classList.add("ccr-nav-montada");
    return () => document.documentElement.classList.remove("ccr-nav-montada");
  }, [visible]);

  // Al bajar, la barra acompaña cada píxel del contenido. Para recuperarla
  // fuera del inicio hace falta subir con intención: al menos 12px a 0,4px/ms
  // en una ventana de 100ms. Desde ahí sube ligada al scroll, a 1,5 veces su
  // recorrido. Un regreso lento o el rebote inferior no inicia la entrada.
  const permiteRetirarse = /^\/(?:promociones|empleos|solicitudes)?\/?$/.test(pathname ?? "/") || esRutaDeBusqueda(pathname, esServicioDelCatalogo);

  useEffect(() => {
    const nav = navRef.current;
    if (!visible || !nav) return;
    const roots = [document.documentElement, document.body];
    let retirada = 0;
    let entrada: Animation | undefined;
    let direccion = 0;
    let finDelDesplazamiento: number | undefined;
    let tocando = false;
    let ultimaDireccionBaja = false;
    const cancelarSalida = () => { window.clearTimeout(finDelDesplazamiento); finDelDesplazamiento = undefined; };
    const reducirMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pintar = (valor: number, animar = false, inmediato = false, duracion?: number) => {
      const limite = nav.getBoundingClientRect().height + 16;
      const destino = Math.max(0, Math.min(limite, valor));
      // Más eventos de subida no reinician ni completan de golpe la entrada.
      if (destino === retirada && !inmediato) return;
      const desde = new DOMMatrixReadOnly(getComputedStyle(nav).transform).m42;
      entrada?.cancel();
      entrada = undefined;
      retirada = destino;
      nav.style.transition = "none";
      nav.style.transform = `translate3d(0, ${retirada}px, 0)`;
      if (!inmediato && !reducirMovimiento && desde !== retirada) {
        entrada = nav.animate([
          { transform: `translate3d(0, ${desde}px, 0)` },
          { transform: `translate3d(0, ${retirada}px, 0)` },
        ], {
          // Una subida fuerte puede pedir todo el recorrido en un solo evento.
          // Mantener una entrada pausada al inicio, independiente de ese delta.
          duration: duracion ?? (animar ? 240 : retirada < desde ? 160 : 60),
          easing: duracion != null || retirada < desde ? "cubic-bezier(.23,1,.32,1)" : "linear",
        });
      }
      const oculta = retirada >= limite;
      nav.inert = oculta;
      roots.forEach(root => root.classList.toggle("ccr-native-bottom-nav-hidden", oculta));
    };
    const completarSalida = () => {
      cancelarSalida();
      if (tocando || !permiteRetirarse || !ultimaDireccionBaja || nav.querySelector(":focus-visible")) return;
      if (retirada <= 0 || retirada >= nav.getBoundingClientRect().height + 16) return;
      finDelDesplazamiento = window.setTimeout(() => {
        finDelDesplazamiento = undefined;
        if (!tocando && ultimaDireccionBaja && !nav.querySelector(":focus-visible")) pintar(nav.getBoundingClientRect().height + 16, true);
      }, 150);
    };
    const alTocar = () => { tocando = true; cancelarSalida(); };
    const alSoltar = () => { tocando = false; completarSalida(); };
    pintar(0, false, true);
    const selector = "main, .ccr-tablero-marco > section, .ccr-tablero-ficha, [data-messages-page-main], .ccr-direct-chat-list, .ccr-direct-chat-thread-scroll, .ccr-search-bottom-sheet, .ccr-search-bottom-sheet *";
    type Posicion = { anterior: number; instante: number; desde: number; subida: number; revelando: boolean };
    const posiciones = new WeakMap<Element, Posicion>();
    document.querySelectorAll(selector).forEach(elemento => posiciones.set(elemento, { anterior: elemento.scrollTop, instante: performance.now(), desde: 0, subida: 0, revelando: false }));
    // Owner 2026-12-21 (Airbnb): on the search and map screens, the bar slides away while the results sheet is collapsed
    // to its lowest stop (to see the map) and comes back when the sheet is raised. The sheet is anchored at bottom 0 under
    // the floating bar, so nothing in the layout moves; reduced motion paints it at once (pintar).
    let ocultaPorHoja = false;
    const alMoverHoja = (event: Event) => {
      const abajo = Boolean((event as CustomEvent<{ peek?: boolean }>).detail?.peek);
      if (abajo === ocultaPorHoja) return;
      ocultaPorHoja = abajo;
      cancelarSalida();
      direccion = 0;
      pintar(abajo ? nav.getBoundingClientRect().height + 16 : 0, true, false, 200);
    };
    const alDesplazar = (event: Event) => {
      const objetivo = event.target;
      if (ocultaPorHoja || !permiteRetirarse || !(objetivo instanceof Element) || !objetivo.matches(selector)) return;
      const maximo = Math.max(0, objetivo.scrollHeight - objetivo.clientHeight);
      const actual = Math.max(0, Math.min(maximo, objetivo.scrollTop));
      const ahora = performance.now();
      const posicion = posiciones.get(objetivo) ?? { anterior: 0, instante: ahora, desde: ahora, subida: 0, revelando: false };
      posiciones.set(objetivo, posicion);
      const delta = actual - posicion.anterior;
      const transcurrido = ahora - posicion.instante;
      posicion.anterior = actual;
      if (actual <= 0) { cancelarSalida(); ultimaDireccionBaja = false; direccion = 0; posicion.subida = 0; posicion.revelando = false; posicion.instante = ahora; pintar(0, true); return; }
      if (delta === 0) return;
      ultimaDireccionBaja = delta > 0;
      cancelarSalida();
      const anteriorInstante = posicion.instante;
      posicion.instante = ahora;
      // Clamping descarta el tramo elástico. En el borde no acumulamos una
      // subida: la devolución automática de iOS no expresa intención.
      if (actual >= maximo - 2) {
        posicion.subida = 0;
        posicion.revelando = false;
        if (delta > 0) { pintar(retirada + delta); direccion = 1; completarSalida(); }
        return;
      }
      if (nav.querySelector(":focus-visible")) { pintar(0); return; }
      if (delta > 0) {
        posicion.subida = 0;
        posicion.revelando = false;
        // Si se interrumpe la animación de regreso, continuar desde la
        // posición pintada, sin saltar a su destino antes de seguir al dedo.
        const pintada = new DOMMatrixReadOnly(getComputedStyle(nav).transform).m42;
        pintar((direccion < 0 ? pintada : retirada) + delta);
        direccion = 1;
        completarSalida();
        return;
      }
      if (transcurrido > 100) posicion.revelando = false;
      if (posicion.revelando) {
        pintar(retirada + delta * 1.5);
        return;
      }
      if (!posicion.subida || transcurrido > 100 || ahora - posicion.desde > 100) {
        posicion.desde = transcurrido > 100 ? ahora : anteriorInstante;
        posicion.subida = 0;
      }
      posicion.subida += -delta;
      if (posicion.subida >= 12 && posicion.subida / Math.max(16, ahora - posicion.desde) >= 0.4) {
        if (direccion > 0) retirada = new DOMMatrixReadOnly(getComputedStyle(nav).transform).m42;
        direccion = -1;
        posicion.revelando = true;
        pintar(retirada - posicion.subida * 1.5);
      }
    };
    const alEnfocar = () => { cancelarSalida(); ultimaDireccionBaja = false; direccion = 0; pintar(0, true); };
    nav.addEventListener("focusin", alEnfocar);
    window.addEventListener("ccr:sheet-detent", alMoverHoja);
    window.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    window.addEventListener("touchstart", alTocar, { passive: true });
    window.addEventListener("touchend", alSoltar, { passive: true });
    window.addEventListener("touchcancel", alSoltar, { passive: true });
    return () => {
      cancelarSalida();
      window.removeEventListener("touchstart", alTocar);
      window.removeEventListener("touchend", alSoltar);
      window.removeEventListener("touchcancel", alSoltar);
      entrada?.cancel();
      nav.removeEventListener("focusin", alEnfocar);
      window.removeEventListener("ccr:sheet-detent", alMoverHoja);
      window.removeEventListener("scroll", alDesplazar, { capture: true });
      nav.style.removeProperty("transform");
      nav.style.removeProperty("transition");
      nav.inert = false;
      roots.forEach(root => root.classList.remove("ccr-native-bottom-nav-hidden"));
    };
  }, [permiteRetirarse, pathname, visible]);

  if (!visible) return null;

  // CUÁL ESTÁ ENCENDIDA, para que la pastilla de fondo viaje hasta ella. El
  // asistente no se enciende nunca: se abre encima, no es un lugar.
  const enBusqueda = esRutaDeBusqueda(pathname, esServicioDelCatalogo);
  // Lo tocado manda solo mientras la dirección no ha cambiado todavía.
  const tocadaVigente = tocada && tocada.desde === (pathname ?? "") ? tocada.indice : null;
  const indice = asistenteAbierto ? -1
    : hojaDeCrear ? -1
    : tocadaVigente ?? (buscadorAbierto ? 0
    : enBusqueda ? 0
    : isActive("/mensajes") ? 1
    : isActive("/notificaciones") ? 3
    : user && isActive(nativePanelHref) ? 4
    : -1);

  // Activa: la pastilla hielo de atrás y el ícono en azul marino (dueño 2026-12-21); al tocar, scale .95 (globals.css).
  const celda = (activa: boolean) => cn(
    "relative z-10 grid h-full min-w-0 flex-1 basis-0 place-items-center rounded-full text-[#1A2744] transition-colors duration-200 ccr-toque-barra ccr-barra-celda",
    activa && "text-[#162543]",
  );
  const trazo = (activa: boolean) => (activa ? 2.4 : 2);

  return (
    <>
    <nav
      ref={navRef}
      aria-label={tNav("aria")}
      className={cn(
        // FLOTANTE, como la de Facebook: una pastilla despegada de los bordes,
        // translúcida y con desenfoque, así lo que se desplaza debajo se ve
        // pasar a través de ella.
        "ccr-native-bottom-nav ccr-barra-flotante pointer-events-none fixed inset-x-0 bottom-0 z-[90] px-4 lg:hidden",
      )}
    >
      <div
        className="ccr-barra-flotante-pastilla pointer-events-auto relative mx-auto flex h-[44px] w-full max-w-[420px] items-stretch rounded-full p-1"
        // Al tocar cualquier opción la barra entera «late», como la de
        // Facebook: crece apenas y vuelve con un rebote. Con la API de
        // animaciones se reinicia en cada toque, aunque se toque seguido.
        // En la fase de CAPTURA y al apoyar el dedo: los enlaces cortan el
        // clic (stopPropagation) y con onClick el brinco nunca llegaba.
        onPointerDownCapture={(event) => {
          event.currentTarget.animate(
            [
              { transform: "translateZ(0) scale(1)" },
              { transform: "translateZ(0) scale(1.07)", offset: 0.35 },
              { transform: "translateZ(0) scale(0.99)", offset: 0.7 },
              { transform: "translateZ(0) scale(1)" },
            ],
            { duration: 420, easing: "ease-out" },
          );
        }}
      >
        {/* La pastilla de la pestaña encendida VIAJA de una a otra. */}
        <span
          aria-hidden
          // Pastilla FIJA (56×34) centrada bajo el ícono, igual en las cinco
          // opciones: estirada a lo ancho de la celda era un óvalo que en la
          // primera y la última tocaba el borde de la barra.
          // Tono hielo, el mismo degradado de IconoMejorado hielo (--ccr-tono-hielo).
          className="ccr-barra-pildora absolute top-1/2 h-[34px] w-14 -translate-y-1/2 rounded-full transition-[left,opacity] duration-[380ms] ease-[cubic-bezier(.23,1,.32,1)]"
          style={{ left: `calc(0.25rem + (100% - 0.5rem) / 5 * ${Math.max(indice, 0)} + ((100% - 0.5rem) / 5 - 3.5rem) / 2)`, opacity: indice < 0 ? 0 : 1 }}
        />

        <Link href="/profesionales" prefetch={false} data-no-tap-bar="" aria-label={tNav("searchAria")} onClick={(event) => irA(event, "/profesionales")} className={celda(indice === 0)}>
          <Search className="h-6 w-6" strokeWidth={trazo(indice === 0)} />
        </Link>

        {/* MENSAJES en lugar del asistente (1-oct-2026): es lo que más se usa
            después de buscar. El asistente pasó al menú de la cabecera. */}
        <Link
          href={user ? "/mensajes" : "/login?redirect=%2Fmensajes"}
          prefetch={!!user}
          aria-label={tNav("messages")}
          onClick={(event) => { if (user) irA(event, "/mensajes"); }}
          className={celda(indice === 1)}
        >
          <span className="relative">
            <MessageSquareText className="h-6 w-6" strokeWidth={trazo(indice === 1)} />
            {mensajesPorLeer > 0 && (
              <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#009FD9] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                {mensajesPorLeer > 9 ? "9+" : mensajesPorLeer}
              </span>
            )}
          </span>
        </Link>

        {/* EL ASISTENTE AL CENTRO, en el lugar del «+» (dueño 2026-12-22, como Walmart): el robot sobresale de la barra. Lo
            que abría el «+» sale del inicio del asistente («Publicar o crear»), que lo pide con `ccr:abrir-crear`. */}
        <button type="button" data-barra-asistente aria-label={tNav("assistant")} aria-haspopup="dialog" aria-expanded={asistenteAbierto}
          onClick={() => { window.dispatchEvent(new Event("ccr:close-native-search")); window.dispatchEvent(new Event(asistenteAbierto ? "contratacr:close-ai" : "contratacr:open-ai")); }}
          className="relative z-10 h-full min-w-0 flex-1 basis-0 ccr-toque-barra ccr-barra-celda">
          <span className="absolute inset-x-0 -bottom-0.5 grid place-items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- 6 KB, tamaño fijo */}
            <img src="/brand/ai-assistant-robot.webp" alt="" width={62} height={62} draggable={false} className="h-[62px] w-[62px] max-w-none select-none object-contain drop-shadow-[0_5px_7px_rgba(22,37,67,0.28)]" />
          </span>
        </button>

        {/* Sin sesión la campana pide entrar (y luego abre Notificaciones), igual
            que el ícono de mensajes: abrirla decía «No tienes notificaciones»,
            como si ya hubiera una cuenta. */}
        <Link
          href={user ? "/notificaciones" : "/login?redirect=%2Fnotificaciones"}
          prefetch={!!user}
          aria-label={tNav("notifications")}
          onClick={(event) => { if (user) irA(event, "/notificaciones"); }}
          className={celda(indice === 3)}
        >
          <span className="relative">
            <Bell className="h-6 w-6" strokeWidth={trazo(indice === 3)} />
            {avisosPorVer > 0 && (
              <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#009FD9] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                {avisosPorVer > 9 ? "9+" : avisosPorVer}
              </span>
            )}
          </span>
        </Link>

        {user ? (
          <Link href={nativePanelHref} prefetch={true} aria-label={tNav("panel")} onClick={(event) => irA(event, nativePanelHref)} className={celda(indice === 4)}>
            {avatarUrl ? (
              // El aro de «activa» va POR DENTRO del borde de la foto: por fuera
              // la agrandaba y el resaltado se veía distinto al de las demás.
              <span className="relative block h-7 w-7">
                {/* eslint-disable-next-line @next/next/no-img-element -- avatar pequeño de tamaño fijo; el optimizador no actúa en Cloudflare */}
                <img src={avatarUrl} alt="" className="h-7 w-7 max-w-none rounded-full object-cover" />
                <span aria-hidden className={cn("pointer-events-none absolute inset-0 rounded-full ring-inset", indice === 4 ? "ring-2 ring-[#162543]" : "ring-1 ring-[#d5dfe9]")} />
              </span>
            ) : (
              <UserRound className="h-6 w-6" strokeWidth={trazo(indice === 4)} />
            )}
          </Link>
        ) : (
          <Link href="/login" aria-label={t("login")} className={celda(false)}>
            <UserRound className="h-6 w-6" strokeWidth={2} />
          </Link>
        )}
      </div>
    </nav>
    <HojaDeCrear abierta={hojaDeCrear} onCerrar={() => setCreateFrom(null)} esProfesional={isPro} avatarUrl={avatarUrl} />
    </>
  );
}
