"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ExpandToggle } from "@/components/dashboard/expand-toggle";
import { cn } from "@/lib/utils";

const ABRIR = "ccr:abrir-plegable";
/**
 * Abre las filas cerradas que esconden este elemento, antes de llevarle el foco (un campo con error dentro de una fila
 * cerrada). Es lo que antes se hacía con `details.open = true`; al volver, el elemento ya se ve.
 */
export function abrirFilasDe(elemento: Element | null | undefined) {
  for (let nodo = elemento?.closest("[data-plegable]"); nodo; nodo = nodo.parentElement?.closest("[data-plegable]")) nodo.dispatchEvent(new Event(ABRIR));
}

/**
 * UNA FILA QUE SE DESPLIEGA, en lugar del `<details>` nativo con su triángulo (contrato visual de «Administrar mi
 * negocio», sección 3): la fila entera es el botón, la flecha de `ExpandToggle` dice que se abre y el contenido aparece
 * debajo, dentro de la misma tarjeta. El contenido no se monta hasta abrirla, salvo con `montada`.
 *
 * `abiertaAlInicio`: un filtro que ya trae valor llega abierto, y si ese valor se quita la fila se cierra; entre tanto
 * manda la persona.
 */
export function FilaPlegable({ titulo, children, abiertaAlInicio = false, montada = false, className, atributos, alCambiar }: {
  titulo: ReactNode;
  children: ReactNode;
  abiertaAlInicio?: boolean;
  /** Dentro de un formulario: el contenido queda montado (oculto) al cerrarla, para que sus campos se envíen igual. */
  montada?: boolean;
  className?: string;
  atributos?: Record<`data-${string}`, string | undefined>;
  /** Avisa al abrir o cerrar (para pedir datos solo cuando se abre). */
  alCambiar?: (abierta: boolean) => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [abierta, setAbierta] = useState(abiertaAlInicio);
  // Si lo que la abría cambia (se quita el filtro que traía valor), la fila lo sigue, como hacía el `open` del nativo.
  const [previa, setPrevia] = useState(abiertaAlInicio);
  if (previa !== abiertaAlInicio) { setPrevia(abiertaAlInicio); setAbierta(abiertaAlInicio); }
  useEffect(() => {
    const nodo = caja.current;
    if (!nodo) return;
    const abrir = () => flushSync(() => setAbierta(true));
    // El navegador avisa de un campo obligatorio vacío: si está en una fila cerrada, se abre para que se vea.
    nodo.addEventListener(ABRIR, abrir);
    nodo.addEventListener("invalid", abrir, true);
    return () => { nodo.removeEventListener(ABRIR, abrir); nodo.removeEventListener("invalid", abrir, true); };
  }, []);
  return (
    <div {...atributos} ref={caja} data-plegable="" data-open={abierta ? "" : undefined} className={cn("rounded-2xl border border-[#e5e7eb] bg-white", className)}>
      <button type="button" aria-expanded={abierta} onClick={() => { setAbierta(!abierta); alCambiar?.(!abierta); }} className="group flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-4 py-1.5 text-left text-[15px] font-semibold text-[#162543] ccr-toque">
        <span className="min-w-0 break-words">{titulo}</span>
        <ExpandToggle open={abierta} className="mt-0" />
      </button>
      {abierta || montada ? <div hidden={!abierta} className="px-4 pb-4 pt-1">{children}</div> : null}
    </div>
  );
}
