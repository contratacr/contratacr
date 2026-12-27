import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queryArea } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { archivoLibre, attachmentPath, CHAT_BUCKET, mayReadChatFile } from "@/lib/files/access";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import type { Person } from "@/lib/supabase/get-user";
import { cuentaAbierta } from "./cuenta-cerrada";
import { llaveEsDeLaConversacion } from "./voz";
import { hostDelProyecto } from "./voz-r2";

// Who may hear a voice note or open a file of Mensajes, and who may upload one, from the copy in D1 (docs/infra/mensajes-do.md, sections 19 and 20). Loaded only with
// CHAT_CHECK_D1 in 1, and used only while `hear` (0059) or `upload` (0060) says so in D1.
//  · Only a yes: a message that is still there, not hidden by whoever asks, of an open conversation of theirs that they have not removed. Anything else is asked in Supabase.
//  · It counts only for an account that is known to be open at that moment (cuentaAbierta).
//  · Deleting, hiding and blocking hold the whole copy back before they are written (writeArea), and what is deleted for everyone loses its file too.
//  · Whether the team holds a file back is asked apart, after this, as always.
// The person is always the one of the session. Asked again in every request: an address that was copied is of no use to anybody else.

type Fila = Record<string, unknown>;
type Dicho = { modo: "on" | "compare"; fila: Fila } | null;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, LEER_MS = 800, OTRA_MIRADA_MS = 2_000, /** As in sanciones-copia.ts: what changes outside of the site is seen at most this late. */ EDAD_MS = 3 * 60_000;
/** The conversation `c` is open, of `?1`, who has not removed it. */
const SUYA = "c.status='open' and (c.client_id=?1 and c.client_deleted_at is null or c.professional_profile_id=?1 and c.professional_deleted_at is null)";
/** The message `m` is one that `?1` sees. */
const VE = `m.deleted_at is null and not exists(select 1 from json_each(coalesce(m.hidden_for,'[]')) h where h.value=?1) and exists(select 1 from direct_conversations c where c.id=m.conversation_id and ${SUYA})`;

async function preguntar(cual: "hear" | "upload", sql: string, args: unknown[]): Promise<Dicho> {
  const filas = await withPromiseTimeout(queryArea("chat", cual, [
    { sql: "select v from message_object_state where k=?2 and v<>'off' and exists(select 1 from copy_state s where s.area='chat' and s.k='fresh_at' and cast(s.v as integer)>=?1)", args: [Date.now() - EDAD_MS, cual] },
    { sql, args },
  ]), LEER_MS, `${cual} timeout`).catch(() => null);
  const modo = filas?.[0]?.[0]?.v, fila = filas?.[1]?.[0];
  return fila && (modo === "on" || modo === "compare") ? { modo, fila } : null;
}

const voz = (id: string, persona: string) => (UUID.test(id) && UUID.test(persona) ? preguntar("hear", `select m.voice_key llave,m.conversation_id conversacion from direct_messages m where m.id=?2 and m.message_type='voz' and ${VE}`, [persona, id]) : null);
/** Where the audio of this message is, if this person may hear it. Null: ask Supabase. `leer`: what Supabase says, to compare. */
export async function vozDeLaCopia(id: string, person: Person, leer: () => Promise<string | null>): Promise<string | null> {
  const dicho = await voz(id, person.id), llave = dicho?.fila.llave, conversacion = String(dicho?.fila.conversacion);
  // An audio of that conversation, whatever the row says.
  if (!dicho || !llaveEsDeLaConversacion(llave, hostDelProyecto(), conversacion)) return null;
  if (dicho.modo === "on") return cuentaAbierta(person) ? llave : null;
  comparar("archivo", conversacion, id, async () => await leer() === llave, async () => !!await voz(id, person.id));
  return null;
}

/** As mayReadChatFile (files/access.ts), which is the one that says no. Throws in the same cases. */
export async function puedeAbrirArchivo(db: SupabaseClient, person: Person, ruta: unknown): Promise<boolean> {
  const file = attachmentPath(ruta), enVivo = () => mayReadChatFile(db, person.id, ruta);
  const preguntarla = async () => (file && UUID.test(file.owner) && UUID.test(person.id) ? preguntar("hear", `select 1 x from direct_messages m where m.conversation_id=?2 and m.sender_id=?3 and ${VE}
    and exists(select 1 from json_each(coalesce(m.attachment_urls,'[]')) a where json_extract(a.value,'$.path')=?4) limit 1`, [person.id, file.owner, file.uploader, file.path]) : null);
  const dicho = await preguntarla();
  if (!dicho) return enVivo();
  if (dicho.modo === "on") {
    // The route has just asked whether the account is closed.
    return cuentaAbierta(person) ? archivoLibre(db, CHAT_BUCKET, file!.path) : enVivo();
  }
  const puede = await enVivo();
  // One that the team holds back is refused after this question, not by it.
  comparar("archivo", file!.owner, null, async () => puede || await enVivo() || !await archivoLibre(db, CHAT_BUCKET, file!.path), async () => !!await preguntarla());
  return puede;
}

type Conversacion = { client_id: string; professional_profile_id: string; status?: string | null };
const subir = (id: string, persona: string) => (UUID.test(id) && UUID.test(persona) ? preguntar("upload", `select 1 x from direct_conversations c where c.id=?2 and ${SUYA}
  and not exists(select 1 from message_outbox o where o.conversation_id=c.id and o.waits=1)`, [persona, id]) : null);
/**
 * Whether D1 says that this person may leave a file in the conversation. False: `leer` in Supabase decides, which is the only one that says no.
 * Uploading writes, so whoever goes on with this yes asks AGAIN once the file is stored: a block holds the copy back before it is written, and what is not a
 * yes any more is decided by Supabase; if it says no, the file is taken away (quitarSubido).
 */
export async function puedeSubir(id: string, person: Person, leer: () => PromiseLike<{ data: Conversacion | null; error?: unknown }>): Promise<boolean> {
  const dicho = await subir(id, person.id);
  if (dicho?.modo !== "compare") return !!dicho && cuentaAbierta(person);
  comparar("subida", id, null, async () => {
    const { data: c, error } = await leer();
    if (error) throw new Error("not read");
    return !!c && c.status !== "blocked" && (c.client_id === person.id || c.professional_profile_id === person.id);
  }, async () => !!await subir(id, person.id));
  return false;
}
/** What was stored and may not stay. No message names it, so nobody else can open it even if this fails twice. */
export async function quitarSubido(quitar: () => PromiseLike<{ error: unknown }>): Promise<void> {
  for (let vez = 0; vez < 2; vez++) if (!(await Promise.resolve().then(quitar).catch((error) => ({ error }))).error) return;
  console.error("[mensajes-do] an upload could not be removed");
}

type D1 = { prepare(sql: string): { bind(...v: unknown[]): unknown }; batch(list: unknown[]): Promise<unknown> };
/** Beside the answer, and only when D1 said yes: whether Supabase says it too. Something that changed in between is looked at again. */
function comparar(que: "archivo" | "subida", conversacion: string, mensaje: string | null, igual: () => Promise<boolean>, sigue: () => Promise<boolean>): void {
  despuesDeResponder((async () => {
    let bien = await igual();
    if (!bien) {
      await new Promise((ya) => setTimeout(ya, OTRA_MIRADA_MS));
      bien = !await sigue() || await igual();
    }
    const { getCloudflareContext } = await import("@opennextjs/cloudflare"), { DATOS_D1: d1 } = getCloudflareContext().env as { DATOS_D1?: D1 };
    // Counted with those of the shadow (section 5): neither has a path or a person.
    await d1?.batch([
      d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date().toISOString().slice(0, 10), bien ? `${que}_igual` : `dif_${que}`),
      ...(bien ? [] : [d1.prepare("insert into message_shadow_differences(at,conversation_id,message_id,what) values(?1,?2,?3,?4)").bind(Date.now(), conversacion, mensaje, que)]),
    ]);
  })().catch((error) => console.warn("[mensajes-do] not compared", error instanceof Error ? error.message.slice(0, 160) : "failed")), `mensajes-do:${que}`);
}
