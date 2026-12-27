"use client";

import { HACERLO_CON_EL_ASISTENTE } from "@/lib/asistente/en-herramientas";
import { soloNavegador } from "@/lib/solo-navegador";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ClipboardPaste, FileUp, PenLine, Sparkles } from "lucide-react";
import { OpcionDeInicio } from "@/components/ui/opcion-de-inicio";
import { cn } from "@/lib/utils";
import { cartaInicial, sumarDesdeArchivo, type Carta, type CvDocumento } from "@/lib/cv/documento";
import { ACEPTA_CV } from "@/lib/cv/leer-archivo-cv";
import { AsistenteCv } from "./cv-asistente";

// On a phone this choice is one step of the panel (its own history entry). Going to the assistant from it notes that on
// the entry: coming back shows the choice again. The list was shown instead, over an entry that then did nothing, so one
// more swipe back was lost (owner 2026-12-23).
const ELECCION = "ccrEmpezarDocumento";
function recordarEleccion(tipo: string) {
  if (window.history.state?.ccrPasoInterno) window.history.replaceState({ ...window.history.state, [ELECCION]: tipo }, "", window.location.href);
}
export function volvioALaEleccion(tipo: string): boolean {
  return typeof window !== "undefined" && window.history.state?.[ELECCION] === tipo && !!window.history.state?.ccrPasoInterno;
}

/**
 * «¿CÓMO QUIERE HACERLO?» (2026-12-26). The same two ways in the resume and in the letter: create a new one, or import the one
 * they have (a file, or its text pasted). «Por mi cuenta» made no sense once the assistant's way was hidden.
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
  /** The letter they already have: its text goes to the parts of ours; the heading comes from the most recent resume. */
  const conCarta = async (texto: string) => {
    const { cartaDesdeTexto } = await import("@/lib/cv/carta-desde-texto");
    const partes = cartaDesdeTexto(texto);
    if (partes === "corta") { setError(en ? "We couldn't find the text of a letter in it. Try pasting the text." : "No encontramos el texto de una carta ahí. Pruebe pegando el texto."); return; }
    if (partes === "larga") { setError(en ? "The letter is too long. Paste only the paragraphs you want to keep." : "La carta es muy larga. Pegue solo los párrafos que quiere conservar."); return; }
    alCrear({ cv: cvCarta, carta: { ...cartaInicial(cvCarta), ...partes } }, { paso: "puesto", aviso: en ? "We added the text of your letter. Check each step." : "Agregamos el texto de su carta. Revise cada paso." });
  };
  const subir = async (f: File) => {
    setError(""); setLeyendo(0);
    try {
      const { leerArchivoDeCv, textoDelArchivo } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/leer-archivo-cv"));
      if (tipo === "carta") await conCarta(await textoDelArchivo(f, en, (p) => setLeyendo(Math.round(p * 100))));
      else conLeido(await leerArchivoDeCv(f, en, (p) => setLeyendo(Math.round(p * 100))));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : (en ? "We couldn't read it." : "No pudimos leerlo."));
    } finally { setLeyendo(null); }
  };
  const usarPegado = async () => {
    if (tipo === "carta") { setError(""); await conCarta(pegado); return; }
    if (pegado.trim().length < 40) { setError(en ? "Paste a bit more of your CV: at least a few lines." : "Pegue un poco más de su CV: al menos unas líneas."); return; }
    setError("");
    const { leerTextoDeCv } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/leer-archivo-cv"));
    conLeido(await leerTextoDeCv(pegado.slice(0, 30000)));
  };

  if (preguntas) {
    return <AsistenteCv base={contestado} en={en} atrasRef={atrasRef} alSalir={(cv) => { setContestado(cv); setPreguntas(false); }} alTerminar={(cv) => alCrear({ cv, carta: cartaInicial(cv) }, { paso: "revisar" })} />;
  }

  const alAsistente = `/asistente?q=${encodeURIComponent(PEDIDO_AL_ASISTENTE[tipo][en ? "en" : "es"])}&desde=${tipo === "cv" ? "curriculum" : "carta"}`;
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-xl gap-4 lg:mx-0" data-testid="cv-empezar" data-tipo={tipo}>
      <h2 className="text-lg font-black text-[#162543]">{tipo === "cv" ? (en ? "How would you like to make your resume?" : "¿Cómo quiere hacer su CV?") : (en ? "How would you like to make your letter?" : "¿Cómo quiere hacer su carta?")}</h2>
      <div className="grid gap-3">
        {HACERLO_CON_EL_ASISTENTE && (
          <OpcionDeInicio etiqueta={en ? "Easiest" : "Más fácil"} testid="empezar-asistente" icono={Sparkles} href={alAsistente} onClick={() => recordarEleccion(tipo)}
            titulo={en ? "With the assistant" : tipo === "cv" ? "Hacerlo con el asistente" : "Hacerla con el asistente"}
            texto={en ? "It asks the questions, you type or speak, and you get the PDF." : "Le pregunta, usted escribe o habla, y recibe el PDF."} />
        )}
        {/* The resume and the letter offer the same two ways, as in the best known builders: a new one, or the one they have. */}
        {tipo === "cv"
          ? <OpcionDeInicio testid="cv-empezar-preguntas" icono={PenLine} onClick={() => setPreguntas(true)}
              titulo={en ? "Create a new one" : "Crear uno nuevo"}
              texto={en ? "One question at a time. What your profile says is already filled in." : "Una pregunta a la vez. Lo que ya dice su perfil viene escrito."} />
          : <OpcionDeInicio testid="carta-empezar-plantilla" icono={PenLine} onClick={() => alCrear({ cv: cvCarta, carta: cartaInicial(cvCarta) }, { paso: "puesto", intacto: true })}
              titulo={en ? "Create a new one" : "Crear una nueva"}
              texto={en ? "Step by step, with the usual parts of a letter ready." : "Paso a paso, con las partes de una carta ya listas."} />}
        <OpcionDeInicio testid={`${tipo}-empezar-archivo`} icono={FileUp} onClick={() => { if (leyendo === null) archivo.current?.click(); }}
          titulo={leyendo !== null ? `${en ? "Reading" : "Leyendo"}${leyendo ? ` ${leyendo}%` : "..."}` : tipo === "cv" ? (en ? "Import my resume" : "Importar mi CV") : (en ? "Import my letter" : "Importar mi carta")}
          texto={en ? "PDF, Word or a photo. We fill in the new one and you review it." : tipo === "cv" ? "PDF, Word o una foto. Llenamos el nuevo y usted lo revisa." : "PDF, Word o una foto. Llenamos la nueva y usted la revisa."} />
      </div>
      <div className="grid gap-2">
        {!pegando
          ? <button type="button" disabled={leyendo !== null} onClick={() => { setPegando(true); setError(""); }} data-testid={`${tipo}-empezar-pegar`} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-full px-1 text-[14px] font-semibold text-[#007fae] hover:underline disabled:opacity-60"><ClipboardPaste className="h-4 w-4" aria-hidden />{en ? "Or paste the text" : "O pegue el texto"}</button>
          : (
            <>
              <textarea autoFocus rows={8} maxLength={30000} value={pegado} onChange={(e) => setPegado(e.target.value)} className={campo} aria-label={tipo === "cv" ? (en ? "Your resume text" : "El texto de su CV") : (en ? "Your letter text" : "El texto de su carta")} placeholder={en ? "Copy everything and paste it here." : "Copie todo y péguelo aquí."} />
              <button type="button" disabled={!pegado.trim()} onClick={() => void usarPegado()} className={cn(pastilla, "min-h-12 w-full bg-[#009FD9] text-white hover:bg-[#0089bb] sm:w-auto sm:justify-self-start")}>{en ? "Use this text" : "Usar este texto"}</button>
            </>
          )}
        <input ref={archivo} hidden type="file" accept={ACEPTA_CV} aria-label={tipo === "cv" ? (en ? "Choose resume file" : "Elegir archivo del CV") : (en ? "Choose letter file" : "Elegir archivo de la carta")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void subir(f); }} />
      </div>
      {error && <p role="alert" className="rounded-xl bg-[#fef3f2] px-3 py-2.5 text-[13px] font-semibold text-[#b42318]">{error}</p>}
    </div>
  );
}
