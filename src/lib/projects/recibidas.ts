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
export const ETAPAS_RECIBIDAS = ["por_responder", "con_propuesta", "cerradas"] as const;
export type EtapaRecibida = (typeof ETAPAS_RECIBIDAS)[number];

/** `propuesta`: the status of this professional's proposal, null without one (or withdrawn). */
export function estadoDeRecibida(status: string, propuesta: string | null): EstadoRecibida {
  if (propuesta === "accepted" && status !== "cancelled" && status !== "completed") return "elegida";
  if (propuesta === "declined") return "no_elegida";
  if (status !== "open") return "cerrada";
  return propuesta ? "enviada" : "por_responder";
}

export function etapaDeRecibida(estado: EstadoRecibida): EtapaRecibida {
  if (estado === "por_responder") return "por_responder";
  return estado === "enviada" || estado === "elegida" ? "con_propuesta" : "cerradas";
}
