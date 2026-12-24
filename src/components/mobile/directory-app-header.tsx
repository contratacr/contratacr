"use client";
import { volverAPantallaAnterior } from "@/lib/volver-por-historial";
import { CABECERA_BOTON, CABECERA_GLIFO } from "@/components/layout/cabecera";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocale } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";

// Cabecera de pantalla del directorio (estructura de Yelp, colores propios): flecha circular, título en negrita con
// subtítulo gris y un botón de ícono a la derecha. Sin `backHref` vuelve en el historial (y a «/» si no hay).
export function DirectoryAppHeader({ title, subtitle, right, backHref, className }: { title: string; subtitle?: string; right?: ReactNode; backHref?: string; className?: string }) {
  const locale = useLocale();
  const router = useRouter();
  const en = locale === "en";
  const label = en ? "Back" : "Volver";
  const boton = `${CABECERA_BOTON} -ml-2.5 -mr-3`;
  return (
    <header data-directory-app-header="" className={className ?? "flex min-h-16 items-center gap-2 px-4"}>
      {backHref ? (
        <Link href={backHref} aria-label={label} className={boton}><ArrowLeft className={CABECERA_GLIFO} aria-hidden /></Link>
      ) : (
        <button type="button" aria-label={label} onClick={() => volverAPantallaAnterior(() => router.push("/"))} className={boton}><ArrowLeft className={CABECERA_GLIFO} aria-hidden /></button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="break-words text-[19px] font-extrabold leading-6 text-[#162543]">{title}</h1>
        {subtitle ? <p className="break-words text-[13px] leading-snug text-[#162543]/60">{subtitle}</p> : null}
      </div>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </header>
  );
}
