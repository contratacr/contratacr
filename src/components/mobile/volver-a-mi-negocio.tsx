"use client";

import { useLayoutEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocale } from "next-intl";
import { vieneDeMiNegocio, volverHastaSalir } from "@/lib/volver-por-historial";

/** Whether Mensajes or Notificaciones was opened from «Mi negocio». Known before the paint: the history is written by then. */
export function useDesdeMiNegocio(): boolean {
  const [desde, setDesde] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the history of the tab is not known while rendering
  useLayoutEffect(() => { setDesde(vieneDeMiNegocio()); }, []);
  return desde;
}

/** The way back on a computer, where the site's bar has no arrow. On a phone the arrow is in the header (SectionHeaderTitle). */
export function VolverAMiNegocio() {
  const en = useLocale() === "en";
  return (
    <button type="button" data-volver-a-mi-negocio onClick={volverHastaSalir} className="mb-2 hidden min-h-10 items-center gap-2 self-start rounded-lg text-sm font-bold text-[#162543] hover:text-[#009FD9] lg:flex">
      <ArrowLeft aria-hidden className="h-5 w-5" />{en ? "My business" : "Mi negocio"}
    </button>
  );
}
