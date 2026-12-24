"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ContrataCRLogo } from "@/components/brand/brand-logo";
import { EscenaNavidena } from "@/components/landing/escena-navidena";
import { VentanaDeDecision } from "@/components/ui/ventana-de-decision";
import { hayAlguienEnTurno, tomarElTurno } from "@/lib/turno-en-pantalla";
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
  useEffect(() => {
    const ahora = Date.now();
    // Automated browsers: it would cover every test of these two days (its own spec turns this off).
    if (ahora < DESDE || ahora >= HASTA || navigator.webdriver) return;
    try { if (localStorage.getItem(VISTO)) return; } catch { return; }
    const ocupada = () => hayAlguienEnTurno() || document.visibilityState !== "visible" || document.documentElement.classList.contains("ccr-native-first-run-pending") || [...document.querySelectorAll('[role="dialog"],[data-cookie-banner],.ccr-seguimiento-servicio')].some(seVe);
    const id = window.setInterval(() => {
      if (ocupada()) return;
      window.clearInterval(id);
      // It keeps the turn for the rest of this visit: closing it must not bring up "¿Contrató a …?" right after.
      tomarElTurno();
      setListo(true);
    }, 1_500);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => { if (listo) try { localStorage.setItem(VISTO, "1"); } catch { /* sin almacenamiento */ } }, [listo]);
  if (!listo) return null;
  const salir = () => setListo(false);
  return (
    <VentanaDeDecision etiqueta={t("titulo")} cerrar={t("cerrar")} onCerrar={salir} tocarAfuera atributos={{ "data-saludo-navideno": "" }}
      claseFondo="ccr-navidad-fondo bg-[#050d20]/70" className="ccr-navidad-tarjeta overflow-hidden rounded-[28px] p-0" claseX="bg-[#07142f]/70 text-white hover:bg-[#07142f]">
      {() => (
        <>
          <EscenaNavidena />
          <div className="px-6 pb-6 pt-5 text-center">
            <h2 className="text-[28px] font-extrabold leading-tight text-[#162543]">{t("titulo")}</h2>
            <p className="mx-auto mt-2.5 max-w-[320px] text-[15.5px] leading-relaxed text-[#43536b]">{t("texto")}</p>
            <button type="button" onClick={salir} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#009FD9] px-6 text-[16px] font-bold text-white">{t("boton")}</button>
            {/* Al ancho del logo: el gorro se ancla a la izquierda de esta caja; estirada, quedaba lejos del símbolo. */}
            <ContrataCRLogo className="mx-auto mt-5 w-fit" />
          </div>
        </>
      )}
    </VentanaDeDecision>
  );
}
