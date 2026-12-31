"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { CABECERA_BOTON, CABECERA_TITULO } from "@/components/layout/cabecera";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import { cn } from "@/lib/utils";

/**
 * A swipe to the left closes the menu, like the site menu (same 55 px and direction test), and the menu follows the finger
 * (owner 2026-12-31). A mostly vertical drag stays the list's scroll.
 */
function useArrastreParaCerrar(cerrar: () => void) {
  const caja = useRef<HTMLDivElement>(null);
  const gesto = useRef<{ x: number; y: number; eje?: "x" | "y" } | null>(null);
  const reloj = useRef(0);
  useEffect(() => () => window.clearTimeout(reloj.current), []);
  const poner = (x: string, conTransicion: boolean) => {
    const el = caja.current;
    if (!el) return;
    // The entrance animation holds the position: it steps aside for the finger.
    el.style.animation = "none";
    el.style.transition = conTransicion ? "transform 240ms var(--ease-ccr)" : "none";
    el.style.transform = `translate3d(${x},0,0)`;
  };
  const mover = (e: React.TouchEvent) => {
    const g = gesto.current;
    if (!g) return null;
    const t = e.changedTouches[0];
    const dx = t.clientX - g.x, dy = Math.abs(t.clientY - g.y);
    if (!g.eje && Math.max(Math.abs(dx), dy) > 8) g.eje = -dx > dy * 1.5 ? "x" : "y";
    return g.eje === "x" ? Math.min(0, dx) : null;
  };
  const soltar = (dx: number | null) => {
    const arrastraba = gesto.current?.eje === "x";
    gesto.current = null;
    if (!arrastraba) return;
    if (dx !== null && -dx > 55) { poner("-100%", true); reloj.current = window.setTimeout(cerrar, 240); }
    else poner("0px", true);
  };
  const gestos = {
    onTouchStart: (e: React.TouchEvent) => { gesto.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; },
    onTouchMove: (e: React.TouchEvent) => { const dx = mover(e); if (dx !== null) poner(`${dx}px`, false); },
    onTouchEnd: (e: React.TouchEvent) => soltar(mover(e)),
    onTouchCancel: () => soltar(null),
  };
  return [caja, gestos] as const;
}

/** The side menu of a panel of its own on a phone («Mi negocio» and administration): the same column as on a computer, over the
 *  section. Back, Escape, the shade and a swipe to the left close it. */
export function CajonDelTelefono({ titulo, cerrar, textoCerrar, marca, pie, children }: {
  titulo: string; cerrar: () => void; textoCerrar: string; marca: ReactNode; pie: ReactNode; children: ReactNode;
}) {
  useCerrarConAtras(true, cerrar);
  const boton = useRef<HTMLButtonElement>(null);
  const [caja, arrastre] = useArrastreParaCerrar(cerrar);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    boton.current?.focus({ preventScroll: true });
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") { cerrar(); return; }
      if (e.key !== "Tab") return;
      const enfocables = caja.current?.querySelectorAll<HTMLElement>("a[href], button");
      if (!enfocables?.length) return;
      const primero = enfocables[0], ultimo = enfocables[enfocables.length - 1];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    // On a computer the column is always there: a window that grows closes this one.
    const ancho = window.matchMedia("(min-width: 1024px)");
    const alCrecer = () => { if (ancho.matches) cerrar(); };
    document.addEventListener("keydown", alTeclear);
    ancho.addEventListener("change", alCrecer);
    return () => { document.removeEventListener("keydown", alTeclear); ancho.removeEventListener("change", alCrecer); antes?.focus?.({ preventScroll: true }); };
  }, [caja, cerrar]);
  return (
    <AlCuerpo>
      <div className="fixed inset-0 z-[120] lg:hidden">
        <button type="button" tabIndex={-1} aria-hidden onClick={cerrar} className="absolute inset-0 bg-black/50" />
        <div ref={caja} role="dialog" aria-modal="true" aria-label={titulo} data-negocio-menu-abierto {...arrastre} className="touch-pan-y ccr-tope-seguro ccr-negocio-cajon absolute inset-y-0 left-0 flex w-full flex-col bg-[#0f172a] pb-[env(safe-area-inset-bottom)] text-white shadow-2xl">
          {/* The same row as the closed header: the ✕ where the ☰ was and the logo without moving. */}
          <div className="shrink-0">
            <div className="flex min-h-16 items-center px-1.5">
              <button ref={boton} type="button" data-native-back="menu" data-negocio-cerrar aria-label={textoCerrar} onClick={cerrar} className={cn(CABECERA_BOTON, "text-white hover:bg-white/10")}><X className="h-6 w-6" /></button>
              {marca}
              <p className={cn(CABECERA_TITULO, "min-w-0 flex-1 text-white")}>{titulo}</p>
            </div>
          </div>
          {children}
          {pie}
        </div>
      </div>
    </AlCuerpo>
  );
}
