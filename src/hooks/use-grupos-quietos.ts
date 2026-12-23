"use client";

import { useState } from "react";

/**
 * Groups of a «Filtros» sheet while it is OPEN: a group that appears after a tap (more results, another choice) goes under
 * the ones already on screen, instead of above them pushing everything down under the finger. Opening the sheet again
 * shows them in their usual order.
 */
export function useGruposQuietos<T>(grupos: T[], clave: (grupo: T) => string, abierta: boolean): T[] {
  const [vistos, setVistos] = useState<string[] | null>(null);
  const claves = grupos.map(clave);
  if (!abierta) {
    if (vistos) setVistos(null);
    return grupos;
  }
  const orden = [...(vistos ?? []).filter((k) => claves.includes(k)), ...claves.filter((k) => !vistos?.includes(k))];
  if (!vistos || orden.join() !== vistos.join()) setVistos(orden);
  return orden.map((k) => grupos[claves.indexOf(k)]);
}
