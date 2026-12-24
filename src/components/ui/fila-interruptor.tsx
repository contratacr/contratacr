"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { cn } from "@/lib/utils";

/**
 * Una opción de sí/no: el rótulo y, al borde derecho, el interruptor,
 * el mismo de «Permitir llamadas». Había tres dibujos para lo mismo —casilla
 * nativa, casilla pintada a mano e interruptor— según quién escribió cada
 * pantalla. Una casilla queda para lo que SÍ es una casilla: aceptar términos
 * o marcar varias opciones de una lista.
 */
export function FilaInterruptor({
  titulo,
  ayuda,
  checked,
  onChange,
  disabled = false,
  cargando = false,
  className,
  testId,
  etiqueta,
}: {
  titulo: ReactNode;
  ayuda?: ReactNode;
  checked: boolean;
  onChange: (valor: boolean) => void;
  disabled?: boolean;
  /** Mientras guarda, el interruptor se cambia por la rueda. */
  cargando?: boolean;
  className?: string;
  testId?: string;
  /** Nombre corto para lectores de pantalla cuando la fila trae ayuda debajo. */
  etiqueta?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={etiqueta}
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={cn(
        // TEXTO A LA IZQUIERDA, INTERRUPTOR AL BORDE DERECHO, a media altura del texto (dueño 2026-12-23, como los
        // ajustes del teléfono): así varias filas seguidas dejan sus interruptores en la misma línea. En computadora la fila
        // no pasa de 32rem, la medida de los campos: si no, el control quedaba a casi mil píxeles de su rótulo.
        "flex min-h-11 w-full max-w-lg items-center justify-between gap-4 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/35 disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[#162543]">{titulo}</span>
        {ayuda && <span className="mt-0.5 block text-[13px] leading-snug text-[#68778d]">{ayuda}</span>}
      </span>
      {cargando ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#009FD9]" /> : <ToggleSwitch checked={checked} disabled={disabled} />}
    </button>
  );
}
