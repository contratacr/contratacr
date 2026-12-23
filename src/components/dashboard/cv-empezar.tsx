"use client";

import { soloNavegador } from "@/lib/solo-navegador";
import { useRef, useState, type ReactNode } from "react";
import { ChevronRight, ClipboardPaste, FileUp, Loader2, MessageCircleQuestion, PenLine, Sparkles, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { cartaInicial, sumarDesdeArchivo, type Carta, type CvDocumento } from "@/lib/cv/documento";
import { ACEPTA_CV } from "@/lib/cv/leer-archivo-cv";
import { AsistenteCv } from "./cv-asistente";
import { AsistenteCarta } from "./carta-asistente";
import { CvConIa } from "./cv-relato";

/**
 * «¿CÓMO QUIERE EMPEZAR?» (14-dic-2026). Antes, tocar «Nuevo» abría directo el
 * editor completo (7 pasos y tres pestañas). Ahora se elige: contestar unas
 * preguntas, subir el CV que ya tiene (PDF, Word o foto) o partir de los datos
 * del perfil. La carta se escribe con el anuncio de la vacante y la IA, o a
 * mano. Ninguna opción guarda nada hasta que hay contenido.
 */

export type Inicio = { cv: CvDocumento; carta: Carta };
export type ComoAbrir = { paso?: "contacto" | "revisar" | "puesto" | "contenido"; intacto?: boolean; aviso?: string };

const pastilla = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors disabled:opacity-60";
const campo = "w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-2.5 text-[15px] text-[#162543] outline-none transition-colors placeholder:text-[#98a2b3] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15";

function Opcion({ icono, titulo, texto, recomendada, en, onClick, testid, children, disabled }: { icono: ReactNode; titulo: string; texto: string; recomendada?: boolean; en: boolean; onClick?: () => void; testid: string; children?: ReactNode; disabled?: boolean }) {
  return (
    <div className={cn("rounded-2xl border bg-white", recomendada ? "border-[#9fd8ee] shadow-[0_10px_28px_-24px_rgba(0,127,174,0.9)]" : "border-[#e5e7eb]")}>
      <button type="button" disabled={disabled} onClick={onClick} data-testid={testid} className="flex w-full items-center gap-3 rounded-2xl p-4 text-left transition-colors hover:bg-[#fafcfd] disabled:opacity-60">
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full", recomendada ? "bg-[#009FD9] text-white" : "bg-[#e6f6fc] text-[#007fae]")}>{icono}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[16px] font-black leading-5 text-[#162543]">{titulo}</span>
            {recomendada && <span className="rounded-full bg-[#e6f6fc] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#006f9c]">{en ? "Easiest" : "Más fácil"}</span>}
          </span>
          <span className="mt-1 block text-[13px] leading-5 text-[#667085]">{texto}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-[#94a3b8]" aria-hidden />
      </button>
      {children}
    </div>
  );
}

export function EmpezarDocumento({ tipo, base, cvReciente, vacante, en, alCrear, alCancelar, conIa = false }: {
  /** Se llegó pidiendo la IA (`&ia=1`): se abre directo, sin elegir. */
  conIa?: boolean;
  tipo: "cv" | "carta";
  base: Inicio;
  /** El currículum más reciente: la carta toma de ahí el encabezado y lo que la IA puede contar. */
  cvReciente?: CvDocumento;
  vacante?: { puesto?: string; empresa?: string; texto?: string };
  en: boolean;
  alCrear: (inicio: Inicio, como: ComoAbrir) => void;
  /** Solo cuando ya hay documentos: volver a la lista. */
  alCancelar?: () => void;
}) {
  const [modo, setModo] = useState<"elegir" | "ia" | "preguntas" | "carta">(tipo === "carta" && (vacante?.puesto || conIa) ? "carta" : conIa ? "ia" : "elegir");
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

  if (modo === "preguntas") {
    return <AsistenteCv base={base.cv} en={en} alSalir={() => setModo("elegir")} alTerminar={(cv) => alCrear({ cv, carta: cartaInicial(cv) }, { paso: "revisar" })} />;
  }
  if (modo === "ia") {
    return <CvConIa idioma={base.cv.idioma} en={en} alSalir={() => setModo("elegir")} alPreguntas={() => setModo("preguntas")} alTerminar={(c) => {
      const { cv, agregadas } = sumarDesdeArchivo(base.cv, c.perfil);
      if (!agregadas && !c.resumen) return false;
      const lleno = { ...cv, titular: c.titular || cv.titular, resumen: c.resumen || cv.resumen };
      alCrear({ cv: lleno, carta: cartaInicial(lleno) }, { paso: "contacto", aviso: en ? "Done. Review each step and complete what's missing." : "Listo. Revise cada paso y complete lo que falte." });
      return true;
    }} />;
  }
  if (modo === "carta") {
    return <AsistenteCarta cv={cvCarta} inicial={vacante} en={en} alSalir={() => (vacante?.puesto && alCancelar ? alCancelar() : setModo("elegir"))}
      alTerminar={(carta, conIa) => alCrear({ cv: cvCarta, carta }, { paso: conIa ? "revisar" : "contenido", aviso: conIa ? (en ? "Done. Read it before sending and fill in anything in [brackets]." : "Listo. Léala antes de enviarla y complete lo que esté entre [corchetes].") : undefined })} />;
  }

  return (
    <div className="grid min-w-0 gap-4" data-testid="cv-empezar" data-tipo={tipo}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-black text-[#162543]">{tipo === "cv" ? (en ? "New resume" : "Nuevo currículum") : (en ? "New cover letter" : "Nueva carta de presentación")}</h2>
          <p className="text-[13px] leading-5 text-[#667085]">{en ? "How would you like to start?" : "¿Cómo quiere empezar?"}</p>
        </div>
        {alCancelar && <button type="button" onClick={alCancelar} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-[#475467] hover:bg-[#f2f4f7]" data-testid="cv-empezar-cancelar"><X className="h-4 w-4" aria-hidden />{en ? "Cancel" : "Cancelar"}</button>}
      </div>
      {tipo === "cv" ? (
        <div className="grid gap-3">
          <Opcion recomendada en={en} testid="cv-empezar-ia" icono={<Sparkles className="h-5 w-5" />} onClick={() => setModo("ia")}
            titulo={en ? "Make it with AI" : "Hacerlo con IA"}
            texto={en ? "Tell us about your experience in your own words. AI fills in your resume and you review it." : "Cuente su experiencia con sus palabras. La IA llena su currículum y usted lo revisa."} />
          <Opcion en={en} testid="cv-empezar-preguntas" icono={<MessageCircleQuestion className="h-5 w-5" />} onClick={() => setModo("preguntas")}
            titulo={en ? "Answer a few questions" : "Contestar unas preguntas"}
            texto={en ? "One question at a time. We already filled in what your profile says." : "Una pregunta a la vez. Lo que ya dice su perfil viene escrito."} />
          <Opcion en={en} testid="cv-empezar-archivo" disabled={leyendo !== null} icono={leyendo !== null ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileUp className="h-5 w-5" />} onClick={() => archivo.current?.click()}
            titulo={leyendo !== null ? (en ? `Reading your CV… ${leyendo ? `${leyendo}%` : ""}` : `Leyendo su CV… ${leyendo ? `${leyendo}%` : ""}`) : (en ? "Upload the CV I already have" : "Subir el CV que ya tengo")}
            texto={en ? "PDF, Word or a photo. We fill in your new resume and you only review it." : "PDF, Word o una foto. Llenamos su currículum nuevo y usted solo lo revisa."}>
            <div className="px-4 pb-3">
              {!pegando
                ? <button type="button" onClick={() => { setPegando(true); setError(""); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-[#007fae] hover:bg-[#eef6fb]" data-testid="cv-empezar-pegar"><ClipboardPaste className="h-4 w-4" aria-hidden />{en ? "Or paste the text" : "O pegue el texto"}</button>
                : (
                  <div className="grid gap-2">
                    <textarea rows={6} maxLength={30000} value={pegado} onChange={(e) => setPegado(e.target.value)} className={campo} aria-label={en ? "Your CV text" : "El texto de su CV"} placeholder={en ? "Copy everything from your CV (Word, Google Docs, LinkedIn…) and paste it here." : "Copie todo su CV (Word, Google Docs, LinkedIn…) y péguelo aquí."} />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={!pegado.trim()} onClick={() => void usarPegado()} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")}>{en ? "Use this text" : "Usar este texto"}</button>
                      <button type="button" onClick={() => { setPegando(false); setPegado(""); }} className={cn(pastilla, "text-[#475467] hover:bg-[#f2f4f7]")}>{en ? "Cancel" : "Cancelar"}</button>
                    </div>
                  </div>
                )}
            </div>
          </Opcion>
          <input ref={archivo} hidden type="file" accept={ACEPTA_CV} aria-label={en ? "Choose CV file" : "Elegir archivo del CV"} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void subir(f); }} />
          <Opcion en={en} testid="cv-empezar-perfil" icono={<UserRound className="h-5 w-5" />} onClick={() => alCrear(base, { paso: "contacto", intacto: true })}
            titulo={en ? "Start from my profile" : "Partir de mi perfil"}
            texto={en ? "Your resume with what your ContrataCR profile already says. You can change everything." : "Su currículum con lo que ya dice su perfil de ContrataCR. Puede cambiar todo."} />
        </div>
      ) : (
        <div className="grid gap-3">
          <Opcion recomendada en={en} testid="carta-empezar-ayuda" icono={<Sparkles className="h-5 w-5" />} onClick={() => setModo("carta")}
            titulo={en ? "Make it with AI" : "Hacerla con IA"}
            texto={en ? "Tell us the job and paste or photograph the post. AI writes it from your resume and you review it." : "Díganos el puesto y pegue o fotografíe el anuncio. La IA la escribe con lo que dice su currículum y usted la revisa."} />
          <Opcion en={en} testid="carta-empezar-plantilla" icono={<PenLine className="h-5 w-5" />} onClick={() => alCrear({ cv: cvCarta, carta: cartaInicial(cvCarta) }, { paso: "puesto", intacto: true })}
            titulo={en ? "Write it by hand" : "Escribirla a mano"}
            texto={en ? "A ready letter with the usual parts. You fill in each paragraph." : "Una carta lista con sus partes de siempre. Usted completa cada párrafo."} />
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-[#fef3f2] px-3 py-2.5 text-[13px] font-semibold text-[#b42318]">{error}</p>}
    </div>
  );
}
