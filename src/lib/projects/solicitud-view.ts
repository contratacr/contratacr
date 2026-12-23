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
  status: "pending" | "accepted" | "declined";
  createdAt: string;
};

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
  chosenProfessionalId: string | null;
  /** Abrir el formulario de propuesta al llegar (?propuesta=1, desde la tarjeta de /mensajes). */
  openForm?: boolean;
};

/** Whether the professional looking at the request can still send or change a proposal: open, and theirs not answered yet. */
export const recibePropuesta = (vista: Pick<SolicitudVista, "status" | "own">): boolean =>
  vista.status === "open" && (!vista.own || vista.own.status === "pending");
