"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { abrirVentanaDelAsistente } from "@/lib/asistente/eventos";
import { ESPERA_DEL_GLOBITO_MS, GLOBITO_CERRADO, GLOBITO_VISTO, globitoDescansa, sugerenciaDelRobot } from "@/lib/asistente/sugerencia-del-robot";

// El menú y otras ventanas cerradas siguen en la página, escondidas: solo cuentan las que se ven.
const seVe = (el: Element) => typeof el.checkVisibility !== "function" || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const ocupada = () => {
  const el = document.activeElement;
  return !!el?.matches("input, textarea, select, [contenteditable='true']") || [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].some(seVe);
};

/** Lo que el robot ofrece en esta página, una vez por visita (reglas en lib/asistente/sugerencia-del-robot.ts). Se monta por página. */
export function GlobitoDelRobot({ ruta, oculto }: { ruta: string; oculto: boolean }) {
  const t = useTranslations("robotDelAsistente");
  const [visible, setVisible] = useState(false);
  const cual = sugerenciaDelRobot(ruta);
  useEffect(() => {
    if (!cual) return;
    const computadora = window.matchMedia("(min-width: 1024px)");
    // Mientras la persona escribe o tiene una ventana abierta se espera; nunca le sale encima.
    const reloj = window.setInterval(() => {
      if (!computadora.matches || document.visibilityState !== "visible" || ocupada()) return;
      window.clearInterval(reloj);
      try {
        if (window.sessionStorage.getItem(GLOBITO_VISTO) || globitoDescansa(window.localStorage.getItem(GLOBITO_CERRADO), Date.now())) return;
        window.sessionStorage.setItem(GLOBITO_VISTO, "1");
      } catch { return; /* sin almacenamiento saldría en cada página: mejor nunca */ }
      setVisible(true);
    }, ESPERA_DEL_GLOBITO_MS);
    return () => window.clearInterval(reloj);
  }, [cual]);
  if (!cual || !visible || oculto) return null;
  return (
    <div data-globito-del-robot className="fixed right-[7.5rem] z-[35] flex max-w-[17rem] items-start rounded-2xl rounded-br-md border border-[#d7e8f2] bg-white shadow-[0_12px_28px_-12px_rgba(22,37,67,0.35)] max-lg:hidden print:hidden">
      <button type="button" onClick={() => { setVisible(false); abrirVentanaDelAsistente({ texto: t(`${cual}.pregunta`), desde: null }); }}
        className="min-h-11 flex-1 rounded-2xl py-3 pl-4 pr-1 text-left text-[15px] font-semibold leading-snug text-[#162543] hover:text-[#007fae]">
        {t(`${cual}.texto`)}
      </button>
      <button type="button" aria-label={t("cerrar")} onClick={() => { setVisible(false); try { window.localStorage.setItem(GLOBITO_CERRADO, String(Date.now())); } catch { /* ya no sale en esta visita */ } }}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#68778d] hover:text-[#162543]">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
