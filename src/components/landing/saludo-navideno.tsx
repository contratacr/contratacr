"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { hayAlguienEnTurno, alCambiarElTurno } from "@/lib/turno-en-pantalla";

/** 24 y 25 de diciembre de 2026, hora de Costa Rica. */
const DESDE = Date.UTC(2026, 11, 24, 6), HASTA = Date.UTC(2026, 11, 26, 6);
const VISTO = "ccr:saludo-navidad-2026";

/** El menú cerrado también está en la página, escondido. */
const seVe = (el: Element) => (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? el.getClientRects().length > 0) && !el.closest("[inert],[aria-hidden=true]");

/**
 * SALUDO DE NAVIDAD (dueño, 2026-12-23): una tarjeta pequeña en la portada, una sola vez por persona. No tapa la página ni pide
 * nada. Espera a que la portada esté quieta y cede el lugar a la bienvenida de la app, las cookies y los demás avisos.
 */
export function SaludoNavideno() {
  const t = useTranslations("saludoNavideno");
  const [listo, setListo] = useState(false);
  const turnoAjeno = useSyncExternalStore(alCambiarElTurno, hayAlguienEnTurno, () => false);
  useEffect(() => {
    const ahora = Date.now();
    if (ahora < DESDE || ahora >= HASTA) return;
    try { if (localStorage.getItem(VISTO)) return; } catch { return; }
    const ocupada = () => document.visibilityState !== "visible" || document.documentElement.classList.contains("ccr-native-first-run-pending") || [...document.querySelectorAll('[role="dialog"],[data-cookie-banner],.ccr-seguimiento-servicio')].some(seVe);
    const id = window.setInterval(() => {
      if (ocupada()) return;
      window.clearInterval(id);
      setListo(true);
    }, 2_500);
    return () => window.clearInterval(id);
  }, []);
  const visible = listo && !turnoAjeno;
  useEffect(() => { if (visible) try { localStorage.setItem(VISTO, "1"); } catch { /* sin almacenamiento */ } }, [visible]);
  if (!visible) return null;
  return (
    <div role="status" data-saludo-navideno="" className="ccr-entrada fixed inset-x-4 z-40 mx-auto flex max-w-md items-start gap-2 rounded-2xl border border-[#e5e7eb] bg-white py-3 pl-4 pr-1 shadow-lg"
      style={{ bottom: "calc(max(var(--ccr-native-live-bottom-nav-height, 0px), max(env(safe-area-inset-bottom), 1rem)) + 12px)" }}>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold leading-snug text-[#162543]">{t("titulo")}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-[#5b6b82]">{t("texto")}</p>
      </div>
      <button type="button" aria-label={t("cerrar")} onClick={() => setListo(false)} className="-my-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#68778d]"><X className="h-4 w-4" aria-hidden /></button>
    </div>
  );
}
