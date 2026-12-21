"use client";

import { SESSION_KEY_PREFIX, getDashboardCache, setDashboardCache, subscribeDashboardCache } from "@/lib/dashboard-prefetch-cache";

/**
 * Dónde vive la conversación del asistente en esta pestaña (useAssistantChat).
 * - Con sesión: el caché de la sesión (dashboard-prefetch-cache, clave `sesion:asistente:<cuenta>:<idioma>`, o
 *   `sesion:asistente-negocio:…` para el de Mi negocio), que se
 *   borra al cerrar sesión o al cambiar de cuenta.
 * - Visitante: sessionStorage propio. El caché de la sesión se vacía en cada evento de Auth sin cuenta (use-auth), y la
 *   conversación del visitante se perdía al volver de un perfil o de una búsqueda. Se borra también al cerrar sesión.
 */
export type Conversacion<M> = { id?: string; messages: M[] };

const VISITANTE = "contratacr:ai-session:visitante:";
const enMemoria = new Map<string, unknown>();
const oyentes = new Map<string, Set<() => void>>();

/** Cada asistente guarda SU conversación: el público (`publico`: /asistente, la ventana, la tarjeta de resultados) y el de
 *  Mi negocio (`negocio`: el botón flotante de Mi negocio) nunca comparten clave, así uno no muestra los mensajes del otro. */
export type ContextoAsistente = "publico" | "negocio";
export const claveDeConversacion = (userId: string | null | undefined, lang: "es" | "en", contexto: ContextoAsistente = "publico") => {
  const tramo = contexto === "negocio" ? "asistente-negocio" : "asistente";
  if (userId) return `${SESSION_KEY_PREFIX}${tramo}:${userId}:${lang}`;
  return contexto === "negocio" ? `${VISITANTE}negocio:${lang}` : `${VISITANTE}${lang}`;
};

export function leerConversacion<M>(clave: string, vacia: Conversacion<M>): Conversacion<M> {
  if (!clave.startsWith(VISITANTE)) return getDashboardCache<Conversacion<M>>(clave) ?? vacia;
  if (enMemoria.has(clave)) return enMemoria.get(clave) as Conversacion<M>;
  let valor: Conversacion<M> = vacia;
  try {
    const crudo = JSON.parse(window.sessionStorage.getItem(clave) || "null") as Conversacion<M> | null;
    if (crudo && Array.isArray(crudo.messages)) valor = crudo;
  } catch { /* sin almacenamiento: queda en memoria */ }
  enMemoria.set(clave, valor);
  return valor;
}

export function guardarConversacion<M>(clave: string, valor: Conversacion<M>) {
  if (!clave.startsWith(VISITANTE)) { setDashboardCache(clave, valor); return; }
  enMemoria.set(clave, valor);
  try { window.sessionStorage.setItem(clave, JSON.stringify(valor)); } catch { /* opcional */ }
  oyentes.get(clave)?.forEach((avisar) => avisar());
}

export function suscribirConversacion(clave: string, avisar: () => void) {
  if (!clave.startsWith(VISITANTE)) return subscribeDashboardCache(clave, avisar);
  const set = oyentes.get(clave) ?? new Set();
  set.add(avisar);
  oyentes.set(clave, set);
  return () => { set.delete(avisar); };
}

/** Al cerrar sesión: tampoco queda la conversación de visitante de esta pestaña. */
export function borrarConversacionDeVisitante() {
  for (const clave of [...enMemoria.keys()]) if (clave.startsWith(VISITANTE)) enMemoria.delete(clave);
  try {
    for (const k of Object.keys(window.sessionStorage)) if (k.startsWith(VISITANTE)) window.sessionStorage.removeItem(k);
  } catch { /* sin almacenamiento */ }
}
