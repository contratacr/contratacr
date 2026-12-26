"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { FileText, Mail, MessageSquareText, UsersRound } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { regresoPorHistorial } from "@/lib/volver-por-historial";
import { invalidateAppData } from "@/lib/app-data-invalidation";
import { enlaceDocumento } from "@/components/jobs/tarjeta-postulacion";
import { ESTADOS_POSTULACION, etiquetaDeEstado, textoDeRespuesta, type RespuestaFiltro } from "@/lib/jobs/postulacion";

export type Postulante = {
  id: string; status: string; created_at: string; applicant_name: string;
  note?: string | null; answers?: RespuestaFiltro[] | null; cv_source?: string | null; letter_source?: string | null; conversation_id?: string | null;
  cover_letter?: string | null;
  /** Only for a client employer: it has no Mensajes with the applicant. */
  contacto?: { correo?: string; whatsapp?: string } | null;
};

function fecha(iso: string, en: boolean) {
  try { return new Date(iso).toLocaleDateString(en ? "en-US" : "es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Costa_Rica" }); } catch { return ""; }
}

const ENLACE = "inline-flex min-h-10 min-w-0 items-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-3.5 text-[13px] font-bold text-[#162543] hover:bg-[#f6f9fb]";

/**
 * «POSTULANTES» DE UN EMPLEO (30-nov-2026). Una lista para comparar: quién,
 * cuándo, su CV y su carta (dos documentos aparte), las respuestas, la nota y
 * el estado, que el empleador cambia aquí mismo. Cada cambio de estado le
 * llega a la persona en la campana y por push (lo avisa la base).
 */
export function Postulantes({ applications, resaltada }: { applications: Postulante[]; resaltada?: string | null }) {
  const en = useLocale() === "en";
  const [filas, setFilas] = useState(applications);
  useEffect(() => { queueMicrotask(() => setFilas(applications)); }, [applications]);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resaltadaRef = useRef<HTMLLIElement | null>(null);
  // Coming back from an applicant, the list returns to where it was left (RouteScrollReset), not to the highlighted row again.
  useEffect(() => { if (!regresoPorHistorial()) resaltadaRef.current?.scrollIntoView({ block: "center" }); }, []);
  const ordenadas = [...filas].sort((a, b) => b.created_at.localeCompare(a.created_at));

  async function cambiar(id: string, status: string) {
    const antes = filas.find((f) => f.id === id)?.status;
    setError(null);
    setGuardando(id);
    setFilas((actual) => actual.map((f) => (f.id === id ? { ...f, status } : f)));
    const response = await fetch(`/api/jobs/applications${en ? "?locale=en" : ""}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) }).catch(() => null);
    setGuardando(null);
    if (!response?.ok) {
      setFilas((actual) => actual.map((f) => (f.id === id ? { ...f, status: antes ?? f.status } : f)));
      setError(en ? "The status could not be changed. Try again." : "No se pudo cambiar el estado. Inténtelo nuevamente.");
      return;
    }
    invalidateAppData("jobs");
  }

  return (
    <section className="mt-5" data-testid="postulantes">
      <h3 className="flex items-center gap-2 text-[15px] font-extrabold"><UsersRound className="h-4 w-4 text-[#007fae]" aria-hidden />{en ? "Applicants" : "Postulantes"} <span className="text-[13px] font-semibold text-[#68778d]">{filas.length}</span></h3>
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
      {filas.length === 0 ? (
        <p className="mt-2 text-sm text-[#52627a]">{en ? "No applications yet. When someone applies, they appear here." : "Todavía no hay postulaciones. Cuando alguien se postule, aparece aquí."}</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {ordenadas.map((a) => {
            const retirada = a.status === "withdrawn";
            return (
              <li key={a.id} ref={a.id === resaltada ? resaltadaRef : undefined} data-postulante={a.id} data-estado={a.status}
                className={cn("min-w-0 rounded-xl border bg-white p-4", a.id === resaltada ? "border-[#009fd9] ring-2 ring-[#009fd9]/20" : "border-[#e5e7eb]")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-bold">{a.applicant_name}</p>
                    <p className="text-xs text-[#68778d]">{en ? "Applied on" : "Se postuló el"} {fecha(a.created_at, en)}</p>
                  </div>
                  {retirada ? (
                    <span className="rounded-full bg-[#f1f5f9] px-3 py-1 text-xs font-bold text-[#52627a]">{etiquetaDeEstado("withdrawn", en)}</span>
                  ) : (
                    <label className="min-w-0 text-xs font-semibold text-[#52627a]">
                      <span className="sr-only">{en ? "Status" : "Estado"}</span>
                      <select value={a.status} disabled={guardando === a.id} onChange={(e) => void cambiar(a.id, e.target.value)} data-testid="postulante-estado"
                        className="h-10 max-w-full rounded-full border border-[#d7e1ea] bg-white px-3 text-sm font-bold text-[#162543] outline-none focus:border-[#009fd9]">
                        {ESTADOS_POSTULACION.map((s) => <option key={s} value={s}>{etiquetaDeEstado(s, en)}</option>)}
                      </select>
                    </label>
                  )}
                </div>
                {!retirada && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {a.cv_source && <a href={enlaceDocumento(a.id, "cv")} target="_blank" rel="noopener noreferrer" className={ENLACE} data-testid="postulante-cv"><FileText className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />{en ? "Resume" : "CV"}</a>}
                    {a.letter_source && a.letter_source !== "none" && <a href={enlaceDocumento(a.id, "carta")} target="_blank" rel="noopener noreferrer" className={ENLACE} data-testid="postulante-carta"><Mail className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />{en ? "Cover letter" : "Carta de presentación"}</a>}
                    {a.contacto?.whatsapp && <a href={`https://wa.me/${a.contacto.whatsapp}`} target="_blank" rel="noopener noreferrer" className={ENLACE} data-testid="postulante-whatsapp"><MessageSquareText className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />WhatsApp</a>}
                    {a.contacto?.correo && <a href={`mailto:${a.contacto.correo}`} className={ENLACE} data-testid="postulante-correo"><Mail className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />{en ? "Email" : "Correo"}</a>}
                    {a.conversation_id && <Link href={`/mensajes?conversation=${a.conversation_id}`} className={ENLACE} data-testid="postulante-mensaje"><MessageSquareText className="h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />{en ? "Reply" : "Responder"}</Link>}
                  </div>
                )}
                {!retirada && !!a.answers?.length && (
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    {a.answers.map((r) => <div key={r.id} className="min-w-0"><dt className="break-words text-xs text-[#68778d]">{r.pregunta}</dt><dd className="break-words font-bold">{textoDeRespuesta(r, en)}</dd></div>)}
                  </dl>
                )}
                {!retirada && (a.note || a.cover_letter) && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-[#f8fafc] px-3 py-2 text-sm text-[#43536b]">{a.note || a.cover_letter}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
