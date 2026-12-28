"use client";

import { useSyncExternalStore } from "react";
import type { ProposalView, SolicitudVista } from "@/lib/projects/solicitud-view";

// The proposal just sent, for this visit: coming back from Mensajes shows the request as it was left, but its copy in the
// router is from before sending. With this the page says «Su propuesta» at once, without asking the server again.
const enviadas = new Map<string, ProposalView>();
const oyentes = new Set<() => void>();

export function anotarPropuesta(projectId: string, propuesta: Pick<ProposalView, "price" | "priceMax" | "needsVisit" | "startWhen" | "message">) {
  enviadas.set(projectId, { id: "", professionalId: "", proName: "", proAvatar: null, proSlug: null, rating: 0, reviewCount: 0, workPhotos: [], status: "pending", createdAt: new Date().toISOString(), ...propuesta });
  oyentes.forEach((avisar) => avisar());
}

/** They withdrew it: what was noted in this visit no longer counts. */
export function olvidarPropuesta(projectId: string) {
  if (enviadas.delete(projectId)) oyentes.forEach((avisar) => avisar());
}

/** What the server says about their proposal wins; the note only fills its absence. */
export function useVistaConPropuesta<T extends SolicitudVista | null | undefined>(vista: T): T {
  const nota = useSyncExternalStore((avisar) => { oyentes.add(avisar); return () => { oyentes.delete(avisar); }; }, () => (vista ? enviadas.get(vista.projectId) : undefined), () => undefined);
  return vista && nota && (!vista.own || vista.own.status === "withdrawn") && vista.viewer === "pro" ? { ...vista, own: nota } : vista;
}
