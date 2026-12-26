"use client";

import { useCallback, useEffect, useRef, type MouseEvent } from "react";
import { abrirCapa, trasHistorial, type CapaAbierta } from "@/lib/cerrar-con-atras";

/**
 * A window or a form whose steps are entries of the history (lib/cerrar-con-atras.ts). `camino`: the steps from the first
 * to the one on screen (see `caminoDePasos`). Going back calls `alVolver` with the step to show, or `null` to close.
 * Returns `soltar(luego)`: takes every entry out and then runs `luego` (close, or open another page).
 */
export function usePasosConAtras({ camino, activo = true, pagina = false, sigueDireccion = false, alVolver }: {
  camino: number[];
  activo?: boolean;
  /** The form is the page itself: back from its first step leaves the page. */
  pagina?: boolean;
  /** Its controls change the address of the page while it is open (filters): closing keeps the new address. */
  sigueDireccion?: boolean;
  alVolver: (paso: number | null) => void;
}) {
  const ultimo = useRef({ camino, alVolver });
  useEffect(() => { ultimo.current = { camino, alVolver }; });
  const capa = useRef<CapaAbierta | null>(null);
  useEffect(() => {
    if (!activo) return;
    const abierta = abrirCapa({ camino: ultimo.current.camino, pagina, sigueDireccion, alVolver: (paso) => ultimo.current.alVolver(paso) });
    capa.current = abierta;
    return () => { abierta.cerrar(); if (capa.current === abierta) capa.current = null; };
  }, [activo, pagina, sigueDireccion]);
  const clave = camino.join();
  useEffect(() => { capa.current?.poner(clave.split(",").map(Number)); }, [clave]);
  return useCallback((luego: () => void) => {
    capa.current?.cerrar();
    // When the history has to move first, its answer arrives inside `popstate`, and Next's router then goes back to the
    // address of that entry: a push made there was lost, and the form stayed on screen already sent (2026-12-25).
    let enElToque = true;
    trasHistorial(() => { if (enElToque) luego(); else window.setTimeout(luego, 0); });
    enElToque = false;
  }, []);
}

/**
 * A window that closes AND opens another page. The iPhone keeps a picture of the screen at the moment it is left and shows it
 * during the back swipe: with the window still open, going back showed its last step before the page (owner 2026-12-26). The
 * window goes first, the page behind is painted, and then the other one opens: never before the window's own entry has left
 * the history (a push during that step back undid it and was written again on top).
 */
export function cerrarYAbrir(cerrar: () => void, abrir: () => void): () => void {
  return () => {
    cerrar();
    window.setTimeout(() => {
      let enseguida = true;
      // Out of `popstate`, like `soltar` above: Next's router would lose the push.
      trasHistorial(() => { if (enseguida) abrir(); else window.setTimeout(abrir, 0); });
      enseguida = false;
    }, 60);
  };
}

/** For a link inside a window: the same as `cerrarYAbrir`. A click for another tab stays the browser's. */
export function alTocarEnlaceDeVentana(cerrar: () => void, ir: (href: string) => void) {
  return (evento: MouseEvent<HTMLAnchorElement>) => {
    if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    const { pathname, search, hash } = evento.currentTarget;
    cerrarYAbrir(cerrar, () => ir(pathname + search + hash))();
  };
}

/** Steps 0…`paso`. With `revision`, `paso` was opened with «Editar» from that last step: back returns to it. */
export function caminoDePasos(paso: number, revision?: number): number[] {
  const hasta = revision ?? paso;
  const camino = Array.from({ length: hasta + 1 }, (_, i) => i);
  return revision === undefined ? camino : [...camino, paso];
}

/** While `abierto`, the phone's back gesture (or the browser's arrow) calls `cerrar` instead of leaving the page. */
export function useCerrarConAtras(abierto: boolean, cerrar: () => void, { sigueDireccion = false }: { sigueDireccion?: boolean } = {}) {
  usePasosConAtras({ camino: [0], activo: abierto, sigueDireccion, alVolver: () => cerrar() });
}

/**
 * A picker with two levels, categories → the ones inside. Back goes up to the categories and then closes the picker, like its
 * arrow; before, it jumped out to the page behind (owner 2026-12-23).
 */
export function useSelectorConAtras<G>({ abierto, grupo, ponerGrupo, cerrar }: { abierto: boolean; grupo: G | null; ponerGrupo: (grupo: G | null) => void; cerrar: () => void }) {
  const ultimoGrupo = useRef<G | null>(null);
  useEffect(() => { if (grupo !== null) ultimoGrupo.current = grupo; }, [grupo]);
  usePasosConAtras({
    camino: grupo === null ? [0] : [0, 1],
    activo: abierto,
    alVolver: (paso) => { if (paso === null) cerrar(); else ponerGrupo(paso === 1 ? ultimoGrupo.current : null); },
  });
}
