"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * «HAY MÁS HACIA ALLÁ», EN EL TELÉFONO, para un filtro de etapas que no cabe entero (cinco etapas en 390 px).
 * La fila se sigue deslizando con el dedo, como en todo el app; aquí se le suma lo que faltaba para que se entienda:
 * el borde por donde sigue se desvanece y lleva una flechita, en lugar de una palabra cortada en seco («Canc»).
 * La flecha no es un botón más: no recibe toques, así que no tapa la etapa que anuncia.
 *
 * Envuelve al filtro ya dibujado (`StatusFilterTabs`) y mide sola la fila que se desliza. De 640 px en adelante las
 * etapas se reparten el ancho y esto no dibuja nada.
 */
export function PistaDeCarril({ children, className }: { children: ReactNode; className?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [hay, setHay] = useState({ antes: false, despues: false });
  useEffect(() => {
    const raiz = caja.current;
    if (!raiz) return;
    let fila: HTMLElement | null = null;
    const medir = () => {
      // La fila que de verdad se desliza: el primer descendiente más ancho que su caja.
      fila = fila && raiz.contains(fila) && fila.scrollWidth > fila.clientWidth + 2 ? fila
        : Array.from(raiz.querySelectorAll<HTMLElement>("*")).find((nodo) => nodo.scrollWidth > nodo.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(nodo).overflowX)) ?? null;
      const max = fila ? fila.scrollWidth - fila.clientWidth : 0;
      const antes = !!fila && fila.scrollLeft > 2, despues = !!fila && fila.scrollLeft < max - 2;
      setHay((previo) => (previo.antes === antes && previo.despues === despues ? previo : { antes, despues }));
    };
    const cuadro = requestAnimationFrame(medir);
    raiz.addEventListener("scroll", medir, { capture: true, passive: true });
    const observador = new ResizeObserver(medir);
    observador.observe(raiz);
    return () => { cancelAnimationFrame(cuadro); raiz.removeEventListener("scroll", medir, { capture: true }); observador.disconnect(); };
  }, []);
  const borde = "pointer-events-none absolute inset-y-0 z-[1] flex w-9 items-center text-[#52627a] sm:hidden";
  return (
    <div ref={caja} data-pista-de-carril={hay.despues ? "mas" : hay.antes ? "fin" : ""} className={cn("relative", className)}>
      {children}
      {hay.antes ? <span aria-hidden className={cn(borde, "left-0 justify-start rounded-l-xl bg-gradient-to-r from-[#e6edf4] from-40% to-transparent pl-1")}><ChevronLeft className="h-4 w-4" /></span> : null}
      {hay.despues ? <span aria-hidden className={cn(borde, "right-0 justify-end rounded-r-xl bg-gradient-to-l from-[#e6edf4] from-40% to-transparent pr-1")}><ChevronRight className="h-4 w-4" /></span> : null}
    </div>
  );
}
