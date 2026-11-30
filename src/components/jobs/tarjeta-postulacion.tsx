"use client";

import { BriefcaseBusiness, FileText, Mail } from "lucide-react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { rutaPostular, type TarjetaPostulacion } from "@/lib/jobs/postulacion";

export function esTarjetaPostulacion(card: unknown): card is TarjetaPostulacion {
  const c = card as Partial<TarjetaPostulacion> | null | undefined;
  return !!c && c.type === "job_application" && typeof c.applicationId === "string" && typeof c.jobId === "string";
}

export const enlaceDocumento = (applicationId: string, tipo: "cv" | "carta") => `/api/jobs/applications/${applicationId}/documento?tipo=${tipo}`;
export const enlacePostulante = (jobId: string, applicationId: string) => `/dashboard/profesional?mode=offer&tab=jobs&job=${jobId}&postulante=${applicationId}`;

/**
 * LA POSTULACIÓN COMO TARJETA EN MENSAJES (30-nov-2026). El CV y la carta van
 * como dos documentos aparte; debajo, las respuestas y la nota. Desde aquí se
 * le contesta a la persona en el mismo chat. Los documentos solo los abren
 * quien se postuló y el dueño del empleo (la API responde 404 a cualquier otro).
 */
export function TarjetaPostulacionMensaje({ card, mine }: { card: TarjetaPostulacion; mine: boolean }) {
  const en = useLocale() === "en";
  const documento = "flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl border border-[#d9e8f2] bg-white px-3 py-2 text-left text-[13px] font-bold text-[#162543] hover:bg-[#f5fafd]";
  return (
    <div data-testid="tarjeta-postulacion" data-application-id={card.applicationId} className="-mx-1 min-w-[15rem] max-w-full rounded-xl bg-[#f5fafd] p-3 text-[#162543] sm:min-w-[18rem]">
      <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[#007fae]">
        <BriefcaseBusiness className="h-3.5 w-3.5 shrink-0" aria-hidden />{en ? "Job application" : "Postulación"}
      </p>
      <p className="mt-1 break-words text-[15px] font-extrabold leading-snug">{card.jobTitle}</p>
      <div className="mt-2.5 grid gap-2">
        <a href={enlaceDocumento(card.applicationId, "cv")} target="_blank" rel="noopener noreferrer" data-testid="tarjeta-cv" className={documento}>
          <FileText className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />
          <span className="min-w-0"><span className="block text-[11px] font-semibold text-[#68778d]">{en ? "Resume" : "Currículum"}</span><span className="block break-words">{card.cv?.label}</span></span>
        </a>
        {card.letter && (
          <a href={enlaceDocumento(card.applicationId, "carta")} target="_blank" rel="noopener noreferrer" data-testid="tarjeta-carta" className={documento}>
            <Mail className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />
            <span className="min-w-0"><span className="block text-[11px] font-semibold text-[#68778d]">{en ? "Cover letter" : "Carta de presentación"}</span><span className="block break-words">{card.letter.label}</span></span>
          </a>
        )}
      </div>
      {card.answers?.length > 0 && (
        <dl className="mt-3 space-y-1.5 text-[13px]">
          {card.answers.map((r, i) => (
            <div key={i} className="min-w-0">
              <dt className="break-words text-[#52627a]">{r.pregunta}</dt>
              <dd className="break-words font-bold">{r.respuesta}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.note && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-white px-3 py-2 text-[13px] leading-5 text-[#43536b]">{card.note}</p>}
      <Link href={mine ? rutaPostular(card.jobId) : enlacePostulante(card.jobId, card.applicationId)}
        className={cn("mt-3 inline-flex min-h-10 items-center justify-center rounded-full border border-[#b9d9e8] bg-white px-4 text-[13px] font-bold text-[#007fae] hover:bg-[#f0f8fc]")}>
        {mine ? (en ? "View my application" : "Ver mi postulación") : (en ? "View in Applicants" : "Ver en Postulantes")}
      </Link>
    </div>
  );
}
