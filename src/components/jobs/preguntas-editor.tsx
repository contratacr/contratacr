"use client";

import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_PREGUNTAS, preguntasSugeridas, type PreguntaFiltro, type TipoPregunta } from "@/lib/jobs/postulacion";

/**
 * PREGUNTAS PARA QUIEN SE POSTULA (30-nov-2026). Opcionales, hasta 3. Se eligen
 * de las sugeridas con un toque (cuándo puede empezar, experiencia, transporte,
 * licencia, expectativa salarial) o se escribe una propia, de sí o no o de
 * texto corto. Las respuestas llegan ordenadas en «Postulantes».
 */
export function PreguntasEditor({ value, onChange, en }: { value: PreguntaFiltro[]; onChange: (v: PreguntaFiltro[]) => void; en: boolean }) {
  const sugeridas = preguntasSugeridas(en);
  const lleno = value.length >= MAX_PREGUNTAS;
  const usada = (id: string) => value.some((q) => q.id === id);
  const alternar = (q: PreguntaFiltro) => {
    if (usada(q.id)) onChange(value.filter((x) => x.id !== q.id));
    else if (!lleno) onChange([...value, q]);
  };
  const cambiar = (id: string, cambio: Partial<PreguntaFiltro>) => onChange(value.map((q) => (q.id === id ? { ...q, ...cambio } : q)));
  const propia = () => {
    if (lleno) return;
    let n = 1;
    while (usada(`propia${n}`)) n += 1;
    onChange([...value, { id: `propia${n}`, tipo: "si_no", texto: "", obligatoria: true }]);
  };
  const tipos: Array<[TipoPregunta, string]> = [["si_no", en ? "Yes or no" : "Sí o no"], ["texto", en ? "Short text" : "Texto corto"]];

  return (
    <section className="sm:col-span-2" data-testid="preguntas-editor">
      <p className="text-sm font-semibold">
        {en ? "Questions for applicants" : "Preguntas para quien se postula"} <span className="font-normal text-[#68778d]">({en ? "optional" : "opcional"})</span>
      </p>
      <p className="mt-1 text-xs leading-5 text-[#68778d]">
        {en ? "Up to 3 short questions. The answers arrive with each application, so you can compare candidates." : "Hasta 3 preguntas cortas. Las respuestas llegan con cada postulación, para comparar candidatos."}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {sugeridas.map((q) => {
          const activa = usada(q.id);
          return (
            <button key={q.id} type="button" data-pregunta-sugerida={q.id} aria-pressed={activa} disabled={!activa && lleno} onClick={() => alternar(q)}
              className={cn("inline-flex min-h-9 max-w-full items-center rounded-full border px-3 py-1.5 text-left text-[13px] font-semibold transition-colors disabled:opacity-50",
                activa ? "border-[#009fd9] bg-[#eef8fd] text-[#007fae]" : "border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]")}>
              <span className="break-words">{q.texto}</span>
            </button>
          );
        })}
      </div>
      {value.length > 0 && (
        <ol className="mt-3 space-y-2.5">
          {value.map((q, i) => {
            const esPropia = q.id.startsWith("propia");
            return (
              <li key={q.id} data-pregunta={q.id} className="rounded-xl border border-[#e5e7eb] bg-white p-3">
                <div className="flex items-start gap-2">
                  <span className="mt-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#eef7fb] text-xs font-extrabold text-[#008fc3]">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <input value={q.texto} maxLength={200} onChange={(e) => cambiar(q.id, { texto: e.target.value })}
                      placeholder={en ? "Write the question" : "Escriba la pregunta"} aria-label={`${en ? "Question" : "Pregunta"} ${i + 1}`}
                      className="min-h-11 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 text-sm outline-none focus:border-[#009fd9]" />
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      {esPropia ? tipos.map(([t, label]) => (
                        <button key={t} type="button" aria-pressed={q.tipo === t} onClick={() => cambiar(q.id, { tipo: t })}
                          className={cn("min-h-8 rounded-full border px-3 font-semibold", q.tipo === t ? "border-[#009fd9] bg-[#eef8fd] text-[#007fae]" : "border-[#d7e1ea] text-[#52627a]")}>{label}</button>
                      )) : (
                        <span className="rounded-full bg-[#f1f5f9] px-3 py-1 font-semibold text-[#52627a]">
                          {q.tipo === "si_no" ? (en ? "Yes or no" : "Sí o no") : q.tipo === "texto" ? (en ? "Short text" : "Texto corto") : (q.opciones ?? []).join(" · ")}
                        </span>
                      )}
                      <label className="inline-flex min-h-8 items-center gap-1.5 font-semibold text-[#52627a]">
                        <input type="checkbox" checked={q.obligatoria} onChange={(e) => cambiar(q.id, { obligatoria: e.target.checked })} className="h-4 w-4 accent-[#009fd9]" />
                        {en ? "Required" : "Obligatoria"}
                      </label>
                    </div>
                  </div>
                  <button type="button" onClick={() => onChange(value.filter((x) => x.id !== q.id))} aria-label={en ? "Remove question" : "Quitar pregunta"}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#64748b] hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {!lleno && (
        <button type="button" onClick={propia} data-testid="pregunta-propia" className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-full px-2 text-sm font-bold text-[#008fc3] hover:bg-[#f2fbfe]">
          <Plus className="h-4 w-4" /> {en ? "Write your own question" : "Escribir una pregunta propia"}
        </button>
      )}
    </section>
  );
}
