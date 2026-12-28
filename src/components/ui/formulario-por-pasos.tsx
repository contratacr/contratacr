"use client";

import { useState, type ElementType, type ReactNode } from "react";
import { Check } from "lucide-react";
import { IconoMejorado } from "@/components/ui/icono-mejorado";
import { cn } from "@/lib/utils";

/**
 * Piezas de los formularios por pasos (2026-12-10): «Publicar empleo» y «Publicar promoción» se ordenan como
 * «Publicar solicitud» y «Solicitar cotización». Una pantalla por paso, las rayitas en la cabecera (pasos-en-cabecera.tsx), y al final un
 * resumen con «Editar» en cada fila. Los campos de cada formulario no cambian: solo se muestran por partes.
 */

/** Título de cada paso: el mismo de la solicitud. */
export const TITULO_PASO = "text-[19px] font-extrabold leading-snug text-[#162543]";

export type PasoConIcono = { icono: ElementType; nombre: string };

/**
 * The steps of the resume and the letter (owner 2026-12-23): one small improved icon per step. The one on screen is filled in
 * the brand blue; each finished one gets its check. `hechos` says which are finished when the tool knows it from the
 * data (resume, letter); without it, the steps already left behind with «Siguiente» are. With `onElegir` each icon opens
 * its step (a document that is already filled in), and from 600 px of available width its name is shown too.
 * Only the resume and the letter since 2026-12-27: every other form shows its steps in the header (pasos-en-cabecera.tsx).
 */
export function ProgresoDePasos({ paso, pasos, hechos, onElegir, en = false }: { paso: number; pasos: PasoConIcono[]; hechos?: ReadonlySet<number>; onElegir?: (paso: number) => void; en?: boolean }) {
  const [alcanzado, setAlcanzado] = useState(paso);
  if (paso > alcanzado) setAlcanzado(paso);
  const total = pasos.length;
  const compacto = total > 8;
  // A container only where its width decides something, and never inside a <fieldset>: Chrome left the steps with no height after the first one (2026-12-26).
  return (
    <div data-pasos-progreso className={cn("min-w-0", onElegir && "@container")}>
      {/* Said, not shown (owner 2026-12-27): the icons with their checks already show where one is. */}
      <p className="sr-only" aria-live="polite" data-pasos-texto>{en ? `Step ${paso} of ${total}` : `Paso ${paso} de ${total}`}</p>
      <ol data-pasos-iconos className="grid" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {pasos.map(({ icono, nombre }, i) => {
          const n = i + 1;
          const actual = n === paso;
          const hecho = !actual && (hechos ? hechos.has(n) : n < Math.max(alcanzado, paso));
          const cuerpo = (
            <>
              <span className="relative z-[1] inline-flex rounded-full bg-white p-0.5">
                <IconoMejorado icon={icono} tamano="sm" activo={actual} className={compacto ? "h-7 w-7" : undefined} glyphClassName={cn(!actual && !hecho && "opacity-50")} />
                {hecho && (
                  <span data-paso-hecho className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full bg-[#079455] text-white ring-2 ring-white">
                    <Check className="h-2.5 w-2.5" strokeWidth={4} aria-hidden />
                  </span>
                )}
              </span>
              <span className={cn("sr-only", onElegir && "@[600px]:not-sr-only @[600px]:mt-1 @[600px]:block @[600px]:px-1 @[600px]:text-center @[600px]:text-[12px] @[600px]:font-semibold @[600px]:leading-4", actual ? "text-[#007fae]" : "text-[#52627a]")}>{nombre}</span>
              {hecho && <span className="sr-only">{en ? " (done)" : " (completo)"}</span>}
            </>
          );
          const clase = "relative flex w-full flex-col items-center rounded-xl";
          return (
            <li key={n} data-paso-icono={n} data-paso-estado={actual ? "actual" : hecho ? "hecho" : "pendiente"} aria-current={actual ? "step" : undefined} className="relative min-w-0">
              {i > 0 && <span aria-hidden className={cn("absolute right-1/2 top-[17px] h-0.5 w-full", n <= Math.max(alcanzado, paso) ? "bg-[#9fd8ee]" : "bg-[#eef2f6]")} />}
              {onElegir
                ? <button type="button" onClick={() => onElegir(n)} className={cn(clase, "min-h-11")}>{cuerpo}</button>
                : <span className={clase}>{cuerpo}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Envoltorio de un grupo de campos. Fuera del modo por pasos es `contents`: no existe para la cuadrícula y el
 * formulario se ve igual que siempre. En el modo por pasos, los pasos que no se ven siguen en el documento (ocultos):
 * así sus campos conservan lo escrito y siguen entrando en el envío.
 */
export function GrupoDePaso({ activo, paso, actual, className, children }: { activo: boolean; paso: number; actual: number; className?: string; children: ReactNode }) {
  if (!activo) return <div className="contents">{children}</div>;
  return <div data-form-paso-grupo={paso} hidden={paso !== actual} className={cn(paso === actual && className)}>{children}</div>;
}

export type FilaDeResumen = { id: string; label: string; value: string; paso: number };

/** El resumen del último paso: una fila por dato, cada una con su vuelta atrás. Los textos largos parten, nunca se cortan. */
export function ResumenDePasos({ filas, onEditar, en = false }: { filas: FilaDeResumen[]; onEditar: (paso: number) => void; en?: boolean }) {
  return (
    <dl data-pasos-resumen className="divide-y divide-[#eef2f6] border-y border-[#eef2f6]">
      {filas.map((fila) => (
        <div key={fila.id} data-resumen-fila={fila.id} className="flex items-start gap-3 py-3">
          <div className="min-w-0 flex-1">
            <dt className="text-[13px] text-[#68778d]">{fila.label}</dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-[15px] font-semibold text-[#162543] [overflow-wrap:anywhere]">{fila.value}</dd>
          </div>
          <button type="button" onClick={(e) => { if (e.detail < 2) onEditar(fila.paso); /* the second tap of a double tap on «Siguiente» fell here and went back a step */ }} data-resumen-editar={fila.id} className="-mr-2 -mt-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-3 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">
            {en ? "Edit" : "Editar"}
          </button>
        </div>
      ))}
    </dl>
  );
}
