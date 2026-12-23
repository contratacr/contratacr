"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Loader2 } from "lucide-react";
import { useSiteFeatures } from "@/components/site-features";
import { useAuth } from "@/hooks/use-auth";
import { useNativeApp } from "@/hooks/use-native-app";
import { llevaBotonDelAsistente } from "@/lib/asistente/donde-se-muestra";
import { ASISTENTE_CERRADO, PENDING_INTENT_KEY } from "@/lib/asistente/eventos";
import { cn } from "@/lib/utils";

type Ventana = ComponentType<{ abrirAlMontar?: boolean }>;
const cargarVentana = () => import("@/components/landing/ai-concierge").then((m) => m.AiConcierge as Ventana);

/**
 * El asistente de toda la app, montado una vez en el armazón.
 *
 * WEB (dueño 2026-12-22): el robot en la esquina de abajo a la derecha: en computadora, suelto y flotando; en el teléfono, sobre un botón celeste que dice «Pregúnteme» (el robot solo pasaba desapercibido); en computadora abre una
 * ventana flotante en esa misma esquina y en el teléfono la hoja de siempre. Sin globo ni saludo, y sin abrirse solo.
 * Al bajar la página se aparta y al subir vuelve, para no quedar sobre los botones de las tarjetas (globals.css,
 * `[data-asistente-boton]`: ahí también está cuándo se esconde y cuánto sube sobre barras y mapas).
 * APP: no pinta nada; el asistente se abre desde el menú, como siempre.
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
  const seccion = useSearchParams().get("tab");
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
    if (!document.activeElement || document.activeElement === document.body) boton.current?.focus({ preventScroll: true });
  }, [abierta]);

  // Al minimizar, el robot SIEMPRE queda a mano (dueño 2026-12-22): si la persona bajó la página con la ventana abierta
  // vuelve a aparecer, y en computadora también sale donde normalmente no va, hasta que cambie de página.
  const [rutaUsada, setRutaUsada] = useState<string | null>(null);
  if (abierta && rutaUsada !== pathname) setRutaUsada(pathname);
  const [antesAbierta, setAntesAbierta] = useState(false);
  if (antesAbierta !== abierta) { setAntesAbierta(abierta); if (!abierta) setApartado(false); }
  const vaAqui = llevaBotonDelAsistente(pathname, seccion);
  const conBoton = !nativeApp && atiendeLaWeb && (vaAqui || rutaUsada === pathname);
  return (
    <>
      {conBoton && (
        <button
          ref={boton}
          type="button"
          data-asistente-boton
          data-apartado={apartado || undefined}
          aria-label={`${t("assistant")}: ${t("assistantAsk")}`}
          aria-haspopup="dialog"
          aria-expanded={abierta}
          aria-busy={pedida && !Ventana}
          onPointerEnter={() => void cargarVentana().catch(() => {})}
          onFocus={() => { setApartado(false); void cargarVentana().catch(() => {}); }}
          onClick={() => window.dispatchEvent(new Event("contratacr:open-ai"))}
          className={cn(
            // Computadora: el robot suelto, sin disco ni letrero. Teléfono: botón con el robot asomado.
            "fixed right-4 z-[35] flex h-[50px] items-center rounded-full bg-[#009FD9] pl-5 pr-[78px] text-[15px] font-bold text-white shadow-[0_8px_22px_rgba(0,90,140,0.35)] outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] focus-visible:ring-offset-2 lg:right-6 lg:h-24 lg:w-24 lg:bg-transparent lg:p-0 lg:shadow-none print:hidden",
            !vaAqui && "max-lg:hidden",
            abierta && "invisible",
          )}
        >
          <span className="lg:hidden">{t("assistantAsk")}</span>
          <span className="absolute -bottom-0.5 right-0.5 grid h-[72px] w-[72px] place-items-center lg:inset-0 lg:h-24 lg:w-24">
          {pedida && !Ventana
            ? <Loader2 aria-hidden className="h-6 w-6 translate-y-2.5 animate-spin text-white lg:h-8 lg:w-8 lg:translate-y-0 lg:text-[#009FD9] motion-reduce:animate-none" />
            // eslint-disable-next-line @next/next/no-img-element -- 6 KB; va en el HTML para que no aparezca después
            : <img src="/brand/ai-assistant-robot.webp" alt="" width={96} height={96} className="ccr-robot h-[72px] w-[72px] select-none object-contain lg:h-24 lg:w-24" draggable={false} />}
          </span>
        </button>
      )}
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
