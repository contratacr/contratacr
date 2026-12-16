"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

// «¿NO LOGRÓ CONTACTAR…?» (2026-12-16): aviso flotante que sale al volver de
// WhatsApp. El texto se adapta a quién se intentó contactar: un profesional,
// un negocio del directorio o, sin contexto, una forma general.
// En teléfono el botón baja debajo del texto a todo el ancho y la ✕ queda
// arriba a la derecha; desde sm va en la misma línea. Nada se corta.
export type ContextoAvisoContacto = "profesional" | "negocio" | null;

export function AvisoNoLogroContactar({
  contexto,
  href,
  onCerrar,
}: {
  contexto: ContextoAvisoContacto;
  href: string;
  onCerrar: () => void;
}) {
  const t = useTranslations("profile");
  const clave = contexto ?? "general";
  return (
    <div
      data-aviso="no-logro-contactar"
      data-contexto={clave}
      className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-40 mx-auto flex max-w-md flex-col gap-2 rounded-2xl border border-[#e5e7eb] bg-white p-3 shadow-lg sm:flex-row sm:items-center sm:gap-3 sm:pr-10 lg:bottom-6"
    >
      <div className="min-w-0 flex-1 pr-7 sm:pr-0">
        <p className="text-sm font-bold leading-snug text-[#162543]">{t(`noLogroContactar.${clave}.titulo`)}</p>
        <p className="mt-0.5 text-xs leading-snug text-[#5b6b82]">{t(`noLogroContactar.${clave}.texto`)}</p>
      </div>
      <Link
        href={href}
        className="w-full rounded-xl bg-[#009FD9] px-3 py-2 text-center text-xs font-bold text-white sm:w-auto sm:shrink-0"
      >
        {t("noLogroContactar.boton")}
      </Link>
      <button
        type="button"
        aria-label={t("cerrar")}
        onClick={onCerrar}
        className="absolute right-2 top-2 p-1 text-[#68778d]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
