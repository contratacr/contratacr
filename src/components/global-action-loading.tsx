"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * Aviso «Cerrando sesión…». Vive SOLO en la página desde la que se sale
 * (16-dic-2026): el navegador mantiene ese cuadro en pantalla hasta que la
 * portada pinta su primer cuadro, así que el aviso se ve UNA vez y se pasa
 * directo a la portada. Antes la portada lo volvía a encender al hidratar
 * (una marca guardada en la pestaña) y se veía: aviso → portada → aviso → portada.
 */
export function GlobalActionLoading() {
  const [signingOut, setSigningOut] = useState(false);
  const t = useTranslations("loading");

  useEffect(() => {
    const showSigningOut = () => setSigningOut(true);
    window.addEventListener("contratacr:signing-out", showSigningOut);
    return () => window.removeEventListener("contratacr:signing-out", showSigningOut);
  }, []);

  if (!signingOut) return null;

  // Por encima de todo, también del menú completo del teléfono (z 10060).
  return (
    <div data-cerrando-sesion className="fixed inset-0 z-[20000] grid place-items-center bg-white px-6" role="status" aria-live="assertive" aria-busy="true">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#009FD9]" aria-hidden />
        <p className="text-sm font-extrabold text-[#162543]">{t("signingOut")}</p>
      </div>
    </div>
  );
}
