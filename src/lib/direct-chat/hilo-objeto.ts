import "server-only";
import { areaRead } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { HILO_MAX, type HiloLeido, type ObjetoDeConversacion } from "./objeto-reglas";

// An open conversation read again from its Durable Object (docs/infra/mensajes-do.md, section 11). Supabase saves first and is the one that knows: the
// object keeps what a read of Supabase gave, and gives it again while nobody has changed it. Off unless MENSAJES_DO_READ is 1 AND `read` says so in D1.
//  · Every change is told to the object BEFORE it is written: from then on it answers nothing, and what somebody read before does not enter. That the
//    end of the change is not told costs a minute without it, never an old answer.
//  · Any doubt is for Supabase: no binding, no table, a slow or failed call, something to mark as read or delivered, not open, deleted by whoever asks.
//  · The route has already checked the session, that the account is open and its second factor. Who takes part is checked by the object.

type Consulta = { bind(...v: unknown[]): Consulta; all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> };
type D1 = { prepare(sql: string): Consulta };
type Enlace = { idFromName(name: string): unknown; get(id: unknown): ObjetoDeConversacion };
type Fila = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const LEER_MS = 500, AVISAR_MS = 800, /** What is being written now has ended, or never will. */ EN_CURSO_MS = 60_000;
/** Also with `read` off: the changes are told, so that it can be switched on at any moment. */
export const hilosEnObjeto = () => process.env.MENSAJES_DO_READ === "1";

async function entorno(): Promise<{ MENSAJES?: Enlace; DATOS_D1?: D1 }> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return getCloudflareContext().env as { MENSAJES?: Enlace; DATOS_D1?: D1 };
  } catch { return {}; /* no Worker */ }
}
const motivo = (error: unknown) => (error instanceof Error ? error.message.slice(0, 160) : "failed");

export type HiloDelObjeto = HiloLeido & {
  /** What was just read from Supabase, ALL its messages with `hidden_for`, when nothing had to be marked. The object takes it only if nothing changed meanwhile. */
  llenar?: (leido: { conversacion: Fila; confirma: Record<string, boolean>; mensajes: Fila[] }) => void;
};

/** The object has nothing to give now, and will take what is read with this `sello`. */
type PorLeer = { objeto: ObjetoDeConversacion; vuelta: string; sello: string; renovable: HiloLeido["renovable"]; partes: [string, string]; renueva: "on" | "compare" | null };

/** The messages of the conversation for this person, or what to call with those of the database. Null: as always. */
export async function hiloDelObjeto(conversacion: string, persona: string): Promise<HiloDelObjeto | null> {
  // With the copy of the chat on, the route already asked for the second factor of whoever has one (cuentaQueNoLee).
  if (!hilosEnObjeto() || !areaRead("chat") || !UUID.test(conversacion)) return null;
  const ahora = Date.now(), { MENSAJES, DATOS_D1: d1 } = await entorno();
  if (!MENSAJES || !d1) return null;
  try {
    const visto = await withPromiseTimeout((async (): Promise<HiloDelObjeto | PorLeer | null> => {
      const { results: [r] } = await d1.prepare(`select (select v from message_object_state where k='read') alcance,(select v from message_object_state where k='read_round') general,(select v from message_object_state where k='renew') renueva,o.reads elegida,coalesce(o.read_round,0) propia,coalesce(o.read_hold,0) espera,o.client_id cliente,o.professional_profile_id profesional
        from (select 1) left join message_objects o on o.conversation_id=?1`).bind(conversacion).all<{ alcance: string; general: string; renueva: string | null; elegida: number | null; propia: number; espera: number; cliente: string | null; profesional: string | null }>();
      if (!r || !(r.alcance === "all" ? r.elegida !== 0 : r.alcance === "chosen" && r.elegida === 1) || r.espera > ahora) return null;
      // Noted in D1 first, and kept from the next time: whoever deletes their account, blocks or changes their receipts finds this conversation from now on.
      // Without that no object is called: the route has not looked yet at whose it is.
      if (!r.cliente) return { llenar: ({ conversacion: c }) => despuesDeResponder(d1.prepare("insert into message_objects(conversation_id,client_id,professional_profile_id) values(?1,?2,?3) on conflict(conversation_id) do update set client_id=excluded.client_id,professional_profile_id=excluded.professional_profile_id").bind(conversacion, c.client_id, c.professional_profile_id).run().catch((error) => console.warn("[mensajes-do] not noted", motivo(error))), "mensajes-do:llenar") };
      if (persona !== r.cliente && persona !== r.profesional) return null;
      const objeto = MENSAJES.get(MENSAJES.idFromName(conversacion)), vuelta = `${r.general}.${r.propia}`;
      const leido = await objeto.leer({ conversacion, persona, vuelta, pedida: ahora });
      if (leido.mensajes || !leido.sello) return leido.mensajes ? leido : null;
      return { objeto, vuelta, sello: leido.sello, renovable: leido.renovable, partes: [r.cliente, String(r.profesional)], renueva: process.env.CHAT_CHECK_D1 === "1" && (r.renueva === "on" || r.renueva === "compare") ? r.renueva : null };
    })(), LEER_MS, "mensajes-do: read timeout");
    if (!visto || !("objeto" in visto)) return visto;
    // More than ten minutes old, and nobody told a change: if the copy in D1 says the same, Supabase is not read (section 23).
    const { objeto, vuelta, sello, renovable, renueva, partes: dos } = visto, otra = renueva ? await import("./hilo-renovar") : null;
    const renovado = renueva === "on" && renovable ? await otra!.renovarHilo({ objeto, conversacion, persona, partes: dos, sello, vuelta, marcas: renovable.marcas }) : null;
    if (renovado) return renovado;
    const marcas = renueva === "on" ? await otra!.marcasDeAntes(dos) : null, desde = Date.now();
    return { llenar: ({ conversacion: c, confirma, mensajes }) => {
      const huella = otra?.huellaDelHilo(c, mensajes);
      if (renueva === "compare" && renovable) otra!.compararRenovar(conversacion, persona, huella!);
      despuesDeResponder((async () => {
        const partes: [string, string] = [String(c.client_id), String(c.professional_profile_id)];
        const de = partes.map((p) => confirma[p]);
        // Not known of one of the two: not kept as an answer.
        if (!de.every((x) => typeof x === "boolean")) return;
        const texto = JSON.stringify(mensajes);
        if (texto.length > HILO_MAX) return;
        await objeto.llenar({ conversacion, sello, vuelta, leido: desde, huella, marcas, partes, confirma: de as [boolean, boolean], mensajes: texto,
          estado: String(c.status), borrada: [!!c.client_deleted_at, !!c.professional_deleted_at], sinLeer: [Number(c.client_unread_count ?? 0), Number(c.professional_unread_count ?? 0)] });
      })().catch((error) => console.warn("[mensajes-do] not kept", motivo(error))), "mensajes-do:llenar");
    } };
  } catch (error) {
    if (!/no such (table|column)/i.test(motivo(error))) console.warn("[mensajes-do] not read", motivo(error));
    return null;
  }
}

/** Of some conversations, one or many: whatever their objects keep is not given any more, nor what is being read now. False: D1 does not answer. */
async function descartar(donde: string, valores: readonly string[]): Promise<boolean> {
  const { DATOS_D1: d1 } = await entorno();
  if (!d1) return false;
  try {
    await withPromiseTimeout(d1.prepare(`update message_objects set read_round=read_round+1,read_hold=?1 where ${donde}`).bind(Date.now() + EN_CURSO_MS, ...valores).run(), AVISAR_MS, "mensajes-do: note timeout");
    return true;
  } catch (error) {
    if (!/no such (table|column)/i.test(motivo(error))) console.warn("[mensajes-do] not noted", motivo(error));
    return false;
  }
}

/** BEFORE a change of a conversation, and waited for. What it gives back is called when the change ended; nobody waits for it. It never stops the change. */
export async function anunciarCambio(conversacion: string): Promise<() => void> {
  if (!hilosEnObjeto() || !UUID.test(conversacion)) return () => {};
  const pedida = Date.now(), { MENSAJES } = await entorno();
  if (!MENSAJES) return () => {};
  const de = { conversacion, llave: crypto.randomUUID(), pedida }, objeto = () => MENSAJES.get(MENSAJES.idFromName(conversacion));
  try {
    await withPromiseTimeout(objeto().cambiar(de), AVISAR_MS, "mensajes-do: change timeout");
    return () => despuesDeResponder(objeto().cambiado(de).catch((error) => console.warn("[mensajes-do] end not told", motivo(error))), "mensajes-do:cambiado");
  } catch (error) {
    console.warn("[mensajes-do] change not told", motivo(error));
    // The object does not answer: D1 says that what it keeps is old. If neither did, both are tried again after the change.
    if (await descartar("conversation_id=?2", [conversacion])) return () => {};
    return () => despuesDeResponder(Promise.allSettled([descartar("conversation_id=?2", [conversacion]), objeto().cambiar(de)]), "mensajes-do:otra-vez");
  }
}
/** Writes something of a conversation, told before to its object. Off: only writes. */
export async function cambiandoHilo<T>(conversacion: string, escribir: () => PromiseLike<T>): Promise<T> {
  const fin = await anunciarCambio(conversacion);
  try { return await escribir(); } finally { fin(); }
}
/** The same for what reaches every conversation of a person, or those between two people (a block): said in D1. */
export async function cambiandoHilosDe<T>(persona: string, otra: string | null, escribir: () => PromiseLike<T>): Promise<T> {
  if (!hilosEnObjeto()) return await escribir();
  const noto = () => (otra ? descartar("(client_id=?2 and professional_profile_id=?3) or (client_id=?3 and professional_profile_id=?2)", [persona, otra]) : descartar("client_id=?2 or professional_profile_id=?2", [persona]));
  const antes = await noto();
  try { return await escribir(); } finally { if (!antes) despuesDeResponder(noto(), "mensajes-do:otra-vez"); }
}
