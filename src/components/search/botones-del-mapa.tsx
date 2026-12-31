"use client";

import { Loader2, LocateFixed } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * Phones: «Buscar en esta zona» and, beside it, the square button that goes to where the person is. Painted with the map's
 * box from the first frame, the loading frame included (owner 2026-12-31). A tap before the map is ready is kept and
 * answered then (src/lib/maps/pedidos-al-mapa.ts).
 */
export function BotonesDelMapa({ buscando = false, soloMapa = false, onZona, onUbicacion }: { buscando?: boolean; soloMapa?: boolean; onZona?: () => void; onUbicacion?: () => void }) {
  const t = useTranslations("searchLayout");
  return (
    <div className={`ccr-search-area-pill pointer-events-none fixed inset-x-0 ${soloMapa ? "top-[calc(env(safe-area-inset-top)+138px)]" : "top-[calc(var(--ccr-native-header-height,124px)+0.75rem)]"} z-40 flex justify-center gap-2 px-4 lg:hidden`}>
      <button
        type="button"
        data-search-this-area
        onClick={onZona}
        disabled={buscando}
        className="pointer-events-auto inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[5px] bg-white px-3.5 py-1.5 text-[14px] font-semibold leading-tight text-[#162543] shadow-[0_1px_6px_rgba(15,23,42,0.22)] active:bg-[#f1f5f9] disabled:opacity-70"
      >
        {buscando && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#009FD9]" aria-hidden />}
        <span className="break-words">{buscando ? t("searching") : t("searchArea")}</span>
      </button>
      <button
        type="button"
        data-locate-me
        onClick={onUbicacion}
        aria-label={t("centerOnMe")}
        className="pointer-events-auto grid min-h-9 w-9 shrink-0 place-items-center self-stretch rounded-[5px] bg-white text-[#0a7cff] shadow-[0_1px_6px_rgba(15,23,42,0.22)] active:bg-[#f1f5f9]"
      >
        <LocateFixed className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
      </button>
    </div>
  );
}
