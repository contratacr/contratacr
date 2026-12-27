"use client";

import { useEffect, useRef, useState } from "react";
import { usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { caminoHacia, pasoAnterior } from "@/lib/camino-de-pasos";
import { confirmarSalidaSinGuardar } from "@/lib/confirmar-salida";
import { sinCentinela } from "@/lib/retirar-centinela";
import { cerrarPaginaDeFormulario } from "@/lib/volver-por-historial";

/**
 * The steps of a form that publishes (a promotion, a job), as a page of its own or inside a window. Each step is one entry
 * of the history (lib/cerrar-con-atras.ts): the browser's back, the phone's gesture and the form's own «Atrás» go up ONE
 * step. From the step the form opened on, back leaves: the window closes, the page returns to the screen it was opened
 * from; with unsaved changes it asks first, like a link does.
 *
 * The page keeps an entry of its own for that first step (it is not `pagina`): that entry is what lets it ask before
 * leaving, so the unsaved-changes guard places no sentinel of its own between the steps.
 *
 * `irA`: the form's own way to show a step (it validates and scrolls). `cerrarVentana`: only inside a window.
 * `reemplazar`: where the page goes when nothing is behind it; it must REPLACE the entry.
 */
export function usePasosDeFormulario({ inicio, irA, cerrarVentana, reemplazar }: {
  inicio: number;
  irA: (paso: number) => void;
  cerrarVentana?: () => void;
  reemplazar: () => void;
}) {
  const [camino, setCamino] = useState<number[]>(() => [inicio]);
  const saliendo = useRef(false);
  // Noted once the page is on screen: while it is being drawn the address is still the one of the screen before (a form
  // opened for the second time), and «Cancelar» and «Salir sin guardar» did nothing.
  const ruta = useRef<string | null>(null);
  useEffect(() => { ruta.current = window.location.pathname; }, []);
  /** «Cancelar»: the window closes; the page goes back where it was opened from. Never a new entry. */
  const salir = () => {
    if (cerrarVentana) { cerrarVentana(); return; }
    // The history tells every open layer to close when the page itself is left (a jump to an older screen, or our own
    // exit landing): the page is already going away, and leaving again would be a second step back.
    if (saliendo.current || (ruta.current !== null && window.location.pathname !== ruta.current)) return;
    saliendo.current = true;
    cerrarPaginaDeFormulario(reemplazar);
  };
  const soltar = usePasosConAtras({
    // Steps count from 1 on screen and from 0 in the history, where an entry in sequence keeps «adelante» working.
    camino: camino.map((paso) => paso - 1),
    alVolver: (paso) => {
      if (paso !== null) irA(paso + 1);
      else if (!saliendo.current) confirmarSalidaSinGuardar(salir);
    },
  });
  return {
    paso: camino[camino.length - 1],
    /** The step «Atrás» goes to; null on the step the form opened on. */
    anterior: pasoAnterior(camino),
    ponerPaso: (paso: number) => setCamino((actual) => caminoHacia(actual, paso)),
    salir,
    /** Takes every entry of the form out and then runs `luego` (the page moves to what it has just published). */
    // On a page, the unsaved guard's own entry leaves too. Inside a window it belongs to the page underneath, which stays.
    soltar: (luego: () => void) => soltar(cerrarVentana ? luego : () => sinCentinela(luego)),
  };
}
