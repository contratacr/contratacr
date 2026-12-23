"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { usePathname } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { useNativeApp } from "@/hooks/use-native-app";
import { llevaBotonDelAsistente } from "@/lib/asistente/donde-se-muestra";
import { cn } from "@/lib/utils";

/** El asistente en la cabecera de la web del teléfono, junto al menú (dueño 2026-12-22: suelto pasaba desapercibido y tapaba
 *  tarjetas). La app lo lleva al centro de la barra de abajo y la computadora, en la esquina (lanzador.tsx). */
export function BotonDelAsistente({ className }: { className?: string }) {
  const t = useTranslations("header");
  const nativeApp = useNativeApp();
  const pathname = usePathname();
  const seccion = useSearchParams().get("tab");
  if (useSiteFeatures().directorySections.length === 0 || nativeApp || !llevaBotonDelAsistente(pathname, seccion)) return null;
  return (
    <button type="button" data-asistente-cabecera aria-label={t("assistant")} aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event("contratacr:open-ai"))}
      className={cn("ccr-boton-tactil grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-gray-50 lg:hidden", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 6 KB, tamaño fijo */}
      <img src="/brand/ai-assistant-robot.webp" alt="" width={42} height={42} draggable={false} className="h-[42px] w-[42px] max-w-none select-none object-contain" />
    </button>
  );
}
