import { createElement, type ElementType, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { claseTono, type TonoIcono } from "@/lib/iconos-tonos";

/**
 * EL icono mejorado del app (dueño 2026-11-27 y 2026-12-16): un glifo a línea azul marino (#162543, trazo 1.8) sobre una
 * caja redondeada con degradado. Dos tonos, los de «¿Cómo quiere empezar?»: `cielo` (vivo, «Ofrezco servicios») y
 * `hielo` (pálido, «Busco servicios»). Qué tono lleva cada cosa lo decide src/lib/iconos-tonos.ts, nunca la pantalla.
 * `activo` es la fila seleccionada (azul de marca pleno con glifo blanco). Sin hooks: sirve en servidor y en cliente.
 * IconBadge, IconCircle, rowIcon y BrandIconBadge son envoltorios de esta pieza.
 */
export const TAMANOS_ICONO = {
  sm: { box: "h-8 w-8", glyph: "h-4 w-4" },
  md: { box: "h-9 w-9", glyph: "h-[18px] w-[18px]" },
  lg: { box: "h-11 w-11", glyph: "h-[22px] w-[22px]" },
  xl: { box: "h-14 w-14", glyph: "h-7 w-7" },
} as const;
export type TamanoIcono = keyof typeof TAMANOS_ICONO;

export const ICONO_MEJORADO_TRAZO = 1.8;
export const ICONO_MEJORADO_CIRCULO = "grid shrink-0 place-items-center rounded-full";
/** Fila seleccionada: los valores de CAJA_ACTIVA de guia-de-la-app.tsx (producción). */
export const ICONO_MEJORADO_ACTIVO = { background: "linear-gradient(135deg, #33b8ea 0%, #0089c2 100%)", boxShadow: "0 10px 22px -10px rgba(0, 137, 194, 0.8)" } as const;

export function IconoMejorado({ icon, tono = "hielo", tamano = "md", activo = false, className, glyphClassName, data, children }: {
  icon?: ElementType;
  tono?: TonoIcono;
  tamano?: TamanoIcono;
  activo?: boolean;
  className?: string;
  glyphClassName?: string;
  data?: Record<string, string>;
  /** Algo que no es un glifo (iniciales, la marca): va tal cual dentro de la caja. */
  children?: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      {...data}
      data-icon-active={activo || undefined}
      data-icono-tono={activo ? undefined : tono}
      className={cn(ICONO_MEJORADO_CIRCULO, activo ? "text-white" : claseTono(tono), TAMANOS_ICONO[tamano].box, className)}
      style={activo ? ICONO_MEJORADO_ACTIVO : undefined}
    >
      {icon ? createElement(icon, { "aria-hidden": true, className: cn(TAMANOS_ICONO[tamano].glyph, glyphClassName), strokeWidth: ICONO_MEJORADO_TRAZO }) : children}
    </span>
  );
}
