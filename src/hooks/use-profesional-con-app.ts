"use client";

import { createContext, createElement, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";

export type InitialAvailability = { viewerId: string; values: Record<string, boolean>; resolvedAt: number; /** Of a request, a job or a promotion, where the channel also depends on whoever looks. */ publication?: boolean };
const InitialAvailabilityContext = createContext<InitialAvailability | null>(null);
export function ContactAvailabilityProvider({ children, ...initial }: InitialAvailability & { children: ReactNode }) {
  return createElement(InitialAvailabilityContext.Provider, { value: initial }, children);
}

// A result owns one channel lookup. Its contact button consumes that resolved
// value instead of subscribing a second time or entering its own loading state.
const ResolvedContactContext = createContext<{ professionalId: string; value: boolean } | null>(null);
/** `value` null: not known yet, nothing is handed down (the tree keeps its shape, so the card is not mounted again when it is). */
export function ResolvedContactAvailabilityProvider({ children, professionalId, value }: { professionalId: string; value: boolean | null; children: ReactNode }) {
  return createElement(ResolvedContactContext.Provider, { value: value === null ? null : { professionalId, value } }, children);
}

// Inside a search result whose channel is still unknown: the message button draws a skeleton pill of its own size
// instead of the «Cargando…» spinner, and the rest of the card shows (SearchCardContactBoundary).
const ContactSkeletonContext = createContext(false);
export function ContactSkeletonProvider({ activo = true, children }: { activo?: boolean; children: ReactNode }) {
  return createElement(ContactSkeletonContext.Provider, { value: activo }, children);
}
export function useContactSkeleton() {
  return useContext(ContactSkeletonContext);
}

// Viewer-scoped, short-lived reachability. Never persist network failures as
// WhatsApp for the entire session; a newly registered app must become reachable.
// «No» was asked again every 15 s on every visible result page (2026-12-22); it changes as rarely as «yes».
const AVAILABILITY_MS = 60_000;
type Availability = { value: boolean; expiresAt: number; resolvedAt: number };
const conocidos = new Map<string, Availability>();
let pendientes = new Set<string>();
const pedidos = new Set<string>();
let temporizador: number | null = null;
const oyentes = new Set<() => void>();

/** The key of what was asked from a publication: the same professional may have another channel there. */
const DE_PUBLICACION = ":publicacion";
const professionalOf = (key: string) => key.split(":")[1];

function suscribir(avisar: () => void) {
  oyentes.add(avisar);
  return () => { oyentes.delete(avisar); };
}
function encolar(id: string) {
  if (pedidos.has(id) || (conocidos.get(id)?.expiresAt ?? 0) > Date.now()) return;
  pedidos.add(id);
  pendientes.add(id);
  if (temporizador === null) temporizador = window.setTimeout(() => { void preguntar(); }, 30);
}
async function preguntar() {
  temporizador = null;
  const ids = [...pendientes];
  pendientes = new Set();
  const lotes: string[][] = [];
  for (const some of [ids.filter(id => !id.endsWith(DE_PUBLICACION)), ids.filter(id => id.endsWith(DE_PUBLICACION))])
    for (let i = 0; i < some.length; i += 60) lotes.push(some.slice(i, i + 60));
  for (const lote of lotes) {
    // In one request they are all of a publication or none is.
    const publication = lote[0].endsWith(DE_PUBLICACION);
    const professionalIds = lote.map(professionalOf);
    try {
      const res = await fetch(`/api/direct-chat?conApp=${professionalIds.join(",")}${publication ? "&en=publicacion" : ""}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error("availability-unavailable");
      const json = await res.json() as { conApp?: Record<string, boolean> };
      for (const id of lote) {
        const value = json.conApp?.[professionalOf(id)];
        if (typeof value !== "boolean") throw new Error("availability-missing");
        conocidos.set(id, { value, expiresAt: Date.now() + AVAILABILITY_MS, resolvedAt: Date.now() });
      }
    } catch {
      for (const id of lote) {
        // Preserve a confirmed channel through a transient failure. Unknown
        // recipients can still use WhatsApp, with an automatic retry in 5s.
        conocidos.set(id, { value: conocidos.get(id)?.value ?? false, expiresAt: Date.now() + 5_000, resolvedAt: Date.now() });
      }
    } finally {
      lote.forEach(id => pedidos.delete(id));
    }
  }
  oyentes.forEach(avisar => avisar());
}

/** null pending, true shared chat, false WhatsApp; no anonymous lookup. */
export function useProfesionalConApp(professionalId: string | undefined, activo: boolean, publication = false) {
  const { user, loading } = useAuth();
  const initial = useContext(InitialAvailabilityContext);
  const resolved = useContext(ResolvedContactContext);
  const inherited = activo && resolved && resolved.professionalId === professionalId ? resolved.value : undefined;
  const seed = initial && !!initial.publication === publication && initial.viewerId === user?.id && professionalId ? initial.values[professionalId] : undefined;
  const seedResolvedAt = initial?.resolvedAt ?? 0;
  const seedExpiry = initial ? initial.resolvedAt + AVAILABILITY_MS : 0;
  const consultar = Boolean(inherited === undefined && activo && !loading && user && professionalId);
  const cacheId = user && professionalId ? `${user.id}:${professionalId}${publication ? DE_PUBLICACION : ""}` : "";
  useEffect(() => {
    if (!consultar || !cacheId) return;
    if (typeof seed === "boolean" && seedExpiry > Date.now() && (conocidos.get(cacheId)?.resolvedAt ?? 0) < seedResolvedAt) {
      conocidos.set(cacheId, { value: seed, expiresAt: seedExpiry, resolvedAt: seedResolvedAt });
    }
    const refresh = () => { if (document.visibilityState !== "hidden") encolar(cacheId); };
    refresh();
    const timer = window.setInterval(refresh, 5_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [consultar, cacheId, seed, seedExpiry, seedResolvedAt]);
  return useSyncExternalStore(
    suscribir,
    () => {
      if (!activo || !professionalId) return false;
      if (typeof inherited === "boolean") return inherited;
      if (loading) return null;
      if (!user) return false;
      const cached = conocidos.get(cacheId);
      return typeof seed === "boolean" && (cached?.resolvedAt ?? 0) < seedResolvedAt ? seed : cached?.value ?? null;
    },
    () => inherited ?? (!activo || !professionalId || (!loading && !user) ? false : seed ?? null),
  );
}
