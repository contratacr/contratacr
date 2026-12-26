"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import { LienzoNeutro, PanelSkeleton } from "@/components/ui/section-skeletons";

/** If the screen never arrives (offline), the one that was left comes back after this. */
const LIMITE_MS = 10_000;

/**
 * BACK WITH THE PHONE'S SWIPE SHOWS THE PREVIOUS SCREEN ONCE (owner 2026-12-23: from the assistant to the résumé it went
 * résumé, assistant, résumé). While the finger moves, the iPhone draws its own picture of the previous screen; when it lets
 * go, it removes the picture and shows the page. Next keeps the screens of this document in memory and changes them within
 * the same event, so nothing is seen. But when the document was loaded after that screen (the iPhone reloaded the app, a full
 * page link), the screen has to be asked for again and the one just left stayed up to 0.6 s in between. In that case only,
 * the loading frame of the screen that is coming covers it until it is drawn.
 */
export function RegresoEnCamino() {
  const pathname = usePathname();
  const enPantalla = useRef("");
  const [destino, setDestino] = useState<{ panel: boolean; tab: string | null } | null>(null);

  useLayoutEffect(() => { enPantalla.current = window.location.pathname; }, [pathname]);
  // Two frames after the change: the first one still settles its header.
  useEffect(() => {
    let segundo = 0;
    const primero = window.requestAnimationFrame(() => { segundo = window.requestAnimationFrame(() => setDestino(null)); });
    return () => { window.cancelAnimationFrame(primero); window.cancelAnimationFrame(segundo); };
  }, [pathname]);
  useEffect(() => {
    if (!destino) return;
    const reloj = window.setTimeout(() => setDestino(null), LIMITE_MS);
    return () => window.clearTimeout(reloj);
  }, [destino]);
  useEffect(() => {
    let espera = 0;
    const alVolver = (evento: PopStateEvent) => {
      window.clearTimeout(espera);
      if (!(evento as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition) return;
      // After Next's own handling of this event, before the browser paints.
      espera = window.setTimeout(() => {
        if (window.location.pathname === enPantalla.current) return;
        flushSync(() => setDestino({ panel: /\/dashboard\/profesional\/?$/.test(window.location.pathname), tab: new URLSearchParams(window.location.search).get("tab") }));
      }, 0);
    };
    window.addEventListener("popstate", alVolver);
    return () => { window.removeEventListener("popstate", alVolver); window.clearTimeout(espera); };
  }, []);

  if (!destino) return null;
  return createPortal(
    <div data-regreso-en-camino="" className="fixed inset-0 z-[10040] overflow-hidden bg-white">
      {destino.panel ? <PanelSkeleton seccion={!!destino.tab && destino.tab !== "home"} tab={destino.tab} /> : <LienzoNeutro />}
    </div>,
    document.body,
  );
}
