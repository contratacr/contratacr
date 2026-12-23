"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Loader2 } from "lucide-react";
import { AssistantMark } from "@/components/pro/assistant/assistant-mark";
import { useSiteFeatures } from "@/components/site-features";
import { useAuth } from "@/hooks/use-auth";
import { useNativeApp } from "@/hooks/use-native-app";
import { llevaPestanaDelAsistente } from "@/lib/asistente/donde-se-muestra";
import { ASISTENTE_CERRADO, PENDING_INTENT_KEY } from "@/lib/asistente/eventos";
import { cn } from "@/lib/utils";

type Ventana = ComponentType<{ abrirAlMontar?: boolean }>;
const cargarVentana = () => import("@/components/landing/ai-concierge").then((m) => m.AiConcierge as Ventana);

/**
 * El asistente de toda la app, montado una vez en el armazón.
 *
 * WEB (dueño 2026-12-22): una pestaña delgada pegada al borde derecho. En computadora lleva el ícono y la palabra
 * «Asistente» en vertical y mide 28 px, menos que el margen de las páginas (32 px), así que no tapa el contenido; en el
 * teléfono es media píldora con solo el ícono. Sin globo, sin movimiento y sin abrirse sola.
 * APP: no pinta nada; el asistente se abre desde el menú, como siempre.
 *
 * La ventana (el chat y sus piezas) es otro archivo: en la web baja al acercarse a la pestaña o al abrirla.
 */
export function AsistenteGlobal() {
  return <Suspense fallback={null}><Lanzador /></Suspense>;
}

function Lanzador() {
  const nativeApp = useNativeApp();
  // La ruta /api/asistente solo atiende la web donde está el directorio (DIR_ENABLED): sin él, una pestaña que no responde.
  const atiendeLaWeb = useSiteFeatures().directorySections.length > 0;
  const pathname = usePathname();
  const seccion = useSearchParams().get("tab");
  const t = useTranslations("header");
  const [Ventana, setVentana] = useState<Ventana | null>(null);
  const [pedida, setPedida] = useState(false);
  const [abierta, setAbierta] = useState(false);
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

  // Cerrada con la X o con Escape: el foco vuelve a la pestaña (salvo que la persona ya esté en otro control).
  useEffect(() => {
    if (abierta || !devolverFoco.current) return;
    devolverFoco.current = false;
    if (!document.activeElement || document.activeElement === document.body) boton.current?.focus({ preventScroll: true });
  }, [abierta]);

  const conPestana = !nativeApp && atiendeLaWeb && llevaPestanaDelAsistente(pathname, seccion);
  return (
    <>
      {conPestana && (
        <button
          ref={boton}
          type="button"
          data-asistente-pestana
          aria-label={t("assistant")}
          aria-haspopup="dialog"
          aria-expanded={abierta}
          aria-busy={pedida && !Ventana}
          onPointerEnter={() => void cargarVentana().catch(() => {})}
          onFocus={() => void cargarVentana().catch(() => {})}
          onClick={() => window.dispatchEvent(new Event("contratacr:open-ai"))}
          // El botón mide 44 px para el dedo; lo que se ve son 32 (teléfono) o 28 (computadora).
          className={cn(
            "group fixed right-0 z-[35] flex h-12 w-11 items-center justify-end outline-none print:hidden",
            "bottom-[calc(env(safe-area-inset-bottom,0px)+var(--ccr-aviso-franja,0px)+var(--ccr-aviso-barra-lugar,0px)+5.5rem)]",
            "lg:bottom-auto lg:top-[58%] lg:h-32 lg:w-7 lg:pointer-coarse:w-11",
            abierta && "invisible",
          )}
        >
          <span className="flex h-full w-8 flex-col items-center justify-center gap-1.5 rounded-l-xl border border-r-0 border-[#d7e1ea] bg-white text-[#162543] shadow-[0_2px_10px_-4px_rgba(22,37,67,0.25)] transition-colors group-hover:bg-[#EBF5FB] group-focus-visible:ring-2 group-focus-visible:ring-inset group-focus-visible:ring-[#009FD9] motion-reduce:transition-none lg:w-7">
            {pedida && !Ventana
              ? <Loader2 aria-hidden className="h-5 w-5 shrink-0 animate-spin text-[#009FD9] motion-reduce:animate-none lg:h-[18px] lg:w-[18px]" />
              : <AssistantMark className="h-5 w-5 shrink-0 text-[#009FD9] lg:h-[18px] lg:w-[18px]" />}
            <span className="hidden rotate-180 whitespace-nowrap text-[13px] font-bold leading-none [writing-mode:vertical-rl] lg:block">{t("assistant")}</span>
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
