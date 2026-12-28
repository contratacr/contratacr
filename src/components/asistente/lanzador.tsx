"use client";

import { soloNavegador } from "@/lib/solo-navegador";
import { Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Loader2 } from "lucide-react";
import { useSiteFeatures } from "@/components/site-features";
import { GlobitoDelRobot } from "@/components/asistente/globito";
import { useAuth } from "@/hooks/use-auth";
import { useNativeApp } from "@/hooks/use-native-app";
import { llevaBotonDelAsistente } from "@/lib/asistente/donde-se-muestra";
import { abrirVentanaDelAsistente, ASISTENTE_CERRADO, esLaPantallaDelAsistente, PENDING_INTENT_KEY } from "@/lib/asistente/eventos";
import { cn } from "@/lib/utils";

type Ventana = ComponentType<{ abrirAlMontar?: boolean }>;
const cargarVentana = () => (typeof window === "undefined" ? soloNavegador() : import("@/components/landing/ai-concierge")).then((m) => m.AiConcierge as Ventana);

/**
 * El asistente de toda la app, montado una vez en el armazón.
 *
 * WEB (dueño 2026-12-22): el robot en la esquina de abajo a la derecha: suelto y flotando, solo en computadora; en el teléfono está en la cabecera, junto al menú (landing-navbar.tsx), porque suelto pasaba desapercibido y tapaba tarjetas. En computadora abre una
 * ventana flotante en esa misma esquina y en el teléfono la hoja de siempre. Sin abrirse solo; en algunas páginas ofrece algo en un
 * globito, una vez por visita (globito.tsx).
 * Al bajar la página se aparta y al subir vuelve, para no quedar sobre los botones de las tarjetas (globals.css,
 * `[data-asistente-boton]`: ahí también está cuándo se esconde y cuánto sube sobre barras y mapas).
 * APP: no pinta nada; el asistente se abre con su ícono de la barra de abajo.
 *
 * La ventana (el chat y sus piezas) es otro archivo: en la web baja al acercarse al robot o al abrirla.
 */
export function AsistenteGlobal() {
  return <Suspense fallback={null}><Lanzador /></Suspense>;
}

function Lanzador() {
  const nativeApp = useNativeApp();
  // La ruta /api/asistente solo atiende la web donde está el directorio (DIR_ENABLED): sin él, un robot que no responde.
  const atiendeLaWeb = useSiteFeatures().directorySections.length > 0;
  const pathname = usePathname();
  const t = useTranslations("header");
  const [Ventana, setVentana] = useState<Ventana | null>(null);
  const [pedida, setPedida] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const [apartado, setApartado] = useApartarseAlBajar(pathname);
  const boton = useRef<HTMLButtonElement>(null);
  const devolverFoco = useRef(false);

  useIntencionPendiente();

  const cargar = useCallback(() => {
    // Sin conexión: se suelta el pedido y el siguiente toque lo intenta otra vez.
    cargarVentana().then((V) => setVentana(() => V)).catch(() => setPedida(false));
  }, []);

  useEffect(() => { if (nativeApp) cargar(); }, [cargar, nativeApp]);

  // Con la ventana ya montada, ella misma atiende «open-ai»; aquí solo el primer pedido, el que la trae.
  useEffect(() => {
    if (Ventana || (!nativeApp && !atiendeLaWeb)) return;
    const pedir = () => { setPedida(true); cargar(); };
    const soltar = () => setPedida(false);
    window.addEventListener("contratacr:open-ai", pedir);
    window.addEventListener("contratacr:close-ai", soltar);
    return () => {
      window.removeEventListener("contratacr:open-ai", pedir);
      window.removeEventListener("contratacr:close-ai", soltar);
    };
  }, [Ventana, atiendeLaWeb, cargar, nativeApp]);

  // COMPUTADORA: todo enlace a /asistente («Hacerlo con el asistente», las guías) abre la ventana de la esquina sin salir de la
  // página, con su pregunta ya enviada (dueño 2026-12-24). En el teléfono y con «abrir en otra pestaña» sigue siendo la pantalla.
  useEffect(() => {
    if (nativeApp || !atiendeLaWeb || esLaPantallaDelAsistente(pathname)) return;
    const alTocar = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !window.matchMedia("(min-width: 1024px)").matches) return;
      const enlace = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      if (!enlace || enlace.target === "_blank" || enlace.origin !== window.location.origin || !esLaPantallaDelAsistente(enlace.pathname)) return;
      event.preventDefault();
      const parametros = new URLSearchParams(enlace.search);
      const texto = parametros.get("q")?.trim();
      abrirVentanaDelAsistente(texto ? { texto, desde: parametros.get("desde") } : null);
    };
    document.addEventListener("click", alTocar, true);
    return () => document.removeEventListener("click", alTocar, true);
  }, [atiendeLaWeb, nativeApp, pathname]);

  useEffect(() => {
    const alCambiar = (event: Event) => setAbierta(Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open));
    const alCerrar = () => { devolverFoco.current = true; };
    window.addEventListener("contratacr:ai-open-changed", alCambiar);
    window.addEventListener(ASISTENTE_CERRADO, alCerrar);
    return () => {
      window.removeEventListener("contratacr:ai-open-changed", alCambiar);
      window.removeEventListener(ASISTENTE_CERRADO, alCerrar);
    };
  }, []);

  // Minimizada con el «−» o con Escape: el foco vuelve al robot (salvo que la persona ya esté en otro control).
  useEffect(() => {
    if (abierta || !devolverFoco.current) return;
    devolverFoco.current = false;
    if (!document.activeElement || document.activeElement === document.body) for (const b of [boton.current, ...document.querySelectorAll<HTMLElement>("[data-asistente-cabecera], [data-barra-asistente]")]) if (b?.offsetParent || b?.getClientRects().length) { b.focus({ preventScroll: true }); break; }
  }, [abierta]);

  // Al minimizar, el robot SIEMPRE queda a mano (dueño 2026-12-22): si la persona bajó la página con la ventana abierta
  // vuelve a aparecer, y en computadora también sale donde normalmente no va, hasta que cambie de página.
  const [rutaUsada, setRutaUsada] = useState<string | null>(null);
  if (abierta && rutaUsada !== pathname) setRutaUsada(pathname);
  const [antesAbierta, setAntesAbierta] = useState(false);
  if (antesAbierta !== abierta) { setAntesAbierta(abierta); if (!abierta) setApartado(false); }
  // Al cerrarse la ventana, el robot vuelve con un saltito. La primera vez que sale en la página, no: ya estaba ahí.
  const [volvio, setVolvio] = useState(false);
  if (abierta && !volvio) setVolvio(true);
  const vaAqui = llevaBotonDelAsistente(pathname);
  const conBoton = !nativeApp && atiendeLaWeb && (vaAqui || rutaUsada === pathname);
  return (
    <>
      {conBoton && (
        <button
          ref={boton}
          type="button"
          data-asistente-boton
          data-apartado={apartado || undefined}
          data-volvio={(volvio && !abierta) || undefined}
          aria-label={t("assistant")}
          aria-haspopup="dialog"
          aria-expanded={abierta}
          aria-busy={pedida && !Ventana}
          onPointerEnter={() => void cargarVentana().catch(() => {})}
          onFocus={() => { setApartado(false); void cargarVentana().catch(() => {}); }}
          onClick={() => window.dispatchEvent(new Event("contratacr:open-ai"))}
          className={cn(
            // El robot va suelto, sin disco ni letrero.
            "fixed z-[35] grid max-lg:hidden place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] focus-visible:ring-offset-2 lg:right-6 lg:h-24 lg:w-24 print:hidden",
            abierta && "invisible",
          )}
        >
          {pedida && !Ventana
            ? <Loader2 aria-hidden className="h-8 w-8 animate-spin text-[#009FD9] motion-reduce:animate-none" />
            // El mismo robot con el brazo hacia la página, porque está en la esquina derecha; el emblema del pecho no va al revés.
            // eslint-disable-next-line @next/next/no-img-element -- 6 KB; va en el HTML para que no aparezca después
            : <img src="/brand/ai-assistant-robot-esquina.webp" alt="" width={96} height={96} className="ccr-robot h-24 w-24 select-none object-contain" draggable={false} />}
        </button>
      )}
      {conBoton && vaAqui && <GlobitoDelRobot key={pathname} ruta={pathname} oculto={abierta || apartado || pedida} />}
      {Ventana && <Ventana abrirAlMontar={pedida} />}
    </>
  );
}

/** Lo que alguien sin sesión pidió desde el asistente (publicar, su panel): se retoma al terminar de entrar. */
function useIntencionPendiente() {
  const router = useRouter();
  const { user, loading } = useAuth();
  useEffect(() => {
    if (loading || !user || user.user_metadata?.onboarding_completed !== true) return;
    const frame = requestAnimationFrame(() => {
      try {
        const crudo = window.sessionStorage.getItem(PENDING_INTENT_KEY);
        if (!crudo) return;
        window.sessionStorage.removeItem(PENDING_INTENT_KEY);
        const pendiente = JSON.parse(crudo) as { href?: string; createdAt?: number } | null;
        if (pendiente?.href && pendiente.createdAt && Date.now() - pendiente.createdAt <= 2 * 60 * 60 * 1000) router.replace(pendiente.href);
      } catch { /* Sin almacenamiento o dato dañado: no hay nada que retomar. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, router, user]);
}

/** Bajar aparta el robot; subir, llegar arriba o cambiar de página lo devuelve. Oye también las columnas con su propio desplazamiento. */
function useApartarseAlBajar(pathname: string) {
  const [apartado, setApartado] = useState(false);
  const [ruta, setRuta] = useState(pathname);
  if (ruta !== pathname) { setRuta(pathname); setApartado(false); }
  useEffect(() => {
    const alturas = new WeakMap<EventTarget, number>();
    const alDesplazar = (event: Event) => {
      const el = event.target instanceof Element ? event.target : document.documentElement;
      // Listas cortas, carriles y el propio chat no cuentan: no mueven lo que está debajo del robot.
      if (el !== document.documentElement && (el.clientHeight < window.innerHeight / 2 || el.closest('[role="dialog"]'))) return;
      const y = el === document.documentElement ? window.scrollY : el.scrollTop;
      const antes = alturas.get(el) ?? 0;
      if (Math.abs(y - antes) < 6 && y >= 40) return;
      alturas.set(el, y);
      if (y !== antes) setApartado(y >= 40 && y > antes);
    };
    window.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", alDesplazar, { capture: true });
  }, []);
  return [apartado, setApartado] as const;
}
