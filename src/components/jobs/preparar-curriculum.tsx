"use client";

import { FileUser, Mail, Sparkles } from "lucide-react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * «PREPARE SU POSTULACIÓN A ESTE EMPLEO», al inicio de «Postularme» y solo ahí (dueño 2026-12-24).
 * Dos caminos, los dos con el texto de la vacante en la mano (20-nov-2026): el CV con «Adaptar a una oferta» ya lleno y una
 * carta NUEVA dirigida a este puesto. No corre nada solo: la persona revisa cada cambio. Quien lo usa guarda antes lo escrito
 * en la postulación (postular-form.tsx), y la vuelta del generador cae en ella.
 * La vacante va por el almacenamiento de la sesión y no por la dirección: su texto no cabe en un enlace.
 */
export const VACANTE_PARA_CURRICULUM = "ccr:cv-vacante:v1";

export { MAX_TEXTO_VACANTE, textoDeLaVacante, type VacanteParaCurriculum } from "@/lib/cv/vacante-empleo";

const boton = "inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-full border border-[#b9d9e8] px-5 text-sm font-bold text-[#007fae] transition-colors disabled:opacity-60";

export function PrepararPostulacion({ tieneCv, ocupado, alIr }: { tieneCv: boolean; ocupado: boolean; alIr: (tipo: "cv" | "carta") => void }) {
  const en = useLocale() === "en";
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border border-[#d9e8f2] bg-white p-5 shadow-sm" data-testid="preparar-postulacion">
      <div className="flex min-w-0 gap-3">
        <span className="ccr-caja-icono grid h-10 w-10 shrink-0 place-items-center rounded-full"><FileUser className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-black leading-6 text-[#162543]">{en ? "Get your application ready for this job" : "Prepare su postulación a este empleo"}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-[#52627a]">
            {en
              ? "We tailor your resume and your cover letter to this job using your profile data. You review every change before accepting it."
              : "Adaptamos su currículum y su carta a este puesto con los datos de su perfil. Usted revisa cada cambio antes de aceptarlo."}
          </p>
        </div>
      </div>
      <div className="ccr-par-botones grid min-w-0 gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => alIr("cv")} disabled={ocupado} data-testid={tieneCv ? "postular-revisar-cv" : "postular-crear-cv"} className={cn(boton, "bg-[#eef8fd] hover:bg-[#e0f2fa]")}>
          <Sparkles className="h-4 w-4 shrink-0 max-sm:hidden" aria-hidden /><span className="min-w-0 break-words">{tieneCv ? (en ? "Review or update my resume" : "Revisar/actualizar mi CV") : (en ? "Create my resume" : "Crear mi CV")}</span>
        </button>
        <button type="button" onClick={() => alIr("carta")} disabled={ocupado} data-testid="postular-escribir-carta" className={cn(boton, "bg-white hover:bg-[#f0f8fc]")}>
          <Mail className="h-4 w-4 shrink-0 max-sm:hidden" aria-hidden /><span className="min-w-0 break-words">{en ? "Write a cover letter" : "Escribir carta de presentación"}</span>
        </button>
      </div>
    </section>
  );
}
