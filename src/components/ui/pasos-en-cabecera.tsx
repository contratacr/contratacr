"use client";

import { createContext, useContext, useLayoutEffect } from "react";
import { cn } from "@/lib/utils";

/**
 * Los pasos de un formulario, como rayitas finas bajo el título de su cabecera (dueño 2026-12-27, en lugar de la fila de
 * íconos). Una sola pieza para todas las cabeceras; cada una la recibe por el camino más corto:
 *  - la cabecera es del propio formulario, o recibe el paso como dato (FocusedHeader): dibuja <RayitasDePasos/>;
 *  - la cabecera es de la ventana (`Modal`) o de la barra del sitio (LandingNavbar): el formulario pone
 *    <PasosDelFormulario/> y ellas las dibujan. El aviso va en un efecto de capa: llega antes de pintar.
 * Van en posición absoluta: ni el alto de la cabecera ni el lugar del título dependen de ellas.
 * El currículum y la carta conservan sus íconos (`ProgresoDePasos`), porque ahí se tocan para saltar.
 */
export type Pasos = { paso: number; total: number; /** Un paso ya pasado que quedó sin completar. */ falta?: number };

const LUGAR = {
  /** Una cabecera de 64 px con el título al centro. */
  cabecera: "absolute bottom-[7px] left-1/2 -translate-x-1/2",
  /** La de una ventana: al centro en el teléfono; desde 640 px bajo el título, que ahí va a la izquierda (su caja es `sm:relative`). */
  ventana: "absolute bottom-[7px] left-1/2 -translate-x-1/2 sm:bottom-auto sm:left-0 sm:top-full sm:mt-[5px] sm:translate-x-0",
  /** Computadora: la barra del sitio no dice el nombre del formulario; van bajo su propio título. */
  formulario: "hidden lg:flex",
} as const;

export function RayitasDePasos({ paso, total, falta, lugar, className }: Pasos & { lugar: keyof typeof LUGAR; className?: string }) {
  return (
    <span aria-hidden data-pasos-progreso data-pasos-lugar={lugar} className={cn("pointer-events-none flex h-1 w-[150px] gap-1", LUGAR[lugar], className)}>
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const estado = n === paso ? "actual" : n === falta ? "falta" : n < paso ? "hecho" : "pendiente";
        return <span key={n} data-rayita={estado} className={cn("h-1 min-w-0 flex-1 rounded-full", estado === "actual" || estado === "hecho" ? "bg-[#009fd9]" : "bg-[#dce6ee]")} />;
      })}
    </span>
  );
}

/** Lo pone una ventana alrededor de su contenido; el formulario de adentro le dice en qué paso va. */
export const PasosDeVentana = createContext<((pasos: Pasos | null) => void) | null>(null);

export const EVENTO_PASOS_EN_BARRA = "ccr:section-pasos";
type ConPasos = { __ccrSectionPasos?: Pasos | null };
/** Lo último que publicó un formulario, para una barra que monta después de él. */
export const pasosPublicados = () => (window as unknown as ConPasos).__ccrSectionPasos ?? null;
function publicarEnBarra(pasos: Pasos | null) {
  (window as unknown as ConPasos).__ccrSectionPasos = pasos;
  window.dispatchEvent(new CustomEvent<Pasos | null>(EVENTO_PASOS_EN_BARRA, { detail: pasos }));
}

/**
 * Va dentro del formulario, una sola vez: «Paso N de M» para lectores de pantalla (no ocupa lugar) y, si está en una
 * ventana, las rayitas de su cabecera. `enBarra`: el título lo lleva la barra del sitio (SectionHeaderTitle).
 */
export function PasosDelFormulario({ paso, total, falta, nombreQueFalta, en = false, enBarra = false }: Pasos & { nombreQueFalta?: string; en?: boolean; enBarra?: boolean }) {
  const publicarEnVentana = useContext(PasosDeVentana);
  useLayoutEffect(() => {
    publicarEnVentana?.({ paso, total, falta });
    if (enBarra) publicarEnBarra({ paso, total, falta });
  }, [publicarEnVentana, enBarra, paso, total, falta]);
  useLayoutEffect(() => () => {
    publicarEnVentana?.(null);
    if (enBarra) publicarEnBarra(null);
  }, [publicarEnVentana, enBarra]);
  const pendiente = falta !== undefined && falta < paso;
  return (
    <p className="sr-only" aria-live="polite" data-pasos-texto>
      {en ? `Step ${paso} of ${total}` : `Paso ${paso} de ${total}`}
      {pendiente && (en ? `. Step ${falta} is not complete${nombreQueFalta ? `: ${nombreQueFalta}` : ""}` : `. Falta completar el paso ${falta}${nombreQueFalta ? `: ${nombreQueFalta}` : ""}`)}
    </p>
  );
}
