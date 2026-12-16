"use client";

import type { ReactNode } from "react";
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
