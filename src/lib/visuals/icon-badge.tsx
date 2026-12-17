import type { ElementType, ReactNode } from "react";
import { IconoMejorado, ICONO_MEJORADO_ACTIVO, ICONO_MEJORADO_CIRCULO, ICONO_MEJORADO_TRAZO, type TamanoIcono } from "@/components/ui/icono-mejorado";
import type { TonoIcono } from "@/lib/iconos-tonos";

/**
 * The production «improved» icon (owner 2026-11-27), now one shared piece: components/ui/icono-mejorado.tsx with its two
 * tones (owner 2026-12-16: `cielo` / `hielo`, from «¿Cómo quiere empezar?»; which item gets which: lib/iconos-tonos.ts).
 * These names stay as thin wrappers so existing importers keep working. No hooks: usable from server and client.
 */
export type VisualIconSize = TamanoIcono;
export type { TonoIcono };

export const IMPROVED_ICON_CIRCLE = ICONO_MEJORADO_CIRCULO;
/** Same values as CAJA_ACTIVA of guia-de-la-app.tsx (production). */
export const IMPROVED_ICON_ACTIVE_STYLE = ICONO_MEJORADO_ACTIVO;
export const IMPROVED_ICON_STROKE = ICONO_MEJORADO_TRAZO;

/** The improved circle around a glyph. */
export function IconBadge({ icon, size = "md", active = false, tono = "hielo", className, glyphClassName, data }: { icon: ElementType; size?: VisualIconSize; active?: boolean; tono?: TonoIcono; className?: string; glyphClassName?: string; data?: Record<string, string> }) {
  return <IconoMejorado icon={icon} tamano={size} activo={active} tono={tono} className={className} glyphClassName={glyphClassName} data={data} />;
}

/** The same circle around something that is not a glyph: initials, the brand mark (avatar and notification fallbacks). */
export function IconCircle({ size = "md", tono = "hielo", className, children }: { size?: VisualIconSize; tono?: TonoIcono; className?: string; children: ReactNode }) {
  return <IconoMejorado tamano={size} tono={tono} className={className}>{children}</IconoMejorado>;
}
