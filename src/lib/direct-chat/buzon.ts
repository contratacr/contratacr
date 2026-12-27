import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { writeArea } from "@/lib/data-d1";
import { fileBucket } from "@/lib/files";
import { CHAT_BUCKET } from "@/lib/files/access";
import { avisar, avisarBandeja, avisarHilo, avisarMensaje } from "@/lib/realtime/emitir";
import { bloquearEnObjeto, cambiarEnObjeto } from "./objeto";
import { BUZON_TANDA, type CambioEnEspera, type Cola, type EnEspera, type Entrega, type Escrito, type ObjetoDeConversacion, type TipoDeCambio } from "./objeto-reglas";
import { avisarCambio, cambioHecho, type Aviso } from "./sin-leer-copia";
import { trasEnviar, type Conversada } from "./tras-enviar";
import { borrarNotasDeVoz } from "./voz-r2";

// A text message saved first in the object of its conversation, and Supabase behind (docs/infra/mensajes-do.md, section 12). Off unless MENSAJES_DO_WRITE is 1
// AND `write` says so in D1.
//  · Before anything is given to the object, D1 notes that the conversation may have something waiting. Without that note nothing waits.
//  · Whoever takes them to Supabase takes ALL the ones that wait, from the first one, and there each one is saved once (854). So it does not matter how many
//    do it at once: the request that wrote it, the next one that touches the conversation, or the one of every minute.
//  · Any other message of that conversation (a photo, a voice note, a card, or with this off) waits until nothing is left here.
//  · The other person sees a message when Supabase has it, never before: a block, or an account that was closed, is decided there.
//  · A photo, a voice note, and then an edit, a deletion, a reading or a block go in the same queue (section 13), if `files` and `changes` say so in D1.
//    What takes something away (a deletion, a block) counts for the two from the moment it is accepted.
// Permissions: the route has already checked the session, the account and who takes part; the object checks who takes part again, and so does Supabase.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Fila = Record<string, unknown>;
type Consulta = { bind(...v: unknown[]): Consulta; all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> };
type D1 = { prepare(sql: string): Consulta; batch(list: Consulta[]): Promise<{ results: Fila[] }[]> };
type Enlace = { idFromName(name: string): unknown; get(id: unknown): ObjetoDeConversacion };
type Entorno = { objeto: ObjetoDeConversacion; d1: D1 };
type Resultado = { id: string; repetido?: boolean; antes?: number | null; mensaje?: Fila; rechazo?: string };
/** What a message carries. The audio of a voice note, or up to three files, already uploaded by whoever writes. */
export type Lleva = { archivos?: { path: string; name: string; type: string; size: number }[]; voz?: { key: string; durationMs: number } };
/** `avisa`: whom a reading is told to, and what. `rutas` and `voz`: the files of a message that is deleted, which go when Supabase has the deletion. `de` and `leida`: when the message was written and whether it had been read, for the list (section 22). */
type DatosDelCambio = { id?: string; de?: string; leida?: boolean; vista?: string; rutas?: string[]; voz?: string | null; hasta?: string; visto?: boolean; avisa?: { otra?: "visto" | "recibido"; suya?: boolean }; leido?: boolean; si?: boolean };
export type Cambio = { tipo: TipoDeCambio; texto?: string; datos: DatosDelCambio };
type Falla = { /** What was sent may be saved: its files stay. */ conservar?: true; code?: string; message?: string; hint?: string | null };
export type Guardado = { message: ({ id: string } & Fila) | null; replayed: boolean; error: Falla | null; porObjeto?: true; /** It is copied to D1 from here, with the note of whoever sent it. */ seCopia?: true };

const D1_MS = 800, OBJETO_MS = 2_000, /** The object refuses what arrives later than this: whoever sent it already went another way. */ LIMITE_MS = 1_500;
/** What the person waits for Supabase. After that the message is theirs already, and it arrives behind. */
const ESPERA_MS = 2_500;
/** A note this recent may be of a message on its way to the object. */
const EN_CAMINO_MS = 15_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, MINUTO = 60_000, VUELTAS = 5;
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

const TEXTO = "(select case s.v when 'all' then coalesce(o.writes,1) when 'chosen' then coalesce(o.writes,0) else 0 end from message_object_state s left join message_objects o on o.conversation_id=?1 where s.k='write')";
/** Text needs only `write`; the rest, also its own switch (0046). */
const manda = (que?: "files" | "changes") => (que ? `(select case when exists(select 1 from message_object_state where k='${que}' and v='on') then ${TEXTO} else 0 end)` : TEXTO);

/** Whether the object saves this message first, noted if so; and whether something waits there. Null: D1 does not answer. */
async function anotar({ d1 }: Entorno, c: Conversada, v: string, que?: "files" | "changes"): Promise<{ manda: boolean; hay: boolean } | null> {
  const ahora = Date.now(), MANDA = manda(que);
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

type Pedido = { conversacion?: Abierta; /** The note that whoever sends already left for the two: used by the first batch instead of another one. */ aviso?: Aviso; req?: Request | null; /** Set here: the object was told what Supabase did with them. */ cierre?: Promise<void> };
/**
 * Takes to Supabase all the ones that wait, from the first. Gives back what Supabase did with each; throws if it did not answer, and they go on waiting.
 * `cola`: what the object just said that waits. `desde`: the note is of somebody else, and one later than this may be of a message on its way to the object.
 */
async function llevar(db: Db, e: Entorno, conversacion: string, v: string, pedido: Pedido, cola: Cola | null, desde?: number): Promise<Map<string, Resultado>> {
  const hecho = new Map<string, Resultado>();
  for (let i = 0; cola?.mensajes.length && i < VUELTAS; i++) {
    const { partes, mensajes } = cola, tapa = mensajes.some((m) => !SIN_TAPAR.includes(m.tipo)), copia = tapa || mensajes.some((m) => m.tipo === "mensaje");
    // Their unread number is about to change: noted before, as with any message (docs/infra/sin-leer-d1.md). Reading moves only one's own.
    const nota = pedido.aviso?.token ? pedido.aviso : await avisarCambio(copia ? partes : mensajes.map((m) => m.persona));
    pedido.aviso = null;
    // What somebody deleted or changed does not stay readable in the copies, as in the routes.
    let guardado = 0;
    const guardar = () => db.rpc("save_messages_from_object", { p_conversation_id: conversacion, p_messages: mensajes.map(({ id, persona, llave, pedido, texto, responde, creado, tipo, datos, rechazo }) => ({ id, persona, llave, pedido, texto, responde, creado, ...(rechazo ? { anulado: true } : {}), ...(tipo !== "mensaje" || datos ? { tipo, datos: datos ? JSON.parse(datos) : {} } : {}) })) }).then((r) => { guardado = Date.now(); /* before the copy that writeArea makes */ return r; });
    let resultados: Resultado[];
    try {
      const { data, error } = await (tapa ? writeArea(["chat", "avisos"], guardar) : guardar());
      if (error || !Array.isArray(data)) throw new Error(`not saved ${error?.code ?? ""}`);
      resultados = data as Resultado[];
    } catch (error) {
      aviso("they wait", error);
      // Also if the note is not there any more: without it nobody would come for them.
      await e.d1.prepare("insert into message_outbox(conversation_id,v,at,next,tries) values(?1,?3,?2,?2+60000,1) on conflict(conversation_id) do update set next=?2+min(1800000,60000*(1<<min(tries,5))),tries=tries+1,waits=1").bind(conversacion, Date.now(), crypto.randomUUID()).run().catch(() => {});
      throw error;
    }
    for (const r of resultados) hecho.set(r.id, r);
    // Copied once, and at once: nothing of what follows changes the chat. What hides something was already copied by writeArea; only if that failed, again.
    despuesDeResponder(cambioHecho(nota, copia, tapa ? guardado : undefined), "mensajes-do:copia");
    const cierre = async () => {
      // Before the object forgets where they are: if this is lost, they are taken again.
      await quitarArchivos(db, mensajes, resultados);
      const { quedan, rechazados } = await e.objeto.entregado({ conversacion, resultados: resultados.map(({ id, rechazo }): Entrega => ({ id, ...(rechazo ? { rechazo } : {}) })) });
      if (!quedan) await cerrarNota(e, conversacion, v, rechazados, desde);
      if (resultados.some((r) => r.rechazo === "falta")) await olvidarSiNoExiste(db, e, conversacion);
    };
    despuesDeResponder(Promise.all([contar(db, conversacion, partes, mensajes, resultados, pedido), contarCambios(db, e, conversacion, partes, mensajes, resultados)]), "mensajes-do:avisar");
    // The usual one: nothing else waits, so nobody waits for this. If it is lost, they are taken again and Supabase already has them.
    if (mensajes.length < BUZON_TANDA) { pedido.cierre = cierre(); despuesDeResponder(pedido.cierre, "mensajes-do:entregado"); break; }
    await cierre();
    cola = await withPromiseTimeout(e.objeto.pendientes({ conversacion }), OBJETO_MS, "queue timeout");
  }
  return hecho;
}

/** Somebody wrote to a conversation that an account took with it when it was deleted, and the copy did not know yet: nothing of it is left behind. */
async function olvidarSiNoExiste(db: Db, { d1, objeto }: Entorno, conversacion: string): Promise<void> {
  const { data, error } = await db.from("direct_conversations").select("id").eq("id", conversacion).maybeSingle();
  if (error || data) return;
  await objeto.borrar();
  await d1.batch(["message_objects", "message_outbox"].map((t) => d1.prepare(`delete from ${t} where conversation_id=?1`).bind(conversacion)));
}

const SIN_TAPAR: readonly string[] = ["mensaje", "leido", "marcar"];

/** The files of what was deleted for everyone, and those of a message that will never be delivered: Supabase has just said that it does not have it. */
async function quitarArchivos(db: Db, mensajes: EnEspera[], resultados: Resultado[]): Promise<void> {
  const rutas: string[] = [], voces: (string | null | undefined)[] = [];
  for (const r of resultados) {
    const m = mensajes.find((x) => x.id === r.id);
    if (!m?.datos || !(m.tipo === "eliminar" ? !r.rechazo : m.tipo === "mensaje" && r.rechazo)) continue;
    const datos = JSON.parse(m.datos);
    if (m.tipo === "eliminar") { rutas.push(...((datos as DatosDelCambio).rutas ?? [])); voces.push((datos as DatosDelCambio).voz); }
    else { const { archivos = [], voz } = datos as Lleva; rutas.push(...archivos.map((a) => a.path)); voces.push(voz?.key); }
  }
  const [fotos, audios] = await Promise.allSettled([rutas.length ? fileBucket(db, CHAT_BUCKET).remove(rutas, { strict: true }) : { error: null }, borrarNotasDeVoz(voces, true)]);
  const fallo = fotos.status === "rejected" ? fotos.reason : fotos.value.error ?? (audios.status === "rejected" ? audios.reason : null);
  if (!fallo) return;
  // The object still knows where they are, and they are tried again; but not forever, and what comes after a full batch does not wait for them.
  if (mensajes.length < BUZON_TANDA && mensajes.some((m) => Date.parse(m.creado) > Date.now() - 1440 * MINUTO)) throw new Error(`files not removed: ${motivo(fallo)}`);
  console.error("[mensajes-do] files left", rutas.length + voces.length, motivo(fallo));
}

/** Each change that Supabase has now is told to whoever the route told, and to the shadow. And what it saved is compared with what waited here. */
async function contarCambios(db: Db, e: Entorno, conversacion: string, [cliente, profesional]: [string, string], mensajes: EnEspera[], resultados: Resultado[]): Promise<void> {
  const c = { id: conversacion, client_id: cliente, professional_profile_id: profesional }, distintos: string[] = [];
  for (const r of resultados) {
    const m = mensajes.find((x) => x.id === r.id);
    if (!m || r.rechazo || r.repetido) continue;
    const datos: DatosDelCambio & Lleva = m.datos ? JSON.parse(m.datos) : {}, fila = r.mensaje, archivos = Array.isArray(fila?.attachment_urls) ? fila.attachment_urls.length : 0;
    if (fila && (m.tipo === "eliminar" ? !fila.deleted_at || fila.body !== "" || archivos > 0 : m.tipo !== "ocultar" && (fila.body !== m.texto.trim() || (m.tipo === "mensaje" && (archivos !== (datos.archivos?.length ?? 0) || (fila.voice_key ?? null) !== (datos.voz?.key ?? null)))))) distintos.push(String(fila.id));
    if (m.tipo === "editar" || m.tipo === "eliminar") {
      cambiarEnObjeto(conversacion, m.persona, datos.id!, m.tipo === "eliminar" ? "eliminar" : { body: m.texto, files: fila?.attachment_urls });
      avisarHilo(c, m.persona);
    } else if (m.tipo === "leido") {
      if (datos.avisa?.otra) avisar(m.persona === cliente ? profesional : cliente, { tema: "chat", que: datos.avisa.otra, c: conversacion, a: Date.parse(m.creado) });
      if (datos.avisa?.suya) avisarBandeja(m.persona, conversacion);
    } else if (m.tipo !== "mensaje") {
      if (m.tipo === "ocultar") cambiarEnObjeto(conversacion, m.persona, datos.id!, "ocultar");
      if (m.tipo === "bloquear") bloquearEnObjeto(db, m.persona, { id: conversacion }, true);
      avisarBandeja(m.tipo === "bloquear" ? [cliente, profesional] : m.persona, conversacion);
    }
  }
  // Counted with those of the shadow (section 5), also with the shadow off. Neither has a text or a person.
  if (distintos.length) await e.d1.batch([
    e.d1.prepare("insert into message_shadow(day,what,n) values(?1,'dif_entrega',?2) on conflict(day,what) do update set n=n+excluded.n").bind(new Date().toISOString().slice(0, 10), distintos.length),
    ...distintos.map((id) => e.d1.prepare("insert into message_shadow_differences(at,conversation_id,message_id,what) values(?1,?2,?3,'entrega')").bind(Date.now(), conversacion, id)),
  ]);
}

/** The other person hears of each one that was saved now. */
async function contar(db: Db, conversacion: string, partes: [string, string], mensajes: EnEspera[], resultados: Resultado[], { conversacion: fila, req = null }: Pedido): Promise<void> {
  const nuevos = resultados.filter((r) => r.mensaje && !r.repetido && mensajes.find((x) => x.id === r.id)?.tipo === "mensaje");
  if (!nuevos.length) return;
  const c = fila ?? ((await db.from("direct_conversations").select("*").eq("id", conversacion).maybeSingle()).data as Conversada | null) ?? { id: conversacion, client_id: partes[0], professional_profile_id: partes[1] };
  for (const r of nuevos) {
    const m = mensajes.find((x) => x.id === r.id)!;
    avisarMensaje(c, m.persona);
    await trasEnviar(db, c, { id: m.id, senderId: m.persona, text: m.texto, replayed: false, unread: Number(r.antes ?? 0), req, siguiente: !!fila?.last_message_at });
  }
}

const NO: Record<string, Falla> = { llave: { code: "22023", hint: "send_key_reused" }, texto: { code: "22023" }, dato: { code: "22023" }, archivo: { code: "22023" } };
const falla = (no: string): Falla => ({ message: `refused: ${no}`, ...(NO[no] ?? { code: "42501" }) });
const EN_DUDA: Guardado = { message: null, replayed: false, error: { message: "earlier messages are still waiting" } };

type PorEscribir = { /** When it began, before it was noted in D1. */ pedida: number; persona: string; llave: string; pedido: string; texto: string; responde: string | null; tipo?: TipoDeCambio; datos?: string | null };
type Abierta = Conversada & { last_message_at?: string | null };
/** To the object. When this gives back `tarde`, it does not have it and will not take it any more. */
async function escribir(e: Entorno, c: Abierta, m: PorEscribir): Promise<Escrito> {
  const limite = Date.now() + LIMITE_MS;
  try {
    return await withPromiseTimeout(e.objeto.escribir({ conversacion: c.id, partes: [c.client_id, c.professional_profile_id], ...m, ultimo: Date.parse(c.last_message_at ?? "") || 0, limite }), OBJETO_MS, "write timeout");
  } catch (error) {
    aviso("not written", error);
    // It may still be on its way: after this the object does not take it, so what is seen there is all there is.
    await new Promise((ya) => setTimeout(ya, Math.max(0, limite + 200 - Date.now())));
    return { no: "tarde" };
  }
}
/** As the row of a message that Supabase does not have yet. */
const comoFila = (conversacion: string, m: { id: string; persona: string; texto: string; responde: string | null; creado: string; datos?: string | null }, envio: string) => {
  const { archivos = [], voz }: Lleva = m.datos ? JSON.parse(m.datos) : {};
  return { id: m.id, conversation_id: conversacion, sender_id: m.persona, body: m.texto, attachment_urls: archivos, read_at: null, delivered_at: null, created_at: m.creado, edited_at: null, deleted_at: null, reply_to_id: m.responde, ...(voz ? { message_type: "voz", voice_key: voz.key, voice_duration_ms: voz.durationMs } : {}), envio };
};

/**
 * An edit, a deletion, a reading, a block… saved first in the object. Null: not by this way, and nothing of the conversation waits; whoever called does it as
 * always. `espera`: accepted, and Supabase does not have it yet; when it does, everybody is told from here.
 */
export async function cambiarPrimeroEnObjeto(db: Db, c: Abierta, persona: string, { tipo, texto = "", datos }: Cambio): Promise<{ espera: boolean; error: Falla | null } | null> {
  const pedida = Date.now(), e = objetoPrimero() ? await entorno(c.id) : null;
  if (!e) return null;
  // A block does not wait for anything, and a reading does not matter to what waits: they go as always at once.
  const v = crypto.randomUUID(), nota = await anotar(e, c, v, "changes"), libre = tipo === "bloquear" || tipo === "leido", luego = async () => (libre || await vaciar(db, c.id, true) ? null : { espera: false, error: EN_DUDA.error });
  if (!nota?.manda) return nota && !nota.hay ? null : luego();
  const llave = crypto.randomUUID(), escrito = await escribir(e, c, { pedida, persona, llave, pedido: llave, texto, responde: null, tipo, datos: JSON.stringify(datos) });
  if (escrito.no === "persona" || escrito.no === "cerrada") return { espera: false, error: falla(escrito.no) };
  if (escrito.no) return luego();
  const trabajo = llevar(db, e, c.id, v, {}, escrito.cola);
  despuesDeResponder(trabajo.then(() => {}, () => {}), "mensajes-do:llevar");
  const r = (await withPromiseTimeout(trabajo, ESPERA_MS, "delivery timeout").catch(() => null))?.get(escrito.id);
  return { espera: !r, error: r?.rechazo ? falla(r.rechazo) : null };
}

/**
 * Saves a message in its object and waits a little for Supabase. Null: not by this way, and nothing of the conversation waits here; whoever called saves
 * it as always, with the same key, so it is not repeated if the object did have it.
 */
export async function guardarPrimeroEnObjeto(db: Db, m: { conversacion: Abierta; persona: string; llave: string; pedido: string; texto: string; responde: string | null; lleva?: Lleva; aviso?: Aviso; req: Request }): Promise<Guardado | null> {
  const pedida = Date.now(), c = m.conversacion, e = await entorno(c.id);
  if (!e) return null;
  const v = crypto.randomUUID(), nota = await anotar(e, c, v, m.lleva ? "files" : undefined);
  if (!nota?.manda) return !nota || nota.hay ? (await vaciar(db, c.id, !nota) ? null : EN_DUDA) : null;
  const mio = { persona: m.persona, llave: m.llave, pedido: m.pedido, texto: m.texto, responde: m.responde, ...(m.lleva ? { datos: JSON.stringify(m.lleva) } : {}) }, escrito = await escribir(e, c, { ...mio, pedida });
  if (escrito.no === "persona" || escrito.no === "llave" || escrito.no === "cerrada") {
    // With the audio of the first time, and Supabase has not said whether it has it.
    const mismo = !!m.lleva?.voz && !!escrito.datos && (JSON.parse(escrito.datos) as Lleva).voz?.key === m.lleva.voz.key;
    return { message: null, replayed: false, error: { ...falla(escrito.no), ...(mismo ? { conservar: true as const } : {}) } };
  }
  // It may have it, or not: what waits there goes first, and then this one as always.
  if (escrito.no) return await vaciar(db, c.id, true) ? null : EN_DUDA;
  const { id, creado, cola } = escrito;
  // A retry uploaded its files again: the ones of the first time are the ones of the message.
  const suyo = comoFila(c.id, { ...mio, id, creado, datos: escrito.datos ?? mio.datos }, "espera");
  if (!cola.mensajes.some((x) => x.id === id)) {
    // A retry of one that Supabase already has.
    const { data } = await db.from("direct_messages").select("*").eq("id", id).maybeSingle();
    if (!data) return { message: suyo, replayed: true, error: null, porObjeto: true };
    const { data: ahora } = await db.from("direct_conversations").select("*").eq("id", c.id).maybeSingle();
    const otra = c.client_id === m.persona ? "professional_unread_count" : "client_unread_count";
    await trasEnviar(db, c, { id, senderId: m.persona, text: m.texto, replayed: true, unread: Number((ahora as Fila | null)?.[otra] ?? 0), req: m.req });
    return { message: data as { id: string } & Fila, replayed: true, error: null, porObjeto: true };
  }
  const pedido: Pedido = { conversacion: c, req: m.req, aviso: m.aviso }, trabajo = llevar(db, e, c.id, v, pedido, cola);
  // Without an answer Supabase may have it: copied too, or the copy is held back.
  despuesDeResponder(trabajo.then(() => {}, () => cambioHecho(m.aviso ?? null, true)), "mensajes-do:llevar");
  const r = (await withPromiseTimeout(trabajo, ESPERA_MS, "delivery timeout").catch(() => null))?.get(id);
  if (r?.rechazo) {
    // Said now to whoever wrote it, so it is not said again in the conversation. After its files: the object forgets them with it.
    despuesDeResponder((pedido.cierre ?? Promise.resolve()).then(() => e.objeto.entregado({ conversacion: c.id, resultados: [{ id, rechazo: r.rechazo, dicho: true }] })).then(({ quedan, rechazados }) => (quedan ? undefined : cerrarNota(e, c.id, v, rechazados))), "mensajes-do:dicho");
    return { message: null, replayed: false, error: falla(r.rechazo) };
  }
  return { message: r?.mensaje ? { read_at: null, ...r.mensaje, id: String(r.mensaje.id) } : suyo, replayed: r?.repetido === true, error: null, porObjeto: true, seCopia: true };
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
    if (cola?.mensajes.length) await withPromiseTimeout(llevar(db, e, conversacion, v, {}, cola, Date.now() - EN_CAMINO_MS), OBJETO_MS * 2, "delivery timeout");
    else if (v) await cerrarNota(e, conversacion, v, cola?.rechazados ?? 0, Math.min(at, Date.now() - EN_CAMINO_MS)).catch(() => {});
    return true;
  } catch (error) { aviso("not emptied", error); return false; }
}

export type EnEsperaPara = { mios: Fila[]; cambios: CambioEnEspera[] };
/** What this person wrote in this conversation and Supabase does not have, waiting or refused, and the changes that wait. Asked BEFORE its messages, so that one is never in neither place. */
export async function loQueEspera(db: Db, conversacion: string, persona: string): Promise<EnEsperaPara> {
  const nada = { mios: [], cambios: [] }, e = objetoPrimero() ? await entorno(conversacion) : null;
  if (!e) return nada;
  try {
    const { results: [nota] } = await withPromiseTimeout(e.d1.prepare("select v,at,waits,next,(select v from message_object_state where k='list') lista from message_outbox where conversation_id=?1").bind(conversacion).all<{ v: string; at: number; waits: number; next: number; lista: string | null }>(), D1_MS, "note timeout");
    if (!nota) return nada;
    const [mios, cambios] = await withPromiseTimeout(Promise.all([e.objeto.mios({ conversacion, persona }), nota.waits ? e.objeto.cambios({ conversacion, persona }) : []]), OBJETO_MS, "queue timeout");
    if (nota.waits && nota.next <= Date.now()) despuesDeResponder(vaciar(db, conversacion), "mensajes-do:vaciar");
    return { mios: mios.map((m) => ({ ...comoFila(conversacion, m, m.rechazo ? "rechazado" : "espera"), voice_key: undefined, /* They are not there any more. */ ...(m.rechazo ? { attachment_urls: [], ...(nota.lista === "on" ? { quitable: true } : {}) } : {}) })), cambios };
  } catch (error) {
    if (!/no such table/i.test(motivo(error))) aviso("not read", error);
    return nada;
  }
}
/** Takes a message that was refused out of the view of whoever wrote it (section 22). False: it is not there, or not theirs, or it may still be delivered. Throws if the object does not answer. */
export async function quitarNoEnviado(conversacion: string, persona: string, id: string): Promise<boolean> {
  const e = objetoPrimero() && [conversacion, id].every((x) => UUID.test(x)) ? await entorno(conversacion) : null;
  if (!e) return false;
  // Whose the conversation is, before its object is called; and the object looks at who wrote it.
  const { results: [nota] } = await withPromiseTimeout(e.d1.prepare("select b.v from message_outbox b join message_objects o on o.conversation_id=b.conversation_id where b.conversation_id=?1 and (o.client_id=?2 or o.professional_profile_id=?2) and exists(select 1 from message_object_state where k='list' and v='on')").bind(conversacion, persona).all<{ v: string }>(), D1_MS, "note timeout");
  if (!nota) return false;
  const r = await withPromiseTimeout(e.objeto.quitar({ conversacion, persona, id }), OBJETO_MS, "remove timeout");
  if (r.no) return false;
  if (!r.quedan) await cerrarNota(e, conversacion, nota.v, r.rechazados, Date.now() - EN_CAMINO_MS).catch((error) => aviso("note not closed", error));
  return true;
}
type Guardada = { id: string; sender_id: string };
/** Together with the ones of Supabase, which win; and with what was edited, deleted or hidden and Supabase does not have yet. */
export function conLoQueEspera<T extends Guardada>(guardados: T[], { mios, cambios }: EnEsperaPara, persona: string): T[] {
  let todos = guardados;
  for (const { tipo, persona: de, mensaje, texto, creado } of cambios) {
    if (tipo === "ocultar") todos = todos.filter((m) => m.id !== mensaje || de !== persona);
    else if (tipo === "editar" || tipo === "eliminar") todos = todos.map((m) => (m.id !== mensaje || m.sender_id !== de ? m : tipo === "editar" ? { ...m, body: texto, edited_at: creado } : { ...m, body: "", attachment_urls: [], deleted_at: creado }));
  }
  return mios.length ? [...todos, ...(mios as unknown as T[]).filter((m) => !guardados.some((g) => g.id === m.id))] : todos;
}
/** The row of the conversation with the block that waits, or null if this person deleted it. A message after that brings it back, as in Supabase. */
export function conversacionConLoQueEspera<T extends { status?: string | null; last_message_at?: unknown }>(c: T, { mios, cambios }: EnEsperaPara, persona: string): T | null {
  const quitada = cambios.filter((x) => x.tipo === "borrar" && x.persona === persona).at(-1);
  if (quitada) {
    const despues = (hora: unknown) => Date.parse(String(hora)) > Date.parse(quitada.creado);
    if (!despues(c.last_message_at) && !mios.some((m) => m.envio === "espera" && despues(m.created_at))) return null;
  }
  const bloqueo = cambios.find((x) => x.tipo === "bloquear");
  return bloqueo && c.status !== "blocked" ? { ...c, status: "blocked", blocked_by: bloqueo.persona } : c;
}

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
