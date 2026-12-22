"use client";

import { useState } from "react";
import { Eye, FileText, FileUp, Mail, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocumentoPropio } from "@/components/jobs/postular-form";
import type { DocumentoAVer } from "@/components/jobs/ver-documento";

const MAX_ARCHIVO = 5 * 1024 * 1024;
const VISIBLES = 3;
const FILA = "flex min-h-14 min-w-0 items-center gap-1 rounded-xl border pr-1.5 transition-colors";
const RADIO = "h-4 w-4 shrink-0 accent-[#009fd9]";
const BOTON_FILA = "ccr-boton-tactil grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#007fae] transition-colors hover:bg-[#e5f4fb]";

const peso = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const fecha = (iso: string, en: boolean) => {
  try { return new Date(iso).toLocaleDateString(en ? "en-US" : "es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Costa_Rica" }); } catch { return ""; }
};

/**
 * Elegir el CV o la carta de una postulación (dueño, 22-dic-2026), como en las
 * bolsas de empleo: la lista son SOLO documentos que se pueden enviar, cada uno
 * con su ojo para verlo; subir un archivo es un botón aparte que abre el
 * selector de una vez, y lo subido entra a la lista ya elegido.
 */
export function ElegirDocumento({ tipo, documentos, valor, alElegir, archivo, alSubir, alVer, en }: {
  tipo: "cv" | "carta"; documentos: DocumentoPropio[]; valor: string; alElegir: (valor: string) => void;
  archivo: File | null; alSubir: (archivo: File | null) => void; alVer: (documento: DocumentoAVer) => void; en: boolean;
}) {
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState("");
  const esCv = tipo === "cv";
  const Icono = esCv ? FileText : Mail;
  const nombre = esCv ? (en ? "Resume" : "Currículum") : (en ? "Letter" : "Carta");
  const visibles = todos ? documentos : documentos.filter((d, i) => i < VISIBLES || valor === `doc:${d.id}`);
  const ocultos = documentos.length - visibles.length;
  const fila = (activa: boolean) => cn(FILA, activa ? "border-[#009fd9] bg-[#f2fafd]" : "border-[#d7e1ea] bg-white hover:bg-[#f8fbfd]");
  const etiqueta = "flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-3.5";

  function subir(elegido: File | undefined) {
    if (!elegido) return;
    if (!/\.(pdf|docx)$/i.test(elegido.name)) { setError(en ? "Choose a PDF or Word (.docx) file." : "Elija un archivo PDF o Word (.docx)."); return; }
    if (elegido.size > MAX_ARCHIVO) { setError(en ? "The file is over 5 MB. Choose a lighter one." : "El archivo pesa más de 5 MB. Elija uno más liviano."); return; }
    setError("");
    alSubir(elegido);
  }

  return (
    <>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2" role="radiogroup" aria-label={nombre}>
        {archivo && (
          <div className={fila(valor === "archivo")}>
            <label className={etiqueta}>
              <input type="radio" name={tipo} className={RADIO} checked={valor === "archivo"} onChange={() => alElegir("archivo")} data-testid={`${tipo}-opcion-archivo`} />
              <FileUp className="h-5 w-5 shrink-0 text-[#007fae]" aria-hidden />
              <span className="min-w-0"><span className="block break-words text-sm font-bold [overflow-wrap:anywhere]">{archivo.name}</span><span className="block text-xs text-[#68778d]">{en ? "Uploaded file" : "Archivo subido"} · {peso(archivo.size)}</span></span>
            </label>
            {/\.pdf$/i.test(archivo.name) && <button type="button" className={BOTON_FILA} onClick={() => alVer({ titulo: archivo.name, archivo })} aria-label={en ? `Preview ${archivo.name}` : `Ver ${archivo.name}`} data-testid={`${tipo}-ver-archivo`}><Eye className="h-5 w-5" aria-hidden /></button>}
            <button type="button" className={cn(BOTON_FILA, "text-[#52627a]")} onClick={() => alSubir(null)} aria-label={en ? `Remove ${archivo.name}` : `Quitar ${archivo.name}`} data-testid={`${tipo}-quitar-archivo`}><X className="h-5 w-5" aria-hidden /></button>
          </div>
        )}
        {visibles.map((d) => (
          <div key={d.id} className={fila(valor === `doc:${d.id}`)} {...{ [`data-${tipo}-doc`]: d.id }}>
            <label className={etiqueta}>
              <input type="radio" name={tipo} className={RADIO} checked={valor === `doc:${d.id}`} onChange={() => alElegir(`doc:${d.id}`)} />
              <Icono className="h-5 w-5 shrink-0 text-[#007fae]" aria-hidden />
              <span className="min-w-0"><span className="block break-words text-sm font-bold">{d.titulo || nombre}</span><span className="block text-xs text-[#68778d]">{en ? "Updated" : esCv ? "Actualizado" : "Actualizada"} {fecha(d.actualizado, en)}</span></span>
            </label>
            <button type="button" className={BOTON_FILA} onClick={() => alVer({ titulo: d.titulo || nombre, id: d.id, tipo })} aria-label={en ? `Preview ${d.titulo || nombre}` : `Ver ${d.titulo || nombre}`} data-testid={`${tipo}-ver`}><Eye className="h-5 w-5" aria-hidden /></button>
          </div>
        ))}
        {ocultos > 0 && (
          <button type="button" onClick={() => setTodos(true)} className="min-h-11 text-sm font-bold text-[#007fae]">
            {esCv ? (en ? `See ${ocultos} more` : `Ver ${ocultos} más`) : (en ? `See ${ocultos} more` : `Ver ${ocultos} más`)}
          </button>
        )}
        {!esCv && (
          <div className={fila(valor === "ninguna")}>
            <label className={etiqueta}>
              <input type="radio" name={tipo} className={RADIO} checked={valor === "ninguna"} onChange={() => alElegir("ninguna")} data-testid="carta-ninguna" />
              <span className="text-sm font-bold">{en ? "Send without a letter" : "Enviar sin carta"}</span>
            </label>
          </div>
        )}
      </div>
      <label className="mt-3 flex min-h-14 cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#8fc7e0] bg-[#f8fcfe] px-4 py-2.5 text-center transition-colors focus-within:ring-2 focus-within:ring-[#009fd9]/40 hover:bg-[#eef8fd]">
        <input type="file" className="sr-only" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-testid={`${tipo}-archivo`}
          onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ""; }} />
        <Upload className="h-5 w-5 shrink-0 text-[#007fae]" aria-hidden />
        <span className="min-w-0"><span className="block text-sm font-bold text-[#007fae]">{archivo ? (en ? "Upload a different file" : "Subir otro archivo") : esCv ? (en ? "Upload resume" : "Subir currículum") : (en ? "Upload letter" : "Subir carta")}</span><span className="block text-xs text-[#68778d]">{en ? "PDF or Word, up to 5 MB" : "PDF o Word, hasta 5 MB"}</span></span>
      </label>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </>
  );
}
