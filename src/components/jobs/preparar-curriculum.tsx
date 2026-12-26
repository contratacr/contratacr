"use client";

import { Sparkles } from "lucide-react";
import { useLocale } from "next-intl";

/**
 * «Adaptar mi CV a este empleo» y «Escribir una carta para este empleo», cada uno en su paso de «Postularme» y solo ahí (dueño
 * 2026-12-24 y 2026-12-26: antes iban juntos arriba, con todo lo demás a la vista). Los dos llevan el texto de la vacante: el CV
 * abre «Adaptar a una oferta» ya lleno y la carta es una NUEVA dirigida a este puesto. No corre nada solo: la persona revisa cada
 * cambio. Quien lo usa guarda antes lo escrito en la postulación (postular-form.tsx), y la vuelta del generador cae en ella.
 * La vacante va por el almacenamiento de la sesión y no por la dirección: su texto no cabe en un enlace.
 */
export const VACANTE_PARA_CURRICULUM = "ccr:cv-vacante:v1";

export { MAX_TEXTO_VACANTE, textoDeLaVacante, type VacanteParaCurriculum } from "@/lib/cv/vacante-empleo";

export function PrepararDocumento({ tipo, tieneCv, ocupado, alIr }: { tipo: "cv" | "carta"; tieneCv: boolean; ocupado: boolean; alIr: (tipo: "cv" | "carta") => void }) {
  const en = useLocale() === "en";
  const texto = tipo === "carta"
    ? (en ? "Write a letter for this job" : "Escribir una carta para este empleo")
    : tieneCv ? (en ? "Tailor my resume to this job" : "Adaptar mi CV a este empleo") : (en ? "Create my resume" : "Crear mi CV");
  return (
    <div data-testid="preparar-postulacion">
      <button type="button" onClick={() => alIr(tipo)} disabled={ocupado} data-testid={tipo === "carta" ? "postular-escribir-carta" : tieneCv ? "postular-revisar-cv" : "postular-crear-cv"}
        className="inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-2 rounded-full border border-[#b9d9e8] bg-[#eef8fd] px-5 py-2 text-sm font-bold text-[#007fae] transition-colors hover:bg-[#e0f2fa] disabled:opacity-60">
        <Sparkles className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">{texto}</span>
      </button>
      <p className="mt-1.5 text-center text-xs leading-5 text-[#68778d]">{en ? "With your profile data. You review everything before sending it." : "Con los datos de su perfil. Usted revisa todo antes de enviarlo."}</p>
    </div>
  );
}
