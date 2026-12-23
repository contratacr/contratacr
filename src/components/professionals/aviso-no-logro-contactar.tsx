"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

// AL VOLVER DE UN CONTACTO (2026-12-16; más discreto desde 2026-12-23): una franja baja, sin botón azul, para no tapar la ficha ni
// competir con su acción principal. No afirma que el contacto falló, porque no se sabe. Si salió a WhatsApp, deja abrirlo de nuevo. Cuándo sale:
// src/hooks/use-volver-de-contacto.ts. El texto parte en dos renglones si no cabe; nada se corta.
const ENLACE = "inline-block py-1.5 font-bold text-[#007fae] underline underline-offset-4";

export function AvisoNoLogroContactar({ href, whatsapp, onCerrar }: { href: string; whatsapp?: string; onCerrar: () => void }) {
  const t = useTranslations("profile");
  return (
    <div
      role="status"
      data-aviso="mas-opciones"
      className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-40 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-[#e5e7eb] bg-white py-1 pl-4 pr-1 shadow-lg lg:bottom-6"
    >
      <p className="min-w-0 flex-1 text-[13px] leading-snug text-[#162543]">
        {whatsapp ? t("masOpciones.whatsapp") : t("masOpciones.texto")}{" "}
        {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-whatsapp-de-nuevo className={`${ENLACE} mr-3`}>{t("masOpciones.deNuevo")}</a>}
        <Link href={href} className={ENLACE}>{t("masOpciones.boton")}</Link>
      </p>
      <button type="button" aria-label={t("cerrar")} onClick={onCerrar} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#68778d]">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
