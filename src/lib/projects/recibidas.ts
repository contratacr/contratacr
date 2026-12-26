/** «Solicitudes de clientes» of Mi panel: what clients asked THIS professional for, and the published requests they sent a
 *  proposal to. What the person asked for as a client is «Mis solicitudes», another section. */
export type SolicitudRecibida = {
  id: string;
  title: string;
  categoryId: string | null;
  zone: string;
  createdAt: string;
  /** Asked only to this professional («Solicitar cotización»). */
  direct: boolean;
  estado: EstadoRecibida;
};

export type EstadoRecibida = "por_responder" | "enviada" | "elegida" | "no_elegida" | "cerrada";
/** The same two groups as «Mis solicitudes», Empleos and Promociones; the card says what is pending in each one (owner 2026-12-25). */
export type EtapaRecibida = "activas" | "cerradas";

/** `propuesta`: the status of this professional's proposal, null without one (or withdrawn). */
export function estadoDeRecibida(status: string, propuesta: string | null): EstadoRecibida {
  if (propuesta === "accepted" && status !== "cancelled" && status !== "completed") return "elegida";
  if (propuesta === "declined") return "no_elegida";
  if (status !== "open") return "cerrada";
  return propuesta ? "enviada" : "por_responder";
}

export function etapaDeRecibida(estado: EstadoRecibida): EtapaRecibida {
  return estado === "no_elegida" || estado === "cerrada" ? "cerradas" : "activas";
}

/** What needs an answer first, then where the client chose this person, then what waits for the client. The order by date stays inside each group. */
const ORDEN: EstadoRecibida[] = ["por_responder", "elegida", "enviada", "no_elegida", "cerrada"];
export const ordenarRecibidas = <T extends { estado: EstadoRecibida }>(lista: readonly T[]): T[] => [...lista].sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado));
