"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

const COPY = {
  es: {
    pregunta: "¿Sigue disponible?", preguntaTexto: "Si confirma, no volvemos a preguntarle por este empleo.", si: "Sí, sigue disponible", cerrar: "Ya no, cerrar el empleo",
    fuera: "Este empleo no se ve en Empleos", fueraTexto: "Las postulaciones que recibió siguen guardadas.", publicar: "Volver a publicar",
    confirmado: "Gracias. Su empleo sigue publicado.", publicado: "Su empleo ya está publicado otra vez.", cerrado: "Su empleo quedó cerrado.", revision: "Un administrador lo está revisando. Le avisaremos cuando se publique.",
    una: "Tiene una postulación sin revisar.", varias: (n: number) => `Tiene ${n} postulaciones sin revisar.`, ver: "Ver las postulaciones", fallo: "No se pudo guardar. Inténtelo de nuevo.",
  },
  en: {
    pregunta: "Is it still open?", preguntaTexto: "If you confirm, we won't ask you about this job again.", si: "Yes, it is still open", cerrar: "No, close the job",
    fuera: "This job is not showing in Jobs", fueraTexto: "The applications you received are still saved.", publicar: "Publish again",
    confirmado: "Thank you. Your job is still published.", publicado: "Your job is published again.", cerrado: "Your job is closed.", revision: "An administrator is reviewing it. We'll let you know when it is published.",
    una: "You have one application to review.", varias: (n: number) => `You have ${n} applications to review.`, ver: "View the applications", fallo: "It could not be saved. Please try again.",
  },
} as const;
type Hecho = "confirmado" | "publicado" | "cerrado" | "revision";

/** One answer to the question of the round, or one tap to publish it again. */
export function EmpleoDisponible({ jobId, titulo, estado, enRevision, sinRevisar, panel }: { jobId: string; titulo: string; estado: "publicado" | "sin_publicar"; enRevision: boolean; sinRevisar: number; panel: string }) {
  const t = COPY[useLocale() === "en" ? "en" : "es"];
  const [hecho, setHecho] = useState<Hecho | null>(enRevision ? "revision" : null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  async function guardar(que: string, cuerpo: Record<string, string>, queda: Hecho) {
    if (ocupado) return;
    setOcupado(que); setFallo(null);
    try {
      const r = await fetch("/api/jobs/posts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: jobId, ...cuerpo }) });
      const datos = await r.json().catch(() => null) as { status?: string; error?: string } | null;
      if (!r.ok) setFallo(datos?.error ?? t.fallo);
      else setHecho(datos?.status === "pending_review" ? "revision" : queda);
    } catch { setFallo(t.fallo); } finally { setOcupado(null); }
  }

  return (
    <section className="mx-auto w-full max-w-xl px-4 pb-16 pt-6" data-empleo-disponible={hecho ?? estado}>
      <div className="rounded-2xl border border-[#d7e1ea] bg-white p-5">
        <p className="break-words text-sm font-semibold text-[#526277]">{titulo}</p>
        {hecho ? <p role="status" className="mt-2 text-lg font-extrabold text-[#162543]">{t[hecho]}</p> : (
          <>
            <h1 className="mt-2 text-xl font-extrabold text-[#162543]">{estado === "publicado" ? t.pregunta : t.fuera}</h1>
            <p className="mt-1 text-[15px] leading-relaxed text-[#526277]">{estado === "publicado" ? t.preguntaTexto : t.fueraTexto}</p>
            <div className="mt-5 grid gap-2.5">
              {estado === "publicado" ? (
                <>
                  <Button type="button" size="lg" className="h-12 w-full" loading={ocupado === "si"} disabled={ocupado !== null} onClick={() => void guardar("si", { action: "sigue_disponible" }, "confirmado")}>{t.si}</Button>
                  <Button type="button" size="lg" variant="outline" className="h-12 w-full" loading={ocupado === "cerrar"} disabled={ocupado !== null} onClick={() => void guardar("cerrar", { status: "closed" }, "cerrado")}>{t.cerrar}</Button>
                </>
              ) : <Button type="button" size="lg" className="h-12 w-full" loading={ocupado === "publicar"} disabled={ocupado !== null} onClick={() => void guardar("publicar", { status: "published" }, "publicado")}>{t.publicar}</Button>}
            </div>
          </>
        )}
        {fallo && <p role="alert" className="mt-3 text-sm text-red-700">{fallo}</p>}
        {sinRevisar > 0 && (
          <p className="mt-5 border-t border-[#eef1f5] pt-4 text-[15px] text-[#162543]">
            {sinRevisar === 1 ? t.una : t.varias(sinRevisar)}{" "}
            <Link href={panel} className="font-bold text-[#007fae] underline-offset-2 hover:underline">{t.ver}</Link>
          </p>
        )}
      </div>
    </section>
  );
}
