"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { cn } from "@/lib/utils";

/** Its buttons. The fixed 44 px win over the app's search route, which resets the minimum height of buttons (globals.css). */
export const BOTON_DECISION = "inline-flex min-h-11! w-full items-center justify-center gap-2 rounded-full px-3 text-center text-sm font-bold leading-tight transition-colors disabled:opacity-60";
export const BOTON_DECISION_PRINCIPAL = `${BOTON_DECISION} bg-[#009FD9] text-white hover:bg-[#0089bb]`;
export const BOTON_DECISION_SECUNDARIO = `${BOTON_DECISION} border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]`;
export const BOTON_DECISION_TERCERO = `${BOTON_DECISION} text-[#667085] hover:text-[#162543]`;

/**
 * A QUESTION FOR THE PERSON, in the middle of the screen (owner, 2026-12-24: "¿Contrató a …?" and every notice like it is a
 * window where the person decides, not a card at the bottom). It never closes by itself nor by a tap outside unless
 * `tocarAfuera`: the X, Escape and the phone's back gesture mean "not now". `children` receives `salir`, for a button that
 * opens another page: it takes the window's entry out of the history first.
 */
export function VentanaDeDecision({ etiqueta, cerrar, onCerrar, tocarAfuera = false, className, claseX, claseFondo, atributos, children }: {
  /** Accessible name of the window. */
  etiqueta: string;
  /** Accessible name of the X. */
  cerrar: string;
  onCerrar: () => void;
  tocarAfuera?: boolean;
  className?: string;
  claseX?: string;
  claseFondo?: string;
  atributos?: Record<`data-${string}`, string>;
  children: (salir: (luego: () => void) => void) => ReactNode;
}) {
  const caja = useRef<HTMLDivElement | null>(null);
  const ultimo = useRef(onCerrar);
  useEffect(() => { ultimo.current = onCerrar; });
  const salir = usePasosConAtras({ camino: [0], alVolver: () => ultimo.current() });
  useEffect(() => {
    const soltar = lockBodyScroll();
    const antes = document.activeElement as HTMLElement | null;
    caja.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { ultimo.current(); return; }
      if (e.key !== "Tab" || !caja.current) return;
      const todos = [...caja.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled])")];
      if (!todos.length) return;
      const primero = todos[0], final = todos[todos.length - 1], actual = document.activeElement;
      if (!caja.current.contains(actual) || (e.shiftKey ? actual === primero || actual === caja.current : actual === final)) {
        e.preventDefault();
        (e.shiftKey ? final : primero).focus();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("keydown", tecla); soltar(); antes?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className={cn("fixed inset-0 z-[10060] grid touch-none place-items-center bg-[#0b1730]/55 p-5", claseFondo)} onClick={(e) => { if (tocarAfuera && e.target === e.currentTarget) onCerrar(); }}>
      <div ref={caja} tabIndex={-1} role="dialog" aria-modal="true" aria-label={etiqueta} {...atributos} className={cn("relative w-full max-w-[400px] rounded-[24px] bg-white p-6 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.5)] outline-none", className)}>
        {children(salir)}
        <button type="button" aria-label={cerrar} onClick={onCerrar} className={cn("absolute right-2.5 top-2.5 z-10 grid h-11 w-11 place-items-center rounded-full text-[#68778d] hover:bg-[#f2f6f9]", claseX)}><X className="h-5 w-5" aria-hidden /></button>
      </div>
    </div>,
    document.body,
  );
}
