"use client";

import { soloNavegador } from "@/lib/solo-navegador";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronRight, ClipboardPaste, FileUp, Loader2, PenLine, Sparkles } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { cartaInicial, sumarDesdeArchivo, type Carta, type CvDocumento } from "@/lib/cv/documento";
import { ACEPTA_CV } from "@/lib/cv/leer-archivo-cv";
import { AsistenteCv } from "./cv-asistente";

/**
 * «¿CÓMO QUIERE HACERLO?» (2026-12-23). Dos caminos y nada más: con el asistente (pregunta en el chat, por
 * escrito o hablando, entrega el PDF y guarda el documento aquí) o por su cuenta, paso a paso. Eran cuatro
 * opciones y una caja aparte de «Hacerlo con IA». Subir el CV que ya se tiene queda como enlace pequeño.
 * Volver es siempre la flecha de la cabecera: debajo no hay «Salir» ni «Cancelar».
 */

export type Inicio = { cv: CvDocumento; carta: Carta };
export type ComoAbrir = { paso?: "contacto" | "revisar" | "puesto" | "contenido"; intacto?: boolean; aviso?: string };

const pastilla = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors disabled:opacity-60";
const campo = "w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-2.5 text-[15px] text-[#162543] outline-none transition-colors placeholder:text-[#98a2b3] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15";

const PEDIDO_AL_ASISTENTE = {
  cv: { es: "Hacer mi currículum", en: "Make my resume" },
  carta: { es: "Hacer mi carta de presentación", en: "Write my cover letter" },
};

function Opcion({ icono, titulo, texto, recomendada, en, onClick, href, testid }: { icono: ReactNode; titulo: string; texto: string; recomendada?: boolean; en: boolean; onClick?: () => void; href?: string; testid: string }) {
  const clase = cn("flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left transition-colors hover:bg-[#fafcfd]", recomendada ? "border-[#9fd8ee] shadow-[0_10px_28px_-24px_rgba(0,127,174,0.9)]" : "border-[#e5e7eb]");
  const cuerpo = (
    <>
      <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full", recomendada ? "bg-[#009FD9] text-white" : "bg-[#e6f6fc] text-[#007fae]")}>{icono}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[16px] font-black leading-5 text-[#162543]">{titulo}</span>
          {recomendada && <span className="rounded-full bg-[#e6f6fc] px-2 py-0.5 text-[12px] font-bold text-[#006f9c]">{en ? "Easiest" : "Más fácil"}</span>}
        </span>
        <span className="mt-1 block text-[13px] leading-5 text-[#667085]">{texto}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-[#94a3b8]" aria-hidden />
    </>
  );
  return href ? <Link href={href} data-testid={testid} className={clase}>{cuerpo}</Link> : <button type="button" onClick={onClick} data-testid={testid} className={clase}>{cuerpo}</button>;
}

export function EmpezarDocumento({ tipo, base, cvReciente, en, alCrear, atrasRef, alCambiarPaso }: {
  tipo: "cv" | "carta";
  base: Inicio;
  /** El currículum más reciente: la carta toma de ahí el encabezado y lo que la IA puede contar. */
  cvReciente?: CvDocumento;
  en: boolean;
  alCrear: (inicio: Inicio, como: ComoAbrir) => void;
  /** Filled while the questions are open: the header arrow goes one question back. */
  atrasRef: RefObject<(() => void) | null>;
  alCambiarPaso: (dentro: boolean) => void;
}) {
  const [preguntas, setPreguntas] = useState(false);
  const [contestado, setContestado] = useState(base.cv);
  useEffect(() => { alCambiarPaso(preguntas); return () => alCambiarPaso(false); }, [preguntas, alCambiarPaso]);
  const [leyendo, setLeyendo] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pegando, setPegando] = useState(false);
  const [pegado, setPegado] = useState("");
  const archivo = useRef<HTMLInputElement>(null);
  const cvCarta = cvReciente ?? base.cv;

  const conLeido = (leido: unknown) => {
    const { cv, agregadas } = sumarDesdeArchivo(base.cv, leido);
    if (!agregadas) { setError(en ? "We couldn't find jobs, studies or skills in it. Try answering the questions instead." : "No encontramos trabajos, estudios ni habilidades ahí. Pruebe mejor contestando las preguntas."); return; }
    alCrear({ cv, carta: cartaInicial(cv) }, { paso: "contacto", aviso: en ? `We added ${agregadas} item${agregadas === 1 ? "" : "s"} from your file. Check each step.` : `Agregamos ${agregadas} dato${agregadas === 1 ? "" : "s"} de su archivo. Revise cada paso.` });
  };
  const subir = async (f: File) => {
    setError(""); setLeyendo(0);
    try {
      const { leerArchivoDeCv } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/leer-archivo-cv"));
      conLeido(await leerArchivoDeCv(f, en, (p) => setLeyendo(Math.round(p * 100))));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : (en ? "We couldn't read it." : "No pudimos leerlo."));
    } finally { setLeyendo(null); }
  };
  const usarPegado = async () => {
    if (pegado.trim().length < 40) { setError(en ? "Paste a bit more of your CV: at least a few lines." : "Pegue un poco más de su CV: al menos unas líneas."); return; }
    setError("");
    const { reviewCv } = await import("@/lib/cv/model");
    conLeido(reviewCv(pegado.slice(0, 30000)).profile);
  };

  if (preguntas) {
    return <AsistenteCv base={contestado} en={en} atrasRef={atrasRef} alSalir={(cv) => { setContestado(cv); setPreguntas(false); }} alTerminar={(cv) => alCrear({ cv, carta: cartaInicial(cv) }, { paso: "revisar" })} />;
  }

  const alAsistente = `/asistente?q=${encodeURIComponent(PEDIDO_AL_ASISTENTE[tipo][en ? "en" : "es"])}&desde=${tipo === "cv" ? "curriculum" : "carta"}`;
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-xl gap-4 lg:mx-0" data-testid="cv-empezar" data-tipo={tipo}>
      <h2 className="text-lg font-black text-[#162543]">{tipo === "cv" ? (en ? "How would you like to make your resume?" : "¿Cómo quiere hacer su currículum?") : (en ? "How would you like to make your letter?" : "¿Cómo quiere hacer su carta?")}</h2>
      <div className="grid gap-3">
        <Opcion recomendada en={en} testid="empezar-asistente" icono={<Sparkles className="h-5 w-5" />} href={alAsistente}
          titulo={en ? "With the assistant" : tipo === "cv" ? "Hacerlo con el asistente" : "Hacerla con el asistente"}
          texto={en ? "It uses AI. It asks you questions, you type or speak, and it gives you the PDF. It is also saved here." : "Usa inteligencia artificial. Le hace preguntas, usted escribe o habla, y le entrega el PDF. También queda guardado aquí."} />
        {tipo === "cv"
          ? <Opcion en={en} testid="cv-empezar-preguntas" icono={<PenLine className="h-5 w-5" />} onClick={() => setPreguntas(true)}
              titulo={en ? "On my own" : "Llenarlo por mi cuenta"}
              texto={en ? "One question at a time. What your profile says is already filled in." : "Una pregunta a la vez. Lo que ya dice su perfil viene escrito."} />
          : <Opcion en={en} testid="carta-empezar-plantilla" icono={<PenLine className="h-5 w-5" />} onClick={() => alCrear({ cv: cvCarta, carta: cartaInicial(cvCarta) }, { paso: "puesto", intacto: true })}
              titulo={en ? "On my own" : "Escribirla por mi cuenta"}
              texto={en ? "Step by step, with the usual parts of a letter ready." : "Paso a paso, con las partes de una carta ya listas."} />}
      </div>
      {tipo === "cv" && (
        <div className="grid gap-2">
          <p className="text-[14px] font-semibold text-[#344054]">{en ? "Already have a resume?" : "¿Ya tiene un currículum?"}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={leyendo !== null} onClick={() => archivo.current?.click()} data-testid="cv-empezar-archivo" className={cn(pastilla, "border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f8fafc]")}>
              {leyendo !== null ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileUp className="h-4 w-4" aria-hidden />}
              {leyendo !== null ? `${en ? "Reading" : "Leyendo"}${leyendo ? ` ${leyendo}%` : "..."}` : (en ? "Upload it" : "Subirlo")}
            </button>
            {!pegando && <button type="button" onClick={() => { setPegando(true); setError(""); }} data-testid="cv-empezar-pegar" className={cn(pastilla, "border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f8fafc]")}><ClipboardPaste className="h-4 w-4" aria-hidden />{en ? "Paste the text" : "Pegar el texto"}</button>}
          </div>
          <p className="text-[13px] leading-5 text-[#667085]">{en ? "PDF, Word or a photo. We fill in the new one and you review it." : "PDF, Word o una foto. Llenamos el nuevo y usted lo revisa."}</p>
          {pegando && (
            <div className="grid gap-2">
              <textarea rows={6} maxLength={30000} value={pegado} onChange={(e) => setPegado(e.target.value)} className={campo} aria-label={en ? "Your resume text" : "El texto de su currículum"} placeholder={en ? "Copy everything from your resume and paste it here." : "Copie todo su currículum y péguelo aquí."} />
              <button type="button" disabled={!pegado.trim()} onClick={() => void usarPegado()} className={cn(pastilla, "justify-self-start bg-[#009FD9] text-white hover:bg-[#0089bb]")}>{en ? "Use this text" : "Usar este texto"}</button>
            </div>
          )}
          <input ref={archivo} hidden type="file" accept={ACEPTA_CV} aria-label={en ? "Choose resume file" : "Elegir archivo del currículum"} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void subir(f); }} />
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-[#fef3f2] px-3 py-2.5 text-[13px] font-semibold text-[#b42318]">{error}</p>}
    </div>
  );
}
