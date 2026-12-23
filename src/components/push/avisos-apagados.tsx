"use client";

import { useSyncExternalStore } from "react";
import { BellOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { escucharPermisoDeAvisos, leerPermisoDeAvisos, pedirAvisosAhora, permisoDeAvisosEnServidor } from "@/lib/push-permiso";

/**
 * Tarjeta fija en Notificaciones, solo en la app y solo si el teléfono las tiene apagadas. No insiste ni tapa nada:
 * es el lugar donde quien dijo que no puede cambiar de opinión.
 */
export function AvisosApagados({ className }: { className?: string }) {
  const permiso = useSyncExternalStore(escucharPermisoDeAvisos, leerPermisoDeAvisos, permisoDeAvisosEnServidor);
  const t = useTranslations("pushPrompt");
  if (permiso !== "negado" && permiso !== "sin-preguntar") return null;
  return (
    <div data-testid="avisos-apagados" className={cn("flex shrink-0 items-center gap-3 rounded-2xl border border-[#cfe9f5] bg-[#f1fafe] p-3.5", className)}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-[#009FD9]"><BellOff className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-bold leading-tight text-[#162543]">{t("offTitle")}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-[#52627a]">{t("offBody")}</span>
      </span>
      <button type="button" onClick={pedirAvisosAhora} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#009FD9] px-4 text-[14px] font-bold text-white transition active:scale-[0.98]">
        {t("offAction")}
      </button>
    </div>
  );
}
