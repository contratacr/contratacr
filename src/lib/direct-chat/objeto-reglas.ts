// What the site and the object of a conversation tell each other (docs/infra/mensajes-do.md). No text of a message travels: only its fingerprint.
export type Envio = { ronda: number; persona: string; llave: string; pedido: string; huella: string; empezo: number; libre?: boolean };
export type Guardado = { ronda: number; persona: string; llave: string; id: string; huella: string; creado: string; empezo: number; termino: number; cambiado: boolean };
export type Visto = { id: string; de: string; huella: string; creado: string; cambio: number; borrado: boolean };
export type Falla = "persona" | "cerrada" | "llave" | "falta";
export type Diferencia = { que: "perdido" | "doble" | "contenido" | "orden" | "falta" | "sobra" | "borrado" | "oculto" | "estado" | "permiso"; id?: string };
/** `falta`: this object does not know the conversation (or knows it from an earlier round). */
export type Abrir = { conversacion: string; ronda: number; partes: [string, string]; estado: string; bloqueo: string | null };

export type ObjetoDeConversacion = {
  abrir(datos: Abrir): Promise<void>;
  recibir(envio: Envio): Promise<{ n?: number; repetido?: boolean; no?: Falla; frio: boolean }>;
  confirmar(guardado: Guardado): Promise<{ n?: number; no?: Falla; diferencias: Diferencia[]; notas: string[] }>;
  rechazar(envio: { ronda: number; persona: string; llave: string }): Promise<void>;
  editar(cambio: { ronda: number; persona: string; id: string; huella: string }): Promise<{ no?: Falla }>;
  eliminar(cambio: { ronda: number; persona: string; id: string }): Promise<{ no?: Falla }>;
  ocultar(cambio: { ronda: number; persona: string; id: string }): Promise<{ no?: Falla }>;
  bloquear(cambio: { ronda: number; persona: string }): Promise<{ no?: Falla }>;
  desbloquear(cambio: { ronda: number; persona: string }): Promise<{ no?: Falla }>;
  puede(quien: { ronda: number; persona: string }): Promise<{ no?: Falla }>;
  comparar(copia: { ronda: number; persona: string; estado: string; bloqueo: string | null; leido: number; mensajes: Visto[] }): Promise<{ no?: Falla; diferencias: Diferencia[]; notas: string[] }>;
  borrar(): Promise<void>;
};

/** What the object remembers, and for how long: enough to see a week, and a forgotten object empties itself. */
export const GUARDA_MS = 7 * 86_400_000;
/** Something this recent may still be on its way: it is looked at the next time. */
export const RECIENTE_MS = 60_000;
