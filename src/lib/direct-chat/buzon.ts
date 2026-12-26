import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { avisarMensaje } from "@/lib/realtime/emitir";
import { BUZON_TANDA, type Cola, type EnEspera, type Entrega, type Escrito, type ObjetoDeConversacion } from "./objeto-reglas";
import { avisarCambio, cambioHecho } from "./sin-leer-copia";
import { trasEnviar, type Conversada } from "./tras-enviar";

// A text message saved first in the object of its conversation, and Supabase behind (docs/infra/mensajes-do.md, section 12). Off unless MENSAJES_DO_WRITE is 1
// AND `write` says so in D1.
//  · Before anything is given to the object, D1 notes that the conversation may have something waiting. Without that note nothing waits.
//  · Whoever takes them to Supabase takes ALL the ones that wait, from the first one, and there each one is saved once (854). So it does not matter how many
//    do it at once: the request that wrote it, the next one that touches the conversation, or the one of every minute.
//  · Any other message of that conversation (a photo, a voice note, a card, or with this off) waits until nothing is left here.
//  · The other person sees a message when Supabase has it, never before: a block, or an account that was closed, is decided there.
// Permissions: the route has already checked the session, the account and who takes part; the object checks who takes part again, and so does Supabase.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Fila = Record<string, unknown>;
type Consulta = { bind(...v: unknown[]): Consulta; all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> };
type D1 = { prepare(sql: string): Consulta; batch(list: Consulta[]): Promise<{ results: Fila[] }[]> };
type Enlace = { idFromName(name: string): unknown; get(id: unknown): ObjetoDeConversacion };
type Entorno = { objeto: ObjetoDeConversacion; d1: D1 };
type Resultado = { id: string; repetido?: boolean; antes?: number | null; mensaje?: Fila; rechazo?: string };
type Falla = { code?: string; message?: string; hint?: string | null };
export type Guardado = { message: ({ id: string } & Fila) | null; replayed: boolean; error: Falla | null; porObjeto?: true };

const D1_MS = 800, OBJETO_MS = 2_000, /** The object refuses what arrives later than this: whoever sent it already went another way. */ LIMITE_MS = 1_500;
/** What the person waits for Supabase. After that the message is theirs already, and it arrives behind. */
const ESPERA_MS = 2_500;
/** A note this recent may be of a message on its way to the object. */
const EN_CAMINO_MS = 15_000;
const MINUTO = 60_000, VUELTAS = 5;
export const objetoPrimero = () => process.env.MENSAJES_DO_WRITE === "1";
const motivo = (error: unknown) => (error instanceof Error ? error.message.slice(0, 160) : "failed");
const aviso = (que: string, error: unknown) => console.warn(`[mensajes-do] ${que}`, motivo(error));

async function entorno(conversacion: string): Promise<Entorno | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { MENSAJES, DATOS_D1: d1 } = getCloudflareContext().env as { MENSAJES?: Enlace; DATOS_D1?: D1 };
    return MENSAJES && d1 ? { d1, objeto: MENSAJES.get(MENSAJES.idFromName(conversacion)) } : null;
  } catch { return null; /* no Worker */ }
}

const MANDA = "(select case s.v when 'all' then coalesce(o.writes,1) when 'chosen' then coalesce(o.writes,0) else 0 end from message_object_state s left join message_objects o on o.conversation_id=?1 where s.k='write')";

/** Whether the object saves this message first, noted if so; and whether something waits there. Null: D1 does not answer. */
async function anotar({ d1 }: Entorno, c: Conversada, v: string): Promise<{ manda: boolean; hay: boolean } | null> {
  const ahora = Date.now();
  try {
    const r = await withPromiseTimeout(d1.batch([
      // So that whoever deletes their account finds the object.
      d1.prepare(`insert into message_objects(conversation_id,client_id,professional_profile_id) select ?1,?2,?3 where ${MANDA}=1 on conflict(conversation_id) do update set client_id=excluded.client_id,professional_profile_id=excluded.professional_profile_id`).bind(c.id, c.client_id, c.professional_profile_id),
      d1.prepare(`insert into message_outbox(conversation_id,v,at,next) select ?1,?2,?3,?4 where ${MANDA}=1 on conflict(conversation_id) do update set v=excluded.v,at=excluded.at,waits=1,next=min(next,excluded.next)`).bind(c.id, v, ahora, ahora + EN_CAMINO_MS),
      d1.prepare(`select ${MANDA} manda,exists(select 1 from message_outbox where conversation_id=?1 and waits=1) hay`).bind(c.id),
    ]), D1_MS, "note timeout");
    const [fila] = r[2]!.results;
    return { manda: fila?.manda === 1, hay: fila?.hay === 1 };
  } catch (error) { aviso("not noted", error); return null; }
}

/** The object has none waiting: the note that was seen goes away, unless somebody wrote another one. What Supabase refused is still to be told. */
async function cerrarNota({ d1 }: Entorno, conversacion: string, v: string, rechazados: number, desde = Infinity): Promise<void> {
  await d1.prepare(rechazados ? "update message_outbox set waits=0,tries=0 where conversation_id=?1 and v=?2 and at<=?3" : "delete from message_outbox where conversation_id=?1 and v=?2 and at<=?3").bind(conversacion, v, Math.min(desde, Number.MAX_SAFE_INTEGER)).run();
}

type Pedido = { conversacion?: Conversada; req?: Request | null };
/**
 * Takes to Supabase all the ones that wait, from the first. Gives back what Supabase did with each; throws if it did not answer, and they go on waiting.
 * `cola`: what the object just said that waits.
 */
async function llevar(db: Db, e: Entorno, conversacion: string, v: string, pedido: Pedido, cola: Cola | null): Promise<Map<string, Resultado>> {
  const hecho = new Map<string, Resultado>();
  for (let i = 0; cola?.mensajes.length && i < VUELTAS; i++) {
    const { partes, mensajes } = cola;
    // Their unread number is about to change: noted before, as with any message (docs/infra/sin-leer-d1.md).
    const nota = await avisarCambio(partes);
    let resultados: Resultado[];
    try {
      const { data, error } = await db.rpc("save_messages_from_object", { p_conversation_id: conversacion, p_messages: mensajes.map(({ id, persona, llave, pedido, texto, responde, creado }) => ({ id, persona, llave, pedido, texto, responde, creado })) });
      if (error || !Array.isArray(data)) throw new Error(`not saved ${error?.code ?? ""}`);
      resultados = data as Resultado[];
    } catch (error) {
      aviso("they wait", error);
      await e.d1.prepare("update message_outbox set next=?2+min(1800000,60000*(1<<min(tries,5))),tries=tries+1 where conversation_id=?1").bind(conversacion, Date.now()).run().catch(() => {});
      throw error;
    }
    for (const r of resultados) hecho.set(r.id, r);
    const cierre = async () => {
      const { quedan, rechazados } = await e.objeto.entregado({ conversacion, resultados: resultados.map(({ id, rechazo }): Entrega => ({ id, ...(rechazo ? { rechazo } : {}) })) });
      if (!quedan) await cerrarNota(e, conversacion, v, rechazados);
    };
    despuesDeResponder(contar(db, conversacion, partes, mensajes, resultados, pedido).finally(() => cambioHecho(nota, true)), "mensajes-do:avisar");
    // The usual one: nothing else waits, so nobody waits for this. If it is lost, they are taken again and Supabase already has them.
    if (mensajes.length < BUZON_TANDA) { despuesDeResponder(cierre(), "mensajes-do:entregado"); break; }
    await cierre();
    cola = await withPromiseTimeout(e.objeto.pendientes({ conversacion }), OBJETO_MS, "queue timeout");
  }
  return hecho;
}

/** The other person hears of each one that was saved now. */
async function contar(db: Db, conversacion: string, partes: [string, string], mensajes: EnEspera[], resultados: Resultado[], { conversacion: fila, req = null }: Pedido): Promise<void> {
  const nuevos = resultados.filter((r) => r.mensaje && !r.repetido);
  if (!nuevos.length) return;
  const c = fila ?? ((await db.from("direct_conversations").select("*").eq("id", conversacion).maybeSingle()).data as Conversada | null) ?? { id: conversacion, client_id: partes[0], professional_profile_id: partes[1] };
  for (const r of nuevos) {
    const m = mensajes.find((x) => x.id === r.id)!;
    avisarMensaje(c, m.persona);
    await trasEnviar(db, c, { id: m.id, senderId: m.persona, text: m.texto, replayed: false, unread: Number(r.antes ?? 0), req });
  }
}

const NO: Record<string, Falla> = { llave: { code: "22023", hint: "send_key_reused" }, texto: { code: "22023" }, dato: { code: "22023" } };
const falla = (no: string): Falla => ({ message: `refused: ${no}`, ...(NO[no] ?? { code: "42501" }) });
const EN_DUDA: Guardado = { message: null, replayed: false, error: { message: "earlier messages are still waiting" } };

/**
 * Saves a text message in its object and waits a little for Supabase. Null: not by this way, and nothing of the conversation waits here; whoever called saves
 * it as always, with the same key, so it is not repeated if the object did have it.
 */
export async function guardarPrimeroEnObjeto(db: Db, m: { conversacion: Conversada & { last_message_at?: string | null }; persona: string; llave: string; pedido: string; texto: string; responde: string | null; req: Request }): Promise<Guardado | null> {
  const c = m.conversacion, e = await entorno(c.id);
  if (!e) return null;
  const v = crypto.randomUUID(), nota = await anotar(e, c, v);
  if (!nota?.manda) return !nota || nota.hay ? (await vaciar(db, c.id, !nota) ? null : EN_DUDA) : null;
  const limite = Date.now() + LIMITE_MS;
  let escrito: Escrito;
  try {
    escrito = await withPromiseTimeout(e.objeto.escribir({ conversacion: c.id, partes: [c.client_id, c.professional_profile_id], persona: m.persona, llave: m.llave, pedido: m.pedido, texto: m.texto, responde: m.responde, ultimo: Date.parse(c.last_message_at ?? "") || 0, limite }), OBJETO_MS, "write timeout");
  } catch (error) {
    aviso("not written", error);
    // It may still be on its way: after this the object does not take it, so what is seen there is all there is.
    await new Promise((ya) => setTimeout(ya, Math.max(0, limite + 200 - Date.now())));
    escrito = { no: "tarde" };
  }
  if (escrito.no === "persona" || escrito.no === "llave") return { message: null, replayed: false, error: falla(escrito.no) };
  // It may have it, or not: what waits there goes first, and then this one as always.
  if (escrito.no) return await vaciar(db, c.id, true) ? null : EN_DUDA;
  const { id, creado, cola } = escrito;
  const suyo = { id, conversation_id: c.id, sender_id: m.persona, body: m.texto, attachment_urls: [], read_at: null, delivered_at: null, created_at: creado, edited_at: null, deleted_at: null, reply_to_id: m.responde, envio: "espera" };
  if (!cola.mensajes.some((x) => x.id === id)) {
    // A retry of one that Supabase already has.
    const { data } = await db.from("direct_messages").select("*").eq("id", id).maybeSingle();
    if (!data) return { message: suyo, replayed: true, error: null, porObjeto: true };
    const { data: ahora } = await db.from("direct_conversations").select("*").eq("id", c.id).maybeSingle();
    const otra = c.client_id === m.persona ? "professional_unread_count" : "client_unread_count";
    await trasEnviar(db, c, { id, senderId: m.persona, text: m.texto, replayed: true, unread: Number((ahora as Fila | null)?.[otra] ?? 0), req: m.req });
    return { message: data as { id: string } & Fila, replayed: true, error: null, porObjeto: true };
  }
  const trabajo = llevar(db, e, c.id, v, { conversacion: c, req: m.req }, cola);
  despuesDeResponder(trabajo.then(() => {}, () => {}), "mensajes-do:llevar");
  const r = (await withPromiseTimeout(trabajo, ESPERA_MS, "delivery timeout").catch(() => null))?.get(id);
  if (r?.rechazo) {
    // Said now to whoever wrote it, so it is not said again in the conversation.
    despuesDeResponder(e.objeto.entregado({ conversacion: c.id, resultados: [{ id, rechazo: r.rechazo, dicho: true }] }).then(({ quedan, rechazados }) => (quedan ? undefined : cerrarNota(e, c.id, v, rechazados))), "mensajes-do:dicho");
    return { message: null, replayed: false, error: falla(r.rechazo) };
  }
  return { message: r?.mensaje ? { read_at: null, ...r.mensaje, id: String(r.mensaje.id) } : suyo, replayed: r?.repetido === true, error: null, porObjeto: true };
}

/**
 * Before a message that goes straight to Supabase, or when it is their turn: what waits in this conversation goes first. False: something still waits, or nobody
 * knows. `mirar`: also without a note.
 */
export async function vaciar(db: Db, conversacion: string, mirar = false): Promise<boolean> {
  const e = await entorno(conversacion);
  if (!e) return true;
  let v = "", at = 0;
  try {
    const { results: [nota] } = await withPromiseTimeout(e.d1.prepare("select v,at from message_outbox where conversation_id=?1 and waits=1").bind(conversacion).all<{ v: string; at: number }>(), D1_MS, "note timeout");
    if (!nota && !mirar) return true;
    if (nota) ({ v, at } = nota);
  } catch (error) {
    if (/no such table/i.test(motivo(error))) return true;
    aviso("note not read", error);
  }
  try {
    const cola = await withPromiseTimeout(e.objeto.pendientes({ conversacion }), OBJETO_MS, "queue timeout");
    if (cola?.mensajes.length) await withPromiseTimeout(llevar(db, e, conversacion, v, {}, cola), OBJETO_MS * 2, "delivery timeout");
    else if (v) await cerrarNota(e, conversacion, v, cola?.rechazados ?? 0, Math.min(at, Date.now() - EN_CAMINO_MS)).catch(() => {});
    return true;
  } catch (error) { aviso("not emptied", error); return false; }
}

/** What this person wrote in this conversation and Supabase does not have, waiting or refused. Asked BEFORE its messages, so that one is never in neither place. */
export async function misMensajesEnEspera(db: Db, conversacion: string, persona: string): Promise<Fila[]> {
  const e = objetoPrimero() ? await entorno(conversacion) : null;
  if (!e) return [];
  try {
    const { results: [nota] } = await withPromiseTimeout(e.d1.prepare("select v,at,waits,next from message_outbox where conversation_id=?1").bind(conversacion).all<{ v: string; at: number; waits: number; next: number }>(), D1_MS, "note timeout");
    if (!nota) return [];
    const mios = await withPromiseTimeout(e.objeto.mios({ conversacion, persona }), OBJETO_MS, "queue timeout");
    if (nota.waits && nota.next <= Date.now()) despuesDeResponder(vaciar(db, conversacion), "mensajes-do:vaciar");
    return mios.map((m) => ({ id: m.id, conversation_id: conversacion, sender_id: m.persona, body: m.texto, attachment_urls: [], read_at: null, delivered_at: null, created_at: m.creado, edited_at: null, deleted_at: null, reply_to_id: m.responde, envio: m.rechazo ? "rechazado" : "espera" }));
  } catch (error) {
    if (!/no such table/i.test(motivo(error))) aviso("not read", error);
    return [];
  }
}
/** Together with the ones of Supabase, which win. */
export const conLosMios = <T extends { id: string }>(guardados: T[], mios: Fila[]): T[] => (mios.length ? [...guardados, ...(mios as unknown as T[]).filter((m) => !guardados.some((g) => g.id === m.id))] : guardados);

/** The one of every minute (cloudflare-worker.js), also with everything off: nothing that was accepted is left behind. */
export async function atenderBuzones(db: Db): Promise<{ atendidas: number; quedan: number }> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { DATOS_D1: d1 } = getCloudflareContext().env as { DATOS_D1?: D1 };
  if (!d1) return { atendidas: 0, quedan: 0 };
  // A refusal that nobody came to read in a week is not in its object any more either.
  await d1.prepare("delete from message_outbox where waits=0 and at<?1").bind(Date.now() - 8 * 1440 * MINUTO).run();
  const { results } = await d1.prepare("select conversation_id id from message_outbox where waits=1 and next<=?1 order by next limit 20").bind(Date.now()).all<{ id: string }>();
  let quedan = 0;
  for (let i = 0; i < results.length; i += 5) quedan += (await Promise.all(results.slice(i, i + 5).map(({ id }) => vaciar(db, id)))).filter((bien) => !bien).length;
  return { atendidas: results.length, quedan };
}
