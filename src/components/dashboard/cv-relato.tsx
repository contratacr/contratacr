"use client";

import { useState } from "react";
import { Loader2, MessageCircleQuestion, Sparkles, X } from "lucide-react";
import { VoiceButton, useVoiceSupport } from "@/components/directory/voice-button";
import type { Idioma } from "@/lib/cv/documento";
import { MAX_RELATO, MIN_RELATO, type CvCreado } from "@/lib/cv/ia";
import { cn } from "@/lib/utils";
import { mensajeDeFallo, pedir, type Fallo } from "./cv-ia";

/**
 * EL CURRÍCULUM CON IA DESDE CERO (22-dic-2026): la persona cuenta su
 * experiencia con sus palabras, escrita o dictada, y se llenan los mismos pasos
 * del editor para que los revise. Lo que no dijo no se agrega.
 */
const pastilla = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold transition-colors disabled:opacity-50";

export function CvConIa({ idioma, en, alTerminar, alSalir, alPreguntas }: { idioma: Idioma; en: boolean; alTerminar: (c: CvCreado) => boolean; alSalir: () => void; alPreguntas: () => void }) {
  const conVoz = useVoiceSupport();
  const [relato, setRelato] = useState("");
  const [cargando, setCargando] = useState(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const corto = relato.trim().length < MIN_RELATO;
  const llenar = async () => {
    setCargando(true); setFallo(null);
    const r = await pedir<CvCreado>("crear", { relato, idioma });
    setCargando(false);
    if (!r.ok) { setFallo(r.fallo); return; }
    if (!alTerminar(r.datos)) setFallo("respuesta");
  };
  return (
    <div className="mx-auto grid w-full max-w-xl gap-5" data-testid="cv-con-ia">
      <button type="button" onClick={alSalir} disabled={cargando} className="inline-flex min-h-10 items-center gap-1.5 justify-self-start rounded-full px-2 text-[14px] font-semibold text-[#475467] hover:bg-[#f2f4f7]"><X className="h-4 w-4" aria-hidden />{en ? "Exit" : "Salir"}</button>
      <div className="grid gap-1">
        <h2 className="text-[22px] font-black leading-7 text-[#162543]">{en ? "Tell us about your experience" : "Cuéntenos su experiencia"}</h2>
        <p className="text-[14px] leading-5 text-[#667085]">{en
          ? `${conVoz ? "Write or dictate" : "Write"} it in your own words: where you have worked, what you did, what you studied and what you're good at. AI puts it in order and you review it.`
          : `${conVoz ? "Escriba o dicte" : "Escriba"} con sus palabras dónde ha trabajado, qué hacía, qué estudió y qué sabe hacer. La IA lo ordena y usted lo revisa.`}</p>
      </div>
      <div className="relative">
        <textarea rows={8} maxLength={MAX_RELATO} value={relato} onChange={(e) => setRelato(e.target.value)} disabled={cargando} aria-label={en ? "Your experience" : "Su experiencia"} data-testid="cv-con-ia-relato"
          placeholder={en ? "E.g.: I was a cashier at Super Atenas from 2019 to 2022, handling the register and customers. Before that I helped in a bakery. I finished high school at Liceo de Atenas and speak basic English." : "Ej.: Fui cajera en Super Atenas del 2019 al 2022, manejaba la caja y atendía a los clientes. Antes ayudé en una panadería. Saqué el bachillerato en el Liceo de Atenas y hablo inglés básico."}
          className={cn("w-full resize-none rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-3 text-[16px] leading-6 text-[#162543] outline-none transition-colors placeholder:text-[#98a2b3] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15", conVoz && "pr-12")} />
        {!cargando && <VoiceButton barClassName="inset-x-2 bottom-2.5 top-auto rounded-[26px]" lang={en ? "en" : "es"} label={en ? "Dictate" : "Dictar"} onText={(t) => setRelato((r) => `${r.trim()}${r.trim() ? " " : ""}${t}`.slice(0, MAX_RELATO))} className="absolute bottom-3 right-1.5 grid h-10 w-10 place-items-center rounded-full text-[#007fae] hover:bg-[#eef6fb]" />}
      </div>
      {fallo && <p role="alert" className="rounded-xl bg-[#fffaeb] px-3 py-2.5 text-[13px] font-semibold leading-5 text-[#93370d]">{mensajeDeFallo(fallo, "crear", en)}</p>}
      <div className="grid gap-2 border-t border-[#eef2f6] pt-3">
        <button type="button" disabled={corto || cargando} onClick={() => void llenar()} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")} data-testid="cv-con-ia-llenar">
          {cargando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
          {cargando ? (en ? "Filling in your resume…" : "Llenando su currículum…") : (en ? "Fill in my resume" : "Llenar mi currículum")}
        </button>
        <button type="button" disabled={cargando} onClick={alPreguntas} className={cn(pastilla, "text-[#007fae] hover:bg-[#eef6fb]")}><MessageCircleQuestion className="h-4 w-4" aria-hidden />{en ? "I'd rather answer questions" : "Prefiero contestar preguntas"}</button>
      </div>
    </div>
  );
}
