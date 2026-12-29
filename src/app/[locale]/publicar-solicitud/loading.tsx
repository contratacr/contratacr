"use client";
import { volverAPantallaAnterior } from "@/lib/volver-por-historial";
import { CABECERA_TITULO } from "@/components/layout/cabecera";

import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Skeleton } from "@/components/ui/content-loading";
import { RayitasDePasos } from "@/components/ui/pasos-en-cabecera";
import { useSiteFeatures } from "@/components/site-features";

// En pocos pasos: el pedido en una frase, las preguntas, lo opcional y revisar (publish-project-modal.tsx).
// Con REQUEST_SENTENCE_ENABLED apagado: servicio, tres preguntas, dónde, detalles y revisar (publish-project-modal-anterior.tsx).
const PASOS = 4;
const PASOS_SIN_SERVICIO = 7;

export default function LoadingProject() {
  const t = useTranslations("publicarProyecto");
  const router = useRouter();
  const features = useSiteFeatures();
  const porPasos = features.directorySections.length > 0;
  const enFrase = features.requestSentence;
  return (
    <section aria-busy="true" className="ccr-tope-seguro fixed inset-0 z-[100] flex flex-col bg-white sm:inset-auto sm:relative sm:min-h-[60vh]">
      <header className="relative flex min-h-16 shrink-0 items-center justify-center border-b border-[#e5e7eb] bg-white px-14 py-2 text-center">
        <button type="button" aria-label={t("dismiss")} onClick={() => volverAPantallaAnterior(() => router.push("/"))} className="absolute left-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center"><ArrowLeft className="h-6 w-6 stroke-[2.5]" /></button>
        <h2 className={CABECERA_TITULO}>{t("title")}</h2>
        {porPasos && <RayitasDePasos paso={1} total={enFrase ? PASOS : PASOS_SIN_SERVICIO} lugar="cabecera" />}
      </header>
      {enFrase ? (
        <div className="mx-auto w-full max-w-2xl overflow-hidden px-4 pt-5" aria-hidden="true">
          {/* «¿Busca contratar personal?», above the question. */}
          <Skeleton immediate className="mb-5 h-4 w-72 max-w-full rounded-full" />
          <Skeleton immediate className="h-6 w-44 max-w-full rounded-full" />
          <Skeleton immediate className="mt-3 h-[88px] w-full rounded-xl" />
          <Skeleton immediate className="mt-12 h-4 w-28 rounded-full" />
          <div className="mt-2 grid grid-cols-2 gap-3">
            <Skeleton immediate className="h-12 w-full rounded-xl" />
            <Skeleton immediate className="h-12 w-full rounded-xl" />
          </div>
          <Skeleton immediate className="mt-6 h-6 w-60 max-w-full rounded-full" />
          <Skeleton immediate className="mt-3 h-12 w-full rounded-full" />
          <div className="mt-6">
            {["w-24", "w-20", "w-36", "w-16"].map((width, row) => (
              <div key={row} className="flex h-[57px] items-center gap-3 border-b border-[#eef2f6]">
                <Skeleton immediate className="h-9 w-9 shrink-0 rounded-full" />
                <Skeleton immediate className={`h-4 rounded-full ${width}`} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-2xl overflow-hidden px-4 pt-5" aria-hidden="true">
          <Skeleton immediate className="h-6 w-60 max-w-full rounded-full" />
          <Skeleton immediate className="mt-4 h-12 w-full rounded-full" />
          <Skeleton immediate className="mt-12 h-4 w-28 rounded-full" />
          <div className="mt-2">
            {["w-24", "w-20", "w-36", "w-16", "w-40", "w-24"].map((width, row) => (
              <div key={row} className="flex h-[57px] items-center gap-3 border-b border-[#eef2f6]">
                <Skeleton immediate className="h-9 w-9 shrink-0 rounded-full" />
                <Skeleton immediate className={`h-4 rounded-full ${width}`} />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
