"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { abiertoAnotado, anotarAbierto, documentoPorHistorial, regresoPorHistorial } from "@/lib/volver-por-historial";

let documentoSinAbrir = true;

/** The ad to open first on a board: on a return through the history, the one that was open; otherwise none. */
export const abiertoAlVolver = (): string | null => (regresoPorHistorial() ? abiertoAnotado() : null);

/**
 * Notes the ad open in the right panel of a board with the place of its list, and opens it again on the way back
 * (volver-por-historial.ts). Returns the noted ad: it may sit further down than the first batch, so the board waits for it
 * while there is more to load instead of opening the first one.
 */
export function useAbiertoAlVolver(abierto: string, abrir: (id: string) => void): string | null {
  const [esperado, setEsperado] = useState(abiertoAlVolver);
  useLayoutEffect(() => {
    if (!documentoSinAbrir) return;
    documentoSinAbrir = false;
    const id = documentoPorHistorial() ? abiertoAnotado() : null;
    if (!id) return;
    // Once, before the first paint after hydration: the server cannot read what this tab remembers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEsperado(id);
    abrir(id);
  }, [abrir]);
  useEffect(() => { anotarAbierto(abierto); }, [abierto]);
  return esperado;
}
