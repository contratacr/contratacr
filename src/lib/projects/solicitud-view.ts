/** Lo que la ficha de una solicitud con propuestas recibe del servidor (migración 650). Sin datos de
 *  contacto. Las fotos del problema solo vienen para el dueño y para profesionales; a los demás, solo cuántas son. */
export type ProposalView = {
  id: string;
  professionalId: string;
  proName: string;
  proAvatar: string | null;
  proSlug: string | null;
  rating: number;
  reviewCount: number;
  /** Fotos reales de trabajos del perfil del profesional, en miniatura. Sin fotos, ninguna. */
  workPhotos: string[];
  price: number | null;
  priceMax: number | null;
  needsVisit: boolean;
  startWhen: string | null;
  message: string;
  status: "pending" | "accepted" | "declined" | "withdrawn";
  createdAt: string;
  /** Suspended, or the account was closed: they cannot be chosen. */
  unavailable?: boolean;
};

/** Which button goes first once somebody was chosen; the other one is the second, except in `solo_mensajes`. */
export type CanalDeElegida = "mensajes" | "whatsapp" | "solo_mensajes";

/** Whether a professional who was not chosen may write by WhatsApp, or could in a few days (respaldo-whatsapp.ts). */
export type RespaldoDeWhatsapp = "espera" | "puede";

export type SolicitudVista = {
  projectId: string;
  title: string;
  status: string;
  categoryId: string | null;
  answers: Array<{ id: string; label: string; value: string }>;
  photos: string[];
  photoCount: number;
  viewer: "owner" | "pro" | "guest" | "user";
  /** Una "Solicitar cotización" a un solo profesional. */
  direct: boolean;
  proposals?: ProposalView[];
  own?: ProposalView | null;
  /** Only for the owner: what they answered, to correct it, and whether the service can still change. */
  editable?: { answers: Record<string, string>; fixedService: boolean };
  chosenProfessionalId: string | null;
  /** Only for a professional: their own profile. */
  professionalId?: string;
  /** This professional cannot answer it (asked to someone else, or their account is suspended): the form is not offered. */
  sinPermiso?: boolean;
  /** Only for the client who chose and for the chosen one, with the rule `channel` on. */
  canal?: CanalDeElegida;
  /** Only for whoever sent a proposal that waits, in a request that was published with that condition. */
  respaldo?: RespaldoDeWhatsapp;
  /** Abrir el formulario de propuesta al llegar (?propuesta=1, desde la tarjeta de /mensajes). */
  openForm?: boolean;
};

/** Whether the professional looking at the request can still send or change a proposal: open, theirs to answer, and not answered
 *  yet. The same conditions POST /api/projects/proposals checks. */
export const recibePropuesta = (vista: Pick<SolicitudVista, "status" | "own" | "sinPermiso">): boolean =>
  vista.status === "open" && !vista.sinPermiso && (!vista.own || vista.own.status === "pending" || vista.own.status === "withdrawn");

/** Whether the page draws its own «Enviar propuesta». Who still needs an account or a profile already has that block in the
 *  page («Envíe su propuesta», with its two buttons): a second button said the same thing twice (2026-12-31). */
export const conBotonDePropuesta = (vista: Pick<SolicitudVista, "status" | "own" | "sinPermiso" | "viewer">): boolean =>
  vista.viewer !== "guest" && vista.viewer !== "user" && recibePropuesta(vista);
