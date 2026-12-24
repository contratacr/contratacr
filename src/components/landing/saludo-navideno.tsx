"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ContrataCRLogo } from "@/components/brand/brand-logo";
import { EscenaNavidena } from "@/components/landing/escena-navidena";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { hayAlguienEnTurno, alCambiarElTurno } from "@/lib/turno-en-pantalla";
import "./saludo-navideno.css";

/** 24 y 25 de diciembre de 2026, hora de Costa Rica. */
const DESDE = Date.UTC(2026, 11, 24, 6), HASTA = Date.UTC(2026, 11, 26, 6);
const VISTO = "ccr:saludo-navidad-2026:ventana";

/** El menú cerrado también está en la página, escondido. */
const seVe = (el: Element) => (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? el.getClientRects().length > 0) && !el.closest("[inert],[aria-hidden=true]");

/**
 * CHRISTMAS GREETING (owner, 2026-12-24): a window on the home with a lit tree, once per person. It waits until the home is
 * quiet and gives way to the app's welcome, the cookies and the other notices. It closes with the X, the button, a tap
 * outside, Escape or the phone's back gesture.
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
    }, 1_500);
    return () => window.clearInterval(id);
  }, []);
  const visible = listo && !turnoAjeno;
  useEffect(() => { if (visible) try { localStorage.setItem(VISTO, "1"); } catch { /* sin almacenamiento */ } }, [visible]);
  if (!visible) return null;
  return <Ventana titulo={t("titulo")} texto={t("texto")} boton={t("boton")} cerrar={t("cerrar")} onCerrar={() => setListo(false)} />;
}

function Ventana({ titulo, texto, boton, cerrar, onCerrar }: { titulo: string; texto: string; boton: string; cerrar: string; onCerrar: () => void }) {
  const botonRef = useRef<HTMLButtonElement | null>(null);
  const salir = useRef(onCerrar);
  useEffect(() => { salir.current = onCerrar; });
  useCerrarConAtras(true, onCerrar);
  useEffect(() => {
    const soltar = lockBodyScroll();
    const antes = document.activeElement as HTMLElement | null;
    botonRef.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") salir.current(); };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("keydown", tecla); soltar(); antes?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="ccr-navidad-fondo fixed inset-0 z-[10060] grid touch-none place-items-center bg-[#050d20]/70 p-5" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="saludo-navideno-titulo" data-saludo-navideno="" className="ccr-navidad-tarjeta relative w-full max-w-[400px] overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)]">
        <EscenaNavidena />
        <button type="button" aria-label={cerrar} onClick={onCerrar} className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-[#07142f]/70 text-white"><X className="h-5 w-5" aria-hidden /></button>
        <div className="px-6 pb-6 pt-5 text-center">
          <h2 id="saludo-navideno-titulo" className="text-[28px] font-extrabold leading-tight text-[#162543]">{titulo}</h2>
          <p className="mx-auto mt-2.5 max-w-[320px] text-[15.5px] leading-relaxed text-[#43536b]">{texto}</p>
          <button ref={botonRef} type="button" onClick={onCerrar} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#009FD9] px-6 text-[16px] font-bold text-white outline-none focus-visible:ring-4 focus-visible:ring-[#009FD9]/30">{boton}</button>
          <ContrataCRLogo className="mt-5 justify-center" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
