"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Piezas de los formularios por pasos (2026-12-10): «Publicar empleo» y «Publicar promoción» se ordenan como
 * «Publicar solicitud» y «Solicitar cotización». Una pantalla por paso, «Paso N de M» con su barra, y al final un
 * resumen con «Editar» en cada fila. Los campos de cada formulario no cambian: solo se muestran por partes.
 */

/** Título de cada paso: el mismo de la solicitud. */
export const TITULO_PASO = "text-[19px] font-extrabold leading-snug text-[#162543]";

export function ProgresoDePasos({ paso, total, en = false }: { paso: number; total: number; en?: boolean }) {
  return (
    <div data-pasos-progreso>
      <p className="text-[13px] font-semibold text-[#68778d]" aria-live="polite">{en ? `Step ${paso} of ${total}` : `Paso ${paso} de ${total}`}</p>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#eef2f6]" aria-hidden>
        <div className="h-full w-full rounded-full bg-[#009FD9] transition-transform duration-300" style={{ transform: `translateX(${(paso / total) * 100 - 100}%)` }} />
      </div>
    </div>
  );
}

/**
 * Ir directo a un paso (2026-12-22): el currículum, la carta y la cotización que ya viene llena. Va debajo del
 * progreso; en el teléfono solo el número, desde 600 px de ancho disponible también el nombre.
 */
export function SaltoDePasos({ nombres, actual, hechos, onElegir, en = false }: { nombres: string[]; actual: number; hechos?: ReadonlySet<number>; onElegir: (paso: number) => void; en?: boolean }) {
  return (
    <div className="@container min-w-0">
      <ol data-pasos-salto className="grid gap-1.5 @[600px]:flex @[600px]:flex-wrap" style={{ gridTemplateColumns: `repeat(${nombres.length}, minmax(0, 1fr))` }}>
        {nombres.map((nombre, i) => {
          const paso = i + 1;
          const hecho = paso !== actual && !!hechos?.has(paso);
          return (
            <li key={nombre} className="min-w-0 @[600px]:shrink-0">
              <button
                type="button"
                onClick={() => onElegir(paso)}
                aria-current={paso === actual ? "step" : undefined}
                className={cn(
                  "inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full border px-0 text-[13px] font-semibold transition-colors @[600px]:w-auto @[600px]:px-3",
                  paso === actual ? "border-[#009FD9] bg-[#eef8fd] text-[#007fae]" : "border-[#e5e7eb] bg-white text-[#52627a] hover:text-[#162543]",
                )}
              >
                <span className={cn("inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold", paso === actual ? "bg-[#009FD9] text-white" : hecho ? "bg-[#d1f0e0] text-[#067647]" : "bg-[#eef3f7] text-[#52627a]")}>
                  {hecho ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : paso}
                </span>
                <span className="sr-only @[600px]:not-sr-only">{nombre}</span>
                {hecho && <span className="sr-only">{en ? " (done)" : " (completo)"}</span>}
              </button>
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
          <button type="button" onClick={() => onEditar(fila.paso)} data-resumen-editar={fila.id} className="shrink-0 rounded-full px-2 py-1 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">
            {en ? "Edit" : "Editar"}
          </button>
        </div>
      ))}
    </dl>
  );
}
