/** El asistente («Pedir cotización a este profesional») abre el formulario de cotización del perfil donde ya está. */
export const PEDIR_COTIZACION = "ccr:pedir-cotizacion";
/** La persona minimizó la ventana («−», Escape): `lanzador.tsx` devuelve el foco al robot. */
export const ASISTENTE_CERRADO = "ccr:asistente-cerrado";
/** Destino que pidió alguien sin sesión desde el asistente: lo guarda la ventana y lo retoma el lanzador después de entrar. */
export const PENDING_INTENT_KEY = "contratacr:pending-intent";
/** El asistente guardó algo que la persona confirmó: la sección abierta detrás de la ventana vuelve a leer su lista. */
export const ASISTENTE_GUARDO = "ccr:asistente-guardo";

/** Herramientas que abren el asistente para hacer un documento: empieza una conversación propia, aparte de lo que se hablaba. */
export const DESDE_DOCUMENTOS = new Set(["curriculum", "carta", "cotizaciones"]);

export type PedidoAlAsistente = { texto: string; desde: string | null };
let pedido: PedidoAlAsistente | null = null;

/**
 * Computadora (dueño 2026-12-24): lo que en el teléfono abre la pantalla /asistente (`?q=…&desde=…`) abre aquí la ventana de la
 * esquina, sin salir de la página, con la pregunta ya enviada. La ventana puede estar bajando todavía: lo toma al abrirse.
 */
export function abrirVentanaDelAsistente(nuevo: PedidoAlAsistente | null): void {
  pedido = nuevo;
  window.dispatchEvent(new Event("contratacr:open-ai"));
}
export function tomarPedidoAlAsistente(): PedidoAlAsistente | null {
  const actual = pedido;
  pedido = null;
  return actual;
}
/** La dirección es la pantalla del asistente (con o sin idioma), no la de Mi negocio. */
export const esLaPantallaDelAsistente = (ruta: string): boolean => /^(?:\/(?:es|en))?\/asistente\/?$/.test(ruta);
