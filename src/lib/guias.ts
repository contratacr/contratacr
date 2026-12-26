import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";

/**
 * Las guías de "Mi panel" (ventana Guías): una por cosa que la persona quiere lograr, con la pantalla real en cada paso.
 * Textos: messages `proPanel.guides.items.<id>`. Imágenes: public/guias/<idioma>/<id>-<paso>.webp, que se vuelven a tomar
 * con scripts/guias/capturar-guias.mjs cuando una pantalla cambia (y se sube VERSION_DE_IMAGENES).
 * `npm run text:check` revisa que cada guía tenga sus textos, sus imágenes y un destino que exista.
 */
export type SeccionDeGuias = "offer" | "hire" | "work" | "account";
export type DestinoDeGuia = {
  tab?: "home" | "completion" | "services" | "photos" | "quotes" | "sent_projects" | "cv" | "notifications" | "profile" | "soporte";
  href?: string;
  mode?: "use" | "offer";
};
export type Guia = {
  id: string;
  section: SeccionDeGuias;
  /** Pasos del perfil (professional-completion.ts) que la dan por hecha. */
  hecha?: readonly string[];
  stepCount: number;
} & DestinoDeGuia;

const GUIAS_DEL_PANEL = [
  { id: "moreClients", section: "offer", tab: "home", mode: "offer", stepCount: 3 },
  { id: "sendProposal", section: "offer", href: "/solicitudes", stepCount: 4 },
  { id: "services", section: "offer", tab: "services", mode: "offer", hecha: ["services", "serviceInfo"], stepCount: 4 },
  { id: "showWork", section: "offer", tab: "photos", mode: "offer", hecha: ["portfolio"], stepCount: 4 },
  { id: "askReviews", section: "offer", tab: "home", hecha: ["reviews"], stepCount: 3 },
  { id: "makeQuote", section: "offer", tab: "quotes", mode: "offer", stepCount: 4 },
  { id: "findPro", section: "hire", href: "/buscar", stepCount: 4 },
  { id: "publishRequest", section: "hire", tab: "sent_projects", mode: "use", stepCount: 4 },
  { id: "chooseProposal", section: "hire", tab: "sent_projects", mode: "use", stepCount: 4 },
  { id: "leaveReview", section: "hire", href: "/buscar", stepCount: 3 },
  { id: "cv", section: "work", tab: "cv", stepCount: 4 },
  { id: "applyJob", section: "work", href: "/empleos", stepCount: 4 },
  { id: "messages", section: "account", href: "/mensajes", stepCount: 3 },
  { id: "alerts", section: "account", tab: "notifications", stepCount: 3 },
  { id: "accountData", section: "account", tab: "profile", stepCount: 3 },
] as const satisfies readonly Guia[];

export const GUIAS: readonly Guia[] = GUIAS_DEL_PANEL.filter((guia) => EMPLEOS_VISIBLE || guia.id !== "applyJob");

/** Quien ofrece servicios ve primero cómo conseguir clientes; quien contrata no ve esas guías, sino la invitación a ofrecer. */
export const seccionesDeGuias = (ofrece: boolean): SeccionDeGuias[] =>
  ofrece ? ["offer", "account", "hire", "work"] : ["hire", "work", "account"];

export const IMAGEN_DE_GUIA = { ancho: 780, alto: 520 } as const;
const VERSION_DE_IMAGENES = 1;
export const imagenDeGuia = (id: string, paso: number, idioma: "es" | "en") => `/guias/${idioma}/${id}-${paso}.webp?v=${VERSION_DE_IMAGENES}`;

const plano = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
// "¿Cómo hago para que me lleguen más clientes?" busca "lleguen" y "clientes".
const SIN_PESO = new Set("a al como con cual de del donde el en es hacer hago pongo la las le lo los me mi mis no o para por que quiero se si su sus un una y ya puedo poner how do i to the an my is can in of for on want and or it with".split(" "));
const raiz = (palabra: string) => (palabra.length > 4 ? palabra.replace(/(es|s)$/u, "") : palabra);

/** Las palabras que sí buscan algo, sin tildes ni plurales. */
export function palabrasDeBusqueda(busqueda: string): string[] {
  const todas = plano(busqueda).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const utiles = todas.filter((palabra) => !SIN_PESO.has(palabra));
  return (utiles.length ? utiles : todas).map(raiz);
}

/** Cada palabra buscada es el comienzo de alguna palabra de la guía ("cotiza" encuentra "cotización"). */
export function guiaCoincide(palabras: readonly string[], texto: string): boolean {
  if (!palabras.length) return true;
  const propias = plano(texto).split(/[^\p{L}\p{N}]+/u);
  return palabras.every((palabra) => propias.some((propia) => propia.startsWith(palabra)));
}
