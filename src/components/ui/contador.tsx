import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * EL contador del app (dueño 2026-12-24): mensajes, notificaciones, menú, filtros y pestañas eran doce globos distintos (16, 17, 18
 * y 20 px; 9 a 13 px de letra). Uno solo: 18 px de alto, letra de 11, cifras del mismo ancho.
 *
 *  · `aviso` (celeste): algo espera a la persona, como mensajes sin leer.
 *  · `neutro` (gris): cuántos hay, sin pedir nada, como archivados o las pestañas de una lista.
 *  · `sobreIcono`: montado en la esquina del icono, con el borde blanco que lo separa. Corta en 9+; dentro de una fila, en 99+.
 *
 * Con cero no se dibuja. El nombre accesible lo da el botón o la fila («Mensajes (3)»), no este número.
 */
export const Contador = forwardRef<HTMLSpanElement, HTMLAttributes<HTMLSpanElement> & {
  valor: number;
  tono?: "aviso" | "neutro";
  sobreIcono?: boolean;
}>(function Contador({ valor, tono = "aviso", sobreIcono = false, className, ...resto }, ref) {
  if (!(valor > 0)) return null;
  const tope = sobreIcono ? 9 : 99;
  return (
    <span
      ref={ref}
      data-contador={tono}
      {...resto}
      className={cn(
        "inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none tabular-nums",
        tono === "aviso" ? "bg-[#009FD9] text-white" : "bg-[#e2e9f0] text-[#3f4f63]",
        sobreIcono && "pointer-events-none absolute -right-2 -top-2 ring-2 ring-white",
        className,
      )}
    >
      {valor > tope ? `${tope}+` : valor}
    </span>
  );
});
