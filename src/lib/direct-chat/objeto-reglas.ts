// What the site and the object of a conversation tell each other (docs/infra/mensajes-do.md). In shadow no text of a message travels, only its fingerprint;
// to be read again (section 11) the object keeps the conversation as Supabase gave it.
export type Envio = { ronda: number; persona: string; llave: string; pedido: string; huella: string; empezo: number; libre?: boolean };
export type Guardado = { ronda: number; persona: string; llave: string; id: string; huella: string; creado: string; empezo: number; termino: number; cambiado: boolean };
export type Visto = { id: string; de: string; huella: string; creado: string; cambio: number; borrado: boolean };
export type Falla = "persona" | "cerrada" | "llave" | "falta";
export type Diferencia = { que: "perdido" | "doble" | "contenido" | "orden" | "falta" | "sobra" | "borrado" | "oculto" | "estado" | "permiso"; id?: string };
/** `falta`: this object does not know the conversation (or knows it from an earlier round). */
/** `pedida`, here and below: when whoever calls began, before looking at anything. After an account is deleted, what began before it makes nothing again. */
export type Abrir = { pedida: number; conversacion: string; ronda: number; partes: [string, string]; estado: string; bloqueo: string | null };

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
  /** `cuenta`: an account of the two is deleted. It stays closed until `reabrir`, once D1 has forgotten it too. */
  borrar(por?: { cuenta: true }): Promise<void>;
  reabrir(): Promise<void>;
  leer(quien: { pedida: number; conversacion: string; persona: string; vuelta: string }): Promise<HiloLeido>;
  llenar(hilo: { conversacion: string; sello: string; vuelta: string; leido: number; mensajes: string } & DatosDelHilo): Promise<boolean>;
  renovar(hilo: { conversacion: string; persona: string; sello: string; vuelta: string; huella: string; copiado: number; confirma?: [boolean, boolean]; marcas: [string, string] | null }): Promise<HiloLeido>;
  cambiar(cambio: { pedida: number; conversacion: string; llave: string }): Promise<void>;
  cambiado(cambio: { conversacion: string; llave: string }): Promise<void>;
  escribir(mensaje: { pedida: number; conversacion: string; partes: [string, string]; persona: string; llave: string; pedido: string; texto: string; responde: string | null; ultimo: number; limite: number; tipo?: TipoDeCambio; datos?: string | null }): Promise<Escrito>;
  pendientes(de: { conversacion: string }): Promise<Cola | null>;
  entregado(de: { conversacion: string; resultados: Entrega[] }): Promise<{ quedan: number; rechazados: number }>;
  mios(de: { conversacion: string; persona: string }): Promise<EnEspera[]>;
  cambios(de: { conversacion: string; persona: string }): Promise<CambioEnEspera[]>;
  quitar(de: { conversacion: string; persona: string; id: string }): Promise<{ no: "falta" } | { no?: undefined; quedan: number; rechazados: number }>;
  paraLista(de: { conversacion: string; persona: string }): Promise<EsperaEnLista | null>;
  audios(de: { conversacion: string; fotos?: true }): Promise<string[]>;
};

/** What is not a message and waits in the same queue (section 13). */
export const CAMBIOS = ["editar", "eliminar", "ocultar", "leido", "marcar", "archivar", "borrar", "bloquear"] as const;
export type TipoDeCambio = (typeof CAMBIOS)[number];
/** One that waits, as a person has to see it already. `mensaje`: which message it changes. */
export type CambioEnEspera = { tipo: TipoDeCambio; persona: string; texto: string; creado: string; mensaje: string | null };
/** What the list of a person shows before Supabase has it (section 22). `de`: the hour of the message that is changed; `leida`: the other one had read it; `hasta`, `leido`: of a reading, and of a mark. */
export type EsperaEnLista = { mio: { texto: string; creado: string } | null; cambios: (CambioEnEspera & { de?: string; leida?: boolean; hasta?: string; leido?: boolean })[] };
/** `no`: not one of the two; the key belongs to another message; too many waiting; it arrived after whoever sent it stopped waiting; a block waits.
 * `datos`: the files of the first time that this key arrived. */
export type Escrito = { no: "persona" | "llave" | "lleno" | "tarde" | "cerrada"; datos?: string } | { no?: undefined; id: string; creado: string; cola: Cola; datos?: string };
/** The first ones that wait, in order. `rechazados`: how many were refused and nobody has told whoever wrote them. */
export type Cola = { partes: [string, string]; mensajes: EnEspera[]; rechazados: number };
/** A message that the object saved and Supabase does not have yet, or will never have (`rechazo`; while it waits with one, a block came after it). */
export type EnEspera = { id: string; persona: string; llave: string; pedido: string; texto: string; responde: string | null; creado: string; rechazo: string | null; tipo: "mensaje" | TipoDeCambio; /** JSON. */ datos: string | null };
/** What Supabase did with one of them. */
export type Entrega = { id: string; rechazo?: string; /** Whoever wrote it was told right then. */ dicho?: true };
/** Whoever calls again finds them; Supabase takes at most these at once. */
export const BUZON_TANDA = 50;
/** With this many waiting in one conversation the next one is not accepted. */
export const BUZON_MAX = 200;

/** What the object remembers, and for how long: enough to see a week, and a forgotten object empties itself. */
export const GUARDA_MS = 7 * 86_400_000;
/** Something this recent may still be on its way: it is looked at the next time. */
export const RECIENTE_MS = 60_000;

/** What decides whether a person may be given the conversation from its object. In pairs: the client, the professional. */
export type DatosDelHilo = { partes: [string, string]; estado: string; borrada: [boolean, boolean]; sinLeer: [number, number]; /** Who sends read receipts. */ confirma: [boolean, boolean]; /** Of everything that was kept (hilo-renovar.ts), and the marks of the two accounts then. */ huella?: string; marcas?: [string, string] | null };
/** `mensajes`: those this person sees. `sello`: there is nothing to give, and with it what is read from Supabase now may enter. */
/** `renovable`: what is kept would do for this person, but it is more than ten minutes old. */
export type HiloLeido = { mensajes?: Record<string, unknown>[]; vistos?: boolean; sello?: string; renovable?: { marcas: [string, string] | null } };
/** What did not pass through the site (the console, an import) is seen at most this late. */
export const HILO_VALE_MS = 10 * 60_000;
/** The text leaves the object after this without being read again from Supabase. */
export const HILO_VIDA_MS = 3_600_000;
/** A change that was told and never ended stops counting: by then it was saved, or it never will be. */
export const CAMBIO_MS = 60_000;
/** How long an object remembers that an account of the two was deleted: more than any call of before can take. */
export const CIERRE_MS = 3_600_000;
/** Longer conversations, in characters, are always read from Supabase. */
export const HILO_MAX = 3_000_000;

type Fila = { sender_id?: unknown; read_at?: unknown; delivered_at?: unknown; hidden_for?: unknown };
/**
 * What opening the conversation still has to write, from ALL its messages (also the ones this person hid): the same rows the three updates
 * of the route would change. An update that would change no row is not sent.
 */
export function porMarcar(todos: readonly Fila[], userId: string, sinLeer: unknown) {
  const ajenos = todos.filter((m) => m.sender_id !== userId);
  return { leer: ajenos.some((m) => !m.read_at), recibir: ajenos.some((m) => !m.delivered_at), contar: Number(sinLeer ?? 0) > 0 };
}
/** Who of the two sends read receipts, in the order of `partes`; null when it is not known of both: then nobody is shown one, and nothing is kept. */
export function quienesConfirman(filas: readonly { id?: unknown; confirmaciones_de_lectura?: unknown }[] | null | undefined, partes: readonly [string, string]): [boolean, boolean] | null {
  const [a, b] = partes.map((p) => filas?.find((f) => f.id === p)?.confirmaciones_de_lectura);
  return typeof a === "boolean" && typeof b === "boolean" ? [a, b] : null;
}
/** The messages this person sees, without the column that says who hid each one. */
export function visibles<T extends Fila>(todos: readonly T[], userId: string): Omit<T, "hidden_for">[] {
  return todos.filter((m) => !(Array.isArray(m.hidden_for) && m.hidden_for.includes(userId))).map(({ hidden_for: _oculto, ...m }) => { void _oculto; return m; });
}
/** The conversation as this person sees it, or null: it is not theirs, not open, deleted on their side, or reading it would mark something. */
export function hiloPara({ partes, estado, borrada, sinLeer, confirma }: DatosDelHilo, mensajes: Record<string, unknown>[], persona: string): HiloLeido | null {
  const lado = partes.indexOf(persona);
  if (lado < 0 || estado !== "open" || borrada[lado]) return null;
  const falta = porMarcar(mensajes, persona, sinLeer[lado]);
  if (falta.contar || falta.recibir || (falta.leer && confirma[lado])) return null;
  return { mensajes: visibles(mensajes, persona), vistos: confirma[0] === true && confirma[1] === true };
}
