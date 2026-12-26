"use client";

import { createContext, createElement, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

// Un solo esqueleto por carga (2026-12-01, revisión visual de Pro). Los esqueletos esperan 180 ms antes de verse
// (`ccr-delayed-loading`) para que una carga rápida no destelle. Pero cuando un esqueleto RELEVA a otro (el de la ruta,
// luego el de la sesión, luego el del código de la sección, luego el de sus datos) esa espera dejaba la zona en blanco
// entre uno y otro: la persona veía esqueleto, blanco y esqueleto otra vez en el mismo lugar. El esqueleto que sigue a
// otro se ve en el acto, así que la página muestra uno continuo hasta que llega el contenido.
// «Sigue a otro» = hay otro esqueleto montado, uno se quitó hace menos de CONTINUIDAD_MS, o el documento todavía no
// tuvo un momento sin esqueletos (la primera carga empieza con el de la ruta, que se pinta desde el servidor).

const CONTINUIDAD_MS = 700;
let montados = 0;
let ultimaSalida = Number.NEGATIVE_INFINITY;
let quieto = false;
let temporizador: ReturnType<typeof setTimeout> | undefined;

function revisarQuietud() {
  if (temporizador) clearTimeout(temporizador);
  if (montados === 0) temporizador = setTimeout(() => { if (montados === 0) quieto = true; }, CONTINUIDAD_MS);
}
if (typeof window !== "undefined") revisarQuietud();

function sigueAOtro() {
  return !quieto || montados > 0 || performance.now() - ultimaSalida < CONTINUIDAD_MS;
}
const sinSuscripcion = () => () => {};

// A screen that is ALREADY painted and swaps one of its areas on a tap (a section of Mi panel opened from its list): the
// 180 ms wait would leave that area blank between the tap and the skeleton (content, blank, skeleton, content; QA
// 2026-12-23). Inside this provider every skeleton shows at once: the area goes straight from the tap to its skeleton.
const SinEsperaContext = createContext(false);
export function EsqueletosSinEspera({ children }: { children: ReactNode }) {
  return createElement(SinEsperaContext.Provider, { value: true }, children);
}

/**
 * true cuando este esqueleto releva a otro y debe verse sin espera. `forzado` lo fija (también en el servidor), para
 * el que siempre releva al de la ruta. Cada esqueleto que lo usa cuenta como montado mientras está en pantalla.
 */
export function useEsqueletoInmediato(forzado?: boolean) {
  // Se decide UNA vez, al aparecer: después este mismo esqueleto cuenta como montado y no debe cambiar de idea.
  const sinEspera = useContext(SinEsperaContext);
  const decidido = useRef<boolean | null>(null);
  const leer = () => {
    if (decidido.current === null) decidido.current = forzado ?? (sinEspera || sigueAOtro());
    return decidido.current;
  };
  const inmediato = useSyncExternalStore(sinSuscripcion, leer, () => forzado ?? sinEspera);
  useEffect(() => {
    montados += 1;
    if (temporizador) clearTimeout(temporizador);
    return () => {
      montados -= 1;
      ultimaSalida = performance.now();
      revisarQuietud();
    };
  }, []);
  return inmediato;
}

/** Marca un esqueleto que se pinta en el servidor (el de una ruta), para que el que lo releve se vea sin espera. */
export function MarcaDeEsqueleto() {
  useEsqueletoInmediato(false);
  return null;
}
