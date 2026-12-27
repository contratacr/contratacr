import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { CHAT_BUCKET } from "@/lib/files/access";
import { bucketDeVoz } from "./voz-r2";
import { GUARDA_MS, type Diferencia, type Falla, type ObjetoDeConversacion, type Visto } from "./objeto-reglas";

// Direct messages in Durable Objects, in SHADOW (docs/infra/mensajes-do.md). The database saves and answers as always; the object of the conversation gets the
// same sends, and here is told what the database did, so that the two can be compared. Off (MENSAJES_DO) nothing here runs. On, only for the conversations
// that D1 says, everything goes after the answer or beside it: a person never waits for it and never sees one of its failures. Server only.
// Permissions: these calls come after those of each route; the object checks again who takes part, with the people of the row and not of the request.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Fila = Record<string, unknown>;
type Enlace = { idFromName(name: string): unknown; get(id: unknown): ObjetoDeConversacion };
type Consulta = { bind(...v: unknown[]): Consulta; all<T>(): Promise<{ results: T[] }> };
type D1 = { prepare(sql: string): Consulta; batch(list: Consulta[]): Promise<unknown> };
type Contenido = { body: unknown; files?: unknown; voiceMs?: unknown };
type Hecho = { message: Fila | null; replayed?: boolean; error: { code?: string; hint?: string | null } | null };

const TOPE_MS = 5_000, OTRA_MIRADA_MS = 2_000, ULTIMOS = 100;
export const mensajesEnObjeto = () => process.env.MENSAJES_DO === "1";

/** What the message says, for comparing it: never the message. A retry uploads its files again, so their paths do not count. */
export function huella(conversacion: string, { body, files, voiceMs }: Contenido): string {
  const archivos = (Array.isArray(files) ? files : []).map((f: Fila) => [f.name, f.type, Number(f.size)]);
  return createHash("sha256").update(JSON.stringify([conversacion, String(body ?? "").trim(), archivos, voiceMs ?? null])).digest("hex");
}
const deFila = (conversacion: string, m: Fila) => huella(conversacion, { body: m.body, files: m.attachment_urls, voiceMs: m.voice_duration_ms });

async function entorno(): Promise<{ MENSAJES?: Enlace; DATOS_D1?: D1 }> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return getCloudflareContext().env as { MENSAJES?: Enlace; DATOS_D1?: D1 };
  } catch { return {}; /* next dev, next start: no Worker */ }
}

async function conTope<T>(trabajo: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([trabajo, new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error("timeout")), TOPE_MS); })]); } finally { clearTimeout(reloj); }
}

type Sombra = { conversacion: string; ronda: number; d1: D1; objeto: ObjetoDeConversacion };
/** Null: this conversation has no object. A person decides which ones have (`message_object_state`), and it takes effect in the next message. */
async function sombra(conversacion: string): Promise<Sombra | null> {
  const { MENSAJES, DATOS_D1: d1 } = await entorno();
  if (!MENSAJES || !d1) return null;
  const { results: [r] } = await conTope(d1.prepare(`select (select v from message_object_state where k='scope') scope,(select v from message_object_state where k='round') general,o.mode mode,coalesce(o.round,0) propia
    from (select 1) left join message_objects o on o.conversation_id=?1`).bind(conversacion).all<{ scope: string; general: string; mode: string | null; propia: number }>());
  if (!r || !(r.scope === "all" ? r.mode !== "off" : r.scope === "chosen" && r.mode === "shadow")) return null;
  return { conversacion, ronda: Number(r.general) * 1_000_000 + Number(r.propia), d1, objeto: MENSAJES.get(MENSAJES.idFromName(conversacion)) };
}

/** The first message of a conversation in the shadow: who takes part comes from its row. Noted in D1 before, so that an account that is deleted finds the object. */
async function abrir(db: Db, s: Sombra, pedida: number): Promise<boolean> {
  const { data } = await db.from("direct_conversations").select("client_id, professional_profile_id, status, blocked_by").eq("id", s.conversacion).maybeSingle();
  const c = data as { client_id: string; professional_profile_id: string; status: string; blocked_by: string | null } | null;
  if (!c) return false;
  await conTope(s.d1.batch([s.d1.prepare("insert into message_objects(conversation_id,client_id,professional_profile_id) values(?1,?2,?3) on conflict(conversation_id) do update set client_id=excluded.client_id,professional_profile_id=excluded.professional_profile_id").bind(s.conversacion, c.client_id, c.professional_profile_id)]));
  await conTope(s.objeto.abrir({ pedida, conversacion: s.conversacion, ronda: s.ronda, partes: [c.client_id, c.professional_profile_id], estado: c.status, bloqueo: c.blocked_by }));
  return true;
}

/** The count of the day, and where each difference is. Neither has a text or a person. */
async function anotar(s: Sombra, veces: Record<string, number>, diferencias: Diferencia[] = []) {
  const dia = new Date().toISOString().slice(0, 10), cuentas = { ...veces };
  for (const d of diferencias) cuentas[`dif_${d.que}`] = (cuentas[`dif_${d.que}`] ?? 0) + 1;
  const lista = [
    ...Object.entries(cuentas).map(([que, n]) => s.d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,?3) on conflict(day,what) do update set n=n+excluded.n").bind(dia, que, n)),
    ...diferencias.slice(0, 20).map((d) => s.d1.prepare("insert into message_shadow_differences(at,conversation_id,message_id,what) values(?1,?2,?3,?4)").bind(Date.now(), s.conversacion, d.id ?? null, d.que)),
  ];
  if (diferencias.length) lista.push(s.d1.prepare("delete from message_shadow_differences where at<?1").bind(Date.now() - 30 * 86_400_000));
  if (lista.length) await conTope(s.d1.batch(lista));
}
const sumar = (notas: string[]) => Object.fromEntries(notas.map((n) => [n, 1]));

/** Runs beside the site: what goes wrong is counted if it can be, and nobody else hears of it. */
function aparte(etiqueta: string, trabajo: () => Promise<void>) {
  despuesDeResponder(trabajo().catch((error) => console.error("[mensajes-do]", etiqueta, error instanceof Error ? error.message : "failed")), `mensajes-do:${etiqueta}`);
}

/**
 * Called right before the database saves a message: the object gets it at the same time. Returns what to call with the answer of the database, or null while
 * this is off. `pedido` tells a message from another one with the same key, as the database does.
 */
export function seguirEnvio(db: Db, e: { conversationId: string; senderId: string; key?: string | null; pedido?: string } & Contenido): ((hecho: Hecho) => void) | null {
  if (!mensajesEnObjeto()) return null;
  const empezo = Date.now(), c = e.conversationId, mia = huella(c, e), envio = { persona: e.senderId, llave: e.key ?? crypto.randomUUID(), pedido: e.pedido ?? mia, huella: mia, empezo };
  let s: Sombra | null = null;
  const llegada = (async () => {
    s = await sombra(c);
    if (!s) return null;
    const desde = Date.now(); let r = await conTope(s.objeto.recibir({ ...envio, ronda: s.ronda })); const ms = Date.now() - desde;
    if (r.no === "falta" && await abrir(db, s, empezo)) r = await conTope(s.objeto.recibir({ ...envio, ronda: s.ronda, libre: true }));
    return { ...r, ms };
  })().catch(() => null);
  return ({ message: m, replayed, error }) => {
    const termino = Date.now();
    aparte("envio", async () => {
      const r = await llegada;
      if (!s) return;
      const quien = { ronda: s.ronda, persona: e.senderId }, veces: Record<string, number> = r ? { [r.frio ? "fria" : "tibia"]: 1, [r.frio ? "fria_ms" : "tibia_ms"]: r.ms } : { sin_llegar: 1 };
      if (error || !m) {
        // Without a code nobody knows whether it was saved: it stays, waiting for the retry or for the next comparison.
        if (!/^(PGRST\d+|[0-9A-Z]{5})$/.test(error?.code ?? "")) return anotar(s, { ...veces, en_duda: 1 });
        const mismo = error?.hint === "send_key_reused";
        if (r && !r.no) await conTope(s.objeto.rechazar({ ...quien, llave: envio.llave }));
        // The object must have refused the same. A block that was being saved at that moment reaches it a little later: it is looked at again.
        let no: Falla | undefined = r?.no;
        if (r && !no && !mismo && error?.code === "42501") { await new Promise((ya) => setTimeout(ya, OTRA_MIRADA_MS)); no = (await conTope(s.objeto.puede(quien))).no; }
        return anotar(s, { ...veces, rechazados: 1 }, r && ((mismo && no !== "llave") || (error?.code === "42501" && !no)) ? [{ que: "permiso" }] : []);
      }
      const guardado = await conTope(s.objeto.confirmar({ ...quien, llave: envio.llave, id: String(m.id), huella: deFila(c, m), creado: String(m.created_at), empezo, termino, cambiado: !!(m.edited_at || m.deleted_at) }));
      if (guardado.no) return anotar(s, veces, guardado.no === "persona" ? [{ que: "permiso", id: String(m.id) }] : []);
      // Saved here and refused there: the other way of not agreeing. A call that was cut is counted as `sin_llegar`, not as a message that the object lost.
      const refused = r?.no === "cerrada" || r?.no === "persona" || r?.no === "llave", diferencias = refused ? [{ que: "permiso" as const, id: String(m.id) }] : r ? guardado.diferencias : guardado.diferencias.filter((d) => d.que !== "perdido");
      await anotar(s, { ...veces, ...sumar(guardado.notas), [replayed ? "repetidos" : "mensajes"]: 1 }, diferencias);
    });
  };
}

/** After the database changed one message. A message from before the object was opened is not in it, and that is no difference. */
export function cambiarEnObjeto(conversacion: string, persona: string, id: string, cambio: { body: string; files: unknown } | "eliminar" | "ocultar"): void {
  if (!mensajesEnObjeto()) return;
  aparte("cambio", async () => {
    const s = await sombra(conversacion);
    if (!s) return;
    const de = { ronda: s.ronda, persona, id };
    const { no } = await conTope(cambio === "eliminar" ? s.objeto.eliminar(de) : cambio === "ocultar" ? s.objeto.ocultar(de) : s.objeto.editar({ ...de, huella: huella(conversacion, cambio) }));
    if (no && no !== "falta") await anotar(s, {}, [{ que: "permiso", id }]);
  });
}

/** After a block or its end was saved: one conversation, or all those between two people. */
export function bloquearEnObjeto(db: Db, persona: string, donde: { id: string } | { otra: string }, bloquear: boolean): void {
  if (!mensajesEnObjeto()) return;
  aparte("bloqueo", async () => {
    let ids = "id" in donde ? [donde.id] : [];
    if ("otra" in donde) {
      const { data } = await db.from("direct_conversations").select("id").or(`and(client_id.eq.${persona},professional_profile_id.eq.${donde.otra}),and(client_id.eq.${donde.otra},professional_profile_id.eq.${persona})`);
      ids = ((data ?? []) as { id: string }[]).map((c) => c.id);
    }
    for (const id of ids) {
      const s = await sombra(id);
      if (s) await conTope(bloquear ? s.objeto.bloquear({ ronda: s.ronda, persona }) : s.objeto.desbloquear({ ronda: s.ronda, persona }));
    }
  });
}

/** After one of the two opened the conversation from the database: the messages are at hand, so comparing asks the database for nothing. */
export function compararConObjeto(conversacion: Fila, persona: string, mensajes: Fila[]): void {
  if (!mensajesEnObjeto()) return;
  const id = String(conversacion.id), leido = Date.now(), hora = (v: unknown) => (v ? Date.parse(String(v)) : 0);
  const ultimos = mensajes.slice(-ULTIMOS).filter((m) => hora(m.created_at) > leido - GUARDA_MS);
  if (!ultimos.length) return;
  aparte("comparar", async () => {
    const s = await sombra(id);
    if (!s) return;
    const vistos: Visto[] = ultimos.map((m) => ({ id: String(m.id), de: String(m.sender_id), huella: deFila(id, m), creado: String(m.created_at), cambio: Math.max(hora(m.edited_at), hora(m.deleted_at)), borrado: !!m.deleted_at }));
    const r = await conTope(s.objeto.comparar({ ronda: s.ronda, persona, estado: String(conversacion.status), bloqueo: (conversacion.blocked_by as string | null) ?? null, leido, mensajes: vistos }));
    if (r.no === "persona") return anotar(s, {}, [{ que: "permiso" }]);
    if (!r.no) await anotar(s, { comparadas: 1, ...sumar(r.notas) }, r.diferencias);
  });
}

/** 0040 may not be applied yet. */
const tieneBuzones = async (d1: D1) => (await conTope(d1.prepare("select 1 x from sqlite_master where name='message_outbox'").bind().all())).results.length > 0;

/**
 * An account that is deleted: the objects of its conversations and what D1 keeps of them. Also with the shadow off, while there is something of it. Throws if
 * it could not be done: the deletion is tried again. Without the binding the objects empty themselves in a week. What began before and reaches an object later
 * makes nothing again: it stays closed until D1 has forgotten the conversation, and then opens only for what begins afterwards.
 */
export async function olvidarMensajes(persona: string, db: Db): Promise<void> {
  const { MENSAJES, DATOS_D1: d1 } = await entorno();
  if (!d1) return;
  // And that it was invited to review ContrataCR (0057), also with that off.
  await conTope(d1.prepare("delete from review_invites where account_id=?1").bind(persona).all()).catch((error) => { if (!/no such table/i.test(String(error))) throw error; });
  const { results } = await conTope(d1.prepare("select conversation_id id from message_objects where client_id=?1 or professional_profile_id=?1").bind(persona).all<{ id: string }>())
    .catch((error) => { if (/no such table/i.test(String(error))) return { results: [] }; throw error; });
  for (const { id } of results) {
    if (MENSAJES) {
      const objeto = MENSAJES.get(MENSAJES.idFromName(id)), audios = await conTope(objeto.audios({ conversacion: id }));
      if (audios.length) { const bucket = await bucketDeVoz(); if (!bucket) throw new Error("Voice notes cleanup needs the R2 binding"); await conTope(bucket.delete(audios)); }
      // The photos too. An object of before says the audios again, which are not files of the chat.
      const fotos = (await conTope(objeto.audios({ conversacion: id, fotos: true }))).filter((ruta) => ruta.startsWith(`${id}/`));
      if (fotos.length) { const { error } = await conTope((await import("@/lib/files")).fileBucket(db, CHAT_BUCKET).remove(fotos, { strict: true })); if (error) throw new Error(`Storage ${CHAT_BUCKET}: ${error.message}`); }
      await conTope(objeto.borrar({ cuenta: true }));
    }
    await conTope(d1.batch(["message_objects", "message_shadow_differences", ...(await tieneBuzones(d1) ? ["message_outbox"] : [])].map((t) => d1.prepare(`delete from ${t} where conversation_id=?1`).bind(id))));
    // If it is not told, the object is closed for a minute and everything goes to Supabase.
    if (MENSAJES) await conTope(MENSAJES.get(MENSAJES.idFromName(id)).reabrir()).catch((error) => console.warn("[mensajes-do] not open again", error instanceof Error ? error.message : "failed"));
  }
}
