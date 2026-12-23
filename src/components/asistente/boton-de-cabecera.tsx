"use client";

import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { usePathname } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { useNativeApp } from "@/hooks/use-native-app";
import { llevaBotonDelAsistente } from "@/lib/asistente/donde-se-muestra";
import { cn } from "@/lib/utils";

/** El asistente en la cabecera de la web del teléfono, junto al menú, con el mismo ícono de la app (dueño 2026-12-22: suelto pasaba desapercibido y tapaba
 *  tarjetas). La app lo lleva como ícono en la barra de abajo y la computadora, en la esquina (lanzador.tsx). */
export function BotonDelAsistente({ className }: { className?: string }) {
  const t = useTranslations("header");
  const nativeApp = useNativeApp();
  const pathname = usePathname();
  const seccion = useSearchParams().get("tab");
  if (useSiteFeatures().directorySections.length === 0 || nativeApp || !llevaBotonDelAsistente(pathname, seccion)) return null;
  return (
    <button type="button" data-asistente-cabecera aria-label={t("assistant")} aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event("contratacr:open-ai"))}
      className={cn("ccr-boton-tactil grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#1A2744] transition-colors hover:bg-[#f3f4f6] hover:text-[#009FD9] lg:hidden", className)}>
      <Sparkles className="h-5 w-5" aria-hidden />
    </button>
  );
}
