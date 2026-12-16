import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * C16 (registro, movimiento 2026-12-16): el rótulo del botón de enviar se vuelve un giro en su mismo lugar. El rótulo se
 * queda en la fila (invisible) y sostiene el ancho, así el botón no cambia de tamaño. Lo que pasa se anuncia aparte.
 * Se usa con `disabled={ocupado || …}` y sin el `loading` del Button (ese dibuja su propio giro a la izquierda).
 */
export function ContenidoQueGira({ ocupado, textoOcupado, children }: { ocupado: boolean; textoOcupado: string; children: ReactNode }) {
  return (
    <span className="grid min-w-0 place-items-center">
      <span aria-hidden={ocupado || undefined} className={cn("[grid-area:1/1] min-w-0 transition-[opacity,scale] duration-150 ease-ccr", ocupado && "scale-95 opacity-0")}>
        {children}
      </span>
      <span
        aria-hidden
        data-boton-giro
        className={cn(
          "[grid-area:1/1] h-5 w-5 rounded-full border-2 border-current border-t-transparent transition-opacity duration-150 ease-ccr",
          ocupado ? "animate-spin opacity-100" : "opacity-0",
        )}
      />
      {ocupado && <span role="status" className="sr-only">{textoOcupado}</span>}
    </span>
  );
}
