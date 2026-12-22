"use client";
import { ArrowLeft } from "lucide-react";
import { useLocale } from "next-intl";
import { CABECERA_BOTON, CABECERA_FILA_CENTRADA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { Skeleton } from "@/components/ui/content-loading";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { volverAPantallaAnterior } from "@/lib/volver-por-historial";

/** The form's own header at once, with a working arrow, while its first step arrives (owner 2026-12-22: entry is immediate). */
export function FormLoading({ title, titleEn, fallback }: { title: string; titleEn: string; fallback: string }) {
  const en = useLocale() === "en";
  const router = useRouter();
  const text = en ? titleEn : title;
  return (
    <section aria-busy="true" data-form-loading className="min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:px-6 lg:py-8">
      <header className="ccr-tope-seguro sticky top-0 z-20 border-b border-transparent bg-white lg:hidden">
        <div className={CABECERA_FILA_CENTRADA}>
          <button type="button" aria-label={en ? "Back" : "Volver"} onClick={() => volverAPantallaAnterior(() => router.push(fallback))} className={cn("absolute left-4 top-1/2 -translate-y-1/2", CABECERA_BOTON)}><ArrowLeft className={cn(CABECERA_GLIFO, "stroke-[2.4]")} /></button>
          <h1 className={cn(CABECERA_TITULO, "text-center")}>{text}</h1>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-0 lg:py-0">
        <p className="mb-4 hidden text-2xl font-bold lg:block">{text}</p>
        <div className="ccr-delayed-loading space-y-4" aria-hidden="true">
          <Skeleton immediate className="h-3 w-20 rounded-full" />
          <Skeleton immediate className="h-1.5 w-full rounded-full" />
          <Skeleton immediate className="mt-6 h-6 w-60 max-w-full rounded-full" />
          <Skeleton immediate className="h-12 w-full rounded-2xl" />
          <Skeleton immediate className="h-28 w-full rounded-2xl" />
        </div>
      </div>
    </section>
  );
}
