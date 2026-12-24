"use client";

import { FlechasDeCarril } from "@/components/ui/flechas-de-carril";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useActivaALaVista } from "@/hooks/use-activa-a-la-vista";
import { useDesvanecidoDeCarril } from "@/hooks/use-desvanecido-de-carril";
import { useArrastreHorizontal } from "@/hooks/use-arrastre-horizontal";
import { cn } from "@/lib/utils";

// Un carril horizontal (filtros, pestañas, nombres de sección) que dice "hay
// más" dejando asomar el siguiente filtro y desvaneciéndolo apenas en el borde
// por donde se puede seguir. La opción activa siempre se trae a la vista.
//
// ES LA FILA DE PESTAÑAS O FILTROS DE TODO EL APP (2026-12-24): una sola línea,
// rótulos enteros, y deslizar en vez de bajar a un segundo renglón. `Carril` es
// lo mismo sin contenedor propio, para filas que ya tienen su caja.
export function ScrollRail({
  className,
  children,
  "aria-label": ariaLabel,
  role,
  conFlechas = false,
  asomoMinimo = 0,
  sombra = false,
  carrilRef,
}: {
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
  role?: string;
  /**
   * Flechas en computadora, para cuando el carril sea la única forma de llegar
   * a lo que asoma. Apagadas por defecto: con el dedo el carril se arrastra
   * solo, y en una tarjeta que ya tiene sus botones, dos más para mover una
   * fila de texto pesan más de lo que ayudan.
   */
  conFlechas?: boolean;
  /**
   * Cuánto tiene que verse, como mínimo, de la opción que queda cortada a la
   * derecha. Si asoma menos, las anteriores ceden relleno (hasta 5 px por lado)
   * mediante --ccr-ajuste-carril, que las celdas restan de su padding. Con un
   * asomo de 6 px nadie notaba que había más opciones.
   */
  asomoMinimo?: number;
  /**
   * Para pestañas de solo texto sobre blanco: si el corte cae justo en el hueco
   * entre dos rótulos, el desvanecido no se ve (blanco sobre blanco). Una sombra
   * tenue en el borde lo dice igual, sin mover ni tapar nada.
   */
  sombra?: boolean;
  /** Si quien lo usa también necesita la fila (p. ej. el subrayado que se desliza). */
  carrilRef?: RefObject<HTMLDivElement | null>;
}) {
  const propio = useRef<HTMLDivElement | null>(null);
  const ref = carrilRef ?? propio;
  const { mascara, hayIzquierda, hayDerecha } = useDesvanecidoDeCarril(ref);
  useActivaALaVista(ref);
  useArrastreHorizontal(ref);
  // Lo que asoma por el borde tiene que NOTARSE: si la opción cortada se ve
  // menos que `asomoMinimo`, se aprieta un poco el espaciado para que asome
  // más. Sin esto la última opción se veía como un hilito contra el filo.
  useEffect(() => {
    const rail = ref.current;
    if (!rail || asomoMinimo <= 0) return;
    const ajustar = () => {
      if (rail.scrollLeft > 2) return;
      rail.style.setProperty("--ccr-ajuste-carril", "0px");
      const caja = rail.getBoundingClientRect();
      const hijos = Array.from(rail.children) as HTMLElement[];
      const cortado = hijos.findIndex((h) => { const r = h.getBoundingClientRect(); return r.left < caja.right - 1 && r.right > caja.right + 1; });
      if (cortado <= 0) return;
      const asomo = caja.right - hijos[cortado].getBoundingClientRect().left;
      if (asomo >= asomoMinimo) return;
      const ajuste = Math.min(5, Math.ceil((asomoMinimo - asomo) / (2 * cortado)));
      rail.style.setProperty("--ccr-ajuste-carril", `${ajuste}px`);
    };
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(rail);
    return () => observador.disconnect();
  }, [ref, asomoMinimo, children]);

  return (
    // Con flechas, el carril se mete hacia adentro en computadora para que las
    // flechas vivan en su propio margen y no queden encima del contenido.
    <div className={cn("group/carril relative min-w-0", conFlechas && "lg:px-7")}>
      <div
        ref={ref}
        role={role}
        aria-label={ariaLabel}
        style={{ maskImage: mascara, WebkitMaskImage: mascara }}
        data-ccr-degradado={mascara ? "" : undefined}
        className={cn("ccr-carril scrollbar-none overflow-x-auto", className)}
      >
        {children}
      </div>
      {sombra && ([["izquierda", hayIzquierda], ["derecha", hayDerecha]] as const).map(([lado, hay]) => (
        <span
          key={lado}
          aria-hidden="true"
          data-carril-sombra={lado}
          data-hay={hay ? "" : undefined}
          className={cn(
            "pointer-events-none absolute inset-y-0 w-6 from-[#162543]/[0.14] to-transparent opacity-0 transition-opacity duration-150 data-[hay]:opacity-100",
            lado === "derecha" ? "right-0 bg-gradient-to-l" : "left-0 bg-gradient-to-r",
          )}
        />
      ))}
      <FlechasDeCarril carril={ref} enMargen={conFlechas} />
    </div>
  );
}
