"use client";
import { ArrowLeft } from "lucide-react";
import { useLocale } from "next-intl";
import { CABECERA_BOTON, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { BARRA_ACCION_FIJA } from "@/components/ui/acciones-al-pie";
import { Skeleton } from "@/components/ui/content-loading";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { volverAPantallaAnterior } from "@/lib/volver-por-historial";

/**
 * The form's own header at once, with a working arrow, while its first step arrives (owner 2026-12-22: entry is immediate).
 * The header, the card and the bar with the buttons are the form's own boxes, in their place from the first frame (owner
 * 2026-12-23: never a blank screen, and the data fills in without moving anything); only what goes inside is a skeleton.
 */
export function FormLoading({ title, titleEn, subtitle, subtitleEn, fallback }: { title: string; titleEn: string; subtitle: string; subtitleEn: string; fallback: string }) {
  const en = useLocale() === "en";
  const router = useRouter();
  const text = en ? titleEn : title;
  const volver = () => volverAPantallaAnterior(() => router.push(fallback));
  return (
    // Only the card is "busy": the header above it is the real one, already final (it is not part of what loads).
    <section data-form-loading className="min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:px-6 lg:py-8">
      <header className="ccr-tope-seguro sticky top-0 z-20 border-b border-transparent bg-white lg:hidden">
        <div className={CABECERA_FILA_FICHA}>
          <button type="button" aria-label={en ? "Back" : "Volver"} onClick={volver} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}><ArrowLeft className={cn(CABECERA_GLIFO, "stroke-[2.4]")} /></button>
          <h1 className={CABECERA_TITULO}>{text}</h1>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-0 lg:py-0">
        <div className="mb-4 hidden items-center gap-3 lg:flex">
          <button type="button" aria-label={en ? "Back" : "Volver"} onClick={volver} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#162543] hover:bg-white"><ArrowLeft className="h-5 w-5" /></button>
          <div className="min-w-0"><p className="break-words text-2xl font-bold">{text}</p><p className="break-words text-sm text-[#65758c]">{en ? subtitleEn : subtitle}</p></div>
        </div>
        <div data-form-loading-card aria-busy="true" className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm">
          <div className="ccr-delayed-loading">
            <Skeleton immediate className="my-1 h-3 w-20 rounded-full" />
            <div className="mt-3 flex justify-around">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} immediate className="h-8 w-8 rounded-full" />)}</div>
            <Skeleton immediate className="mt-4 h-5 w-44 max-w-full rounded-full" />
            <Skeleton immediate className="mt-7 h-3 w-16 rounded-full" />
            <Skeleton immediate className="mt-2 h-11 w-full rounded-xl" />
            <Skeleton immediate className="mt-7 h-3 w-24 rounded-full" />
            <Skeleton immediate className="mt-2 h-11 w-full rounded-xl" />
          </div>
        </div>
        <div aria-hidden="true" className={cn(BARRA_ACCION_FIJA, "z-20 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 sm:-mx-6 sm:sticky sm:bottom-0 sm:mt-5 sm:flex sm:justify-end sm:px-6 sm:pb-4")}>
          <div className="ccr-delayed-loading flex w-full gap-2 sm:justify-end">
            <Skeleton immediate className="h-12 flex-1 rounded-full sm:w-28 sm:flex-none" />
            <Skeleton immediate className="h-12 flex-1 rounded-full sm:w-32 sm:flex-none" />
          </div>
        </div>
      </div>
    </section>
  );
}
