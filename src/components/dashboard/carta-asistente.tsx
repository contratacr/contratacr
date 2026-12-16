"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, Loader2, PenLine, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { cartaInicial, type Carta, type CvDocumento } from "@/lib/cv/documento";
import { MAX_OFERTA, type CartaIa } from "@/lib/cv/ia";
import { mensajeDeFallo, pedir, type Fallo } from "./cv-ia";

/**
 * LA CARTA POR PREGUNTAS (14-dic-2026). Dos pantallas: a qué puesto aplica y,
 * si lo tiene, el anuncio (pegado o en foto). Con el anuncio la IA escribe los
 * cuatro párrafos con lo que dice su currículum; sin él, o si la IA no está
 * disponible, la carta se abre con la plantilla para escribirla a mano. Nada se
 * guarda hasta salir de aquí con una carta.
 */

const campo = "w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-3 text-[16px] text-[#162543] outline-none transition-colors placeholder:text-[#98a2b3] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15";
const pastilla = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold transition-colors disabled:opacity-50";
const etiqueta = "text-[14px] font-semibold text-[#344054]";

export function AsistenteCarta({ cv, inicial, en, alTerminar, alSalir }: {
  cv: CvDocumento;
  inicial?: { puesto?: string; empresa?: string; texto?: string };
  en: boolean;
  alTerminar: (carta: Carta, conIa: boolean) => void;
  alSalir: () => void;
}) {
  const [paso, setPaso] = useState<"puesto" | "anuncio">(inicial?.puesto ? "anuncio" : "puesto");
  const [puesto, setPuesto] = useState(inicial?.puesto ?? "");
  const [empresa, setEmpresa] = useState(inicial?.empresa ?? "");
  const [anuncio, setAnuncio] = useState((inicial?.texto ?? "").slice(0, MAX_OFERTA));
  const [escribiendo, setEscribiendo] = useState(false);
  const [leyendoFoto, setLeyendoFoto] = useState<number | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [errorFoto, setErrorFoto] = useState("");
  const foto = useRef<HTMLInputElement>(null);
  const base = () => cartaInicial(cv, { puesto: puesto.trim(), empresa: empresa.trim() });

  const leerFoto = async (archivo: File) => {
    setErrorFoto(""); setLeyendoFoto(0);
    try {
      const { textoDelArchivo } = await import("@/lib/cv/leer-archivo-cv");
      const texto = await textoDelArchivo(archivo, en, (p) => setLeyendoFoto(Math.round(p * 100)));
      setAnuncio((a) => (a.trim() ? `${a.trim()}\n\n${texto}` : texto).slice(0, MAX_OFERTA));
      if (!puesto.trim() || !empresa.trim()) {
        const { puestoProbable, empresaProbable } = await import("@/lib/cv/leer-imagen");
        if (!puesto.trim()) setPuesto(puestoProbable(texto));
        if (!empresa.trim()) setEmpresa(empresaProbable(texto));
      }
    } catch (err) {
      setErrorFoto(err instanceof Error && err.message ? err.message : (en ? "We couldn't read the photo." : "No pudimos leer la foto."));
    } finally { setLeyendoFoto(null); }
  };

  const escribirConIa = async () => {
    const carta = base();
    setEscribiendo(true); setFallo(null);
    const r = await pedir<{ carta: CartaIa }>("carta", { cv, oferta: anuncio, puesto: carta.puesto, empresa: carta.empresa, destinatario: carta.destinatario });
    setEscribiendo(false);
    if (!r.ok) { setFallo(r.fallo); return; }
    alTerminar({ ...carta, ...r.datos.carta }, true);
  };

  const anuncioCorto = anuncio.trim().length < 80;
  return (
    <div className="mx-auto grid w-full max-w-xl gap-5" data-testid="carta-asistente" data-paso={paso}>
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={alSalir} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-[14px] font-semibold text-[#475467] hover:bg-[#f2f4f7]"><X className="h-4 w-4" aria-hidden />{en ? "Exit" : "Salir"}</button>
          <span className="text-[13px] font-semibold text-[#667085]">{en ? `Step ${paso === "puesto" ? 1 : 2} of 2` : `Paso ${paso === "puesto" ? 1 : 2} de 2`}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#e8eef4]"><div className="h-full w-full rounded-full bg-[#009FD9] transition-transform duration-300" style={{ transform: paso === "puesto" ? "translateX(-50%)" : "none" }} /></div>
      </div>

      {paso === "puesto" ? (
        <>
          <div className="grid gap-1">
            <h2 className="text-[22px] font-black leading-7 text-[#162543]">{en ? "Which job are you applying for?" : "¿A qué puesto aplica?"}</h2>
            <p className="text-[14px] leading-5 text-[#667085]">{en ? "The letter will be written for this job." : "La carta se escribe para ese puesto."}</p>
          </div>
          <label className="grid gap-1.5"><span className={etiqueta}>{en ? "Job title" : "Puesto"}</span>
            <input className={campo} value={puesto} onChange={(e) => setPuesto(e.target.value.slice(0, 120))} placeholder={en ? "e.g. Receptionist" : "Ej.: Recepcionista"} autoFocus data-testid="carta-asistente-puesto" />
          </label>
          <label className="grid gap-1.5"><span className={etiqueta}>{en ? "Company (optional)" : "Empresa (opcional)"}</span>
            <input className={campo} value={empresa} onChange={(e) => setEmpresa(e.target.value.slice(0, 120))} placeholder={en ? "e.g. Hotel Atenas" : "Ej.: Hotel Atenas"} />
          </label>
          <div className="flex justify-between gap-2 border-t border-[#eef2f6] pt-3">
            <button type="button" onClick={alSalir} className={cn(pastilla, "text-[#475467] hover:bg-[#f2f4f7]")}><ArrowLeft className="h-4 w-4" aria-hidden />{en ? "Back" : "Atrás"}</button>
            <button type="button" disabled={puesto.trim().length < 2} onClick={() => setPaso("anuncio")} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")} data-testid="carta-asistente-siguiente">{en ? "Next" : "Siguiente"}<ArrowRight className="h-4 w-4" aria-hidden /></button>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-1">
            <h2 className="text-[22px] font-black leading-7 text-[#162543]">{en ? "Do you have the job post?" : "¿Tiene el anuncio de la vacante?"}</h2>
            <p className="text-[14px] leading-5 text-[#667085]">{en ? "Paste it or take a photo. With it, AI writes your letter from your resume. If you don't have it, write the letter yourself." : "Péguelo o tómele una foto. Con él, la IA escribe su carta con lo que dice su currículum. Si no lo tiene, escríbala usted."}</p>
          </div>
          <textarea className={campo} rows={7} maxLength={MAX_OFERTA} value={anuncio} onChange={(e) => setAnuncio(e.target.value)} disabled={escribiendo} aria-label={en ? "Job post" : "Anuncio de la vacante"} placeholder={en ? "Paste the job post here" : "Pegue aquí el anuncio"} data-testid="carta-asistente-anuncio" />
          <input ref={foto} hidden type="file" accept="image/*" aria-label={en ? "Photo of the job post" : "Foto del anuncio"} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void leerFoto(f); }} />
          <button type="button" disabled={leyendoFoto !== null || escribiendo} onClick={() => foto.current?.click()} className={cn(pastilla, "justify-self-start border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f8fafc]")}>
            {leyendoFoto !== null ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
            {leyendoFoto !== null ? (en ? `Reading the photo… ${leyendoFoto}%` : `Leyendo la foto… ${leyendoFoto}%`) : (en ? "Use a photo of the post" : "Usar una foto del anuncio")}
          </button>
          {errorFoto && <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{errorFoto}</p>}
          {fallo && <p role="alert" className="rounded-xl bg-[#fffaeb] px-3 py-2.5 text-[13px] font-semibold leading-5 text-[#93370d]">{mensajeDeFallo(fallo, "carta", en)}</p>}
          <div className="grid gap-2 border-t border-[#eef2f6] pt-3">
            <button type="button" disabled={anuncioCorto || escribiendo || leyendoFoto !== null} onClick={() => void escribirConIa()} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")} data-testid="carta-asistente-ia">
              {escribiendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
              {escribiendo ? (en ? "Writing your letter…" : "Escribiendo su carta…") : (en ? "Write my letter with AI" : "Escribir mi carta con IA")}
            </button>
            {anuncioCorto && !escribiendo && <p className="text-center text-[13px] text-[#667085]">{en ? "Paste the whole post (a few lines) to use AI." : "Pegue el anuncio completo (unas líneas) para usar la IA."}</p>}
            <div className="flex justify-between gap-2">
              <button type="button" disabled={escribiendo} onClick={() => setPaso("puesto")} className={cn(pastilla, "text-[#475467] hover:bg-[#f2f4f7]")}><ArrowLeft className="h-4 w-4" aria-hidden />{en ? "Back" : "Atrás"}</button>
              <button type="button" disabled={escribiendo} onClick={() => alTerminar(base(), false)} className={cn(pastilla, "text-[#007fae] hover:bg-[#eef6fb]")} data-testid="carta-asistente-a-mano"><PenLine className="h-4 w-4" aria-hidden />{en ? "I'll write it myself" : "Escribirla yo"}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
