import "server-only";
import { areaRead, queryArea, refreshAreas } from "@/lib/data-d1";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// How many direct messages this person has not read, from the copy in D1 (docs/infra/sin-leer-d1.md). Off unless CHAT_UNREAD_D1, CHAT_D1_SYNC and
// CHAT_D1_READ are 1 and `scope` is `all` in D1 (0037). Null: the caller asks the database, as always.
// It has to be of the moment, and the copy may be a minute behind. So whoever changes a conversation notes BEFORE it whose number may change
// (`avisarCambio`), and until the copy has that change the database answers those people. The copy has no permissions of its own: the person is
// always the one of the session, never what a request says.

type Unread = { id: string; client_id: string | null; client_unread_count: number | null; professional_unread_count: number | null; last_message_at?: string | null };
type D1 = { prepare(sql: string): { bind(...values: unknown[]): unknown }; batch(statements: unknown[]): Promise<unknown> };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** What changed without passing through the site (the console, an import) is seen at most this late; usually, in a minute. */
const FRESH_MS = 3 * 60_000;
/** A change noted this long before a copy began was saved by then, or never will be: the database is not waited for that long. */
const SURE_MS = 60_000;
const NOTE_MS = 800;
const COPIED_AT = "(select cast(s.v as integer) from copy_state s where s.area='chat' and s.k='fresh_at')";
const NOTED = `select 1 x from chat_unread_marks m where m.person=?1 and m.at>${COPIED_AT}-${SURE_MS} limit 1`;
const MINE = "(c.client_id=?1 and c.client_unread_count>0 or c.professional_profile_id=?1 and c.client_id<>?1 and c.professional_unread_count>0)";

const on = () => process.env.CHAT_UNREAD_D1 === "1" && areaRead("chat");

/**
 * Whether what D1 has of this person's conversations is as good as the database: the first query gives a row while the copies of these areas are recent,
 * the second one while something of theirs is changing. Null: nobody notes the changes, so the copy does not do.
 */
export const alDiaPara = (userId: string) => (on() ? (areas: readonly string[]) => [
  { sql: `select 1 x where not exists(select 1 from json_each(?1) a where not exists(select 1 from copy_state s where s.area=a.value and s.k='fresh_at' and cast(s.v as integer)>=?2))`, args: [JSON.stringify(areas), Date.now() - FRESH_MS] },
  { sql: NOTED, args: [userId] },
] : null);

/** The conversations with something unread, and those where something has not been marked as delivered yet. */
export async function sinLeerDeLaCopia(userId: string): Promise<{ filas: Unread[]; sinRecibir: string[] } | null> {
  if (!on() || !UUID.test(userId)) return null;
  const rows = await queryArea("chat", "unread", [
    { sql: `select 1 x from chat_unread_state u where u.k='scope' and u.v='all' and ${COPIED_AT}>=?1`, args: [Date.now() - FRESH_MS] },
    { sql: NOTED, args: [userId] },
    // The same as conversacionesSinLeer (unread-count.ts): neither blocked nor archived nor deleted on their side, the latest 50.
    { sql: `select c.id,c.client_id,c.client_unread_count,c.professional_unread_count,c.last_message_at from direct_conversations c where (c.client_id=?1 or c.professional_profile_id=?1) and c.status<>'blocked'
       and (c.client_id=?1 and c.client_archived_at is null or c.professional_profile_id=?1 and c.professional_archived_at is null)
       and (c.client_id=?1 and c.client_deleted_at is null or c.professional_profile_id=?1 and c.professional_deleted_at is null)
       order by c.last_message_at desc nulls last,c.created_at desc limit 50`, args: [userId] },
    { sql: `select distinct m.conversation_id id from direct_conversations c join direct_messages m on m.conversation_id=c.id where ${MINE} and m.sender_id<>?1 and m.delivered_at is null`, args: [userId] },
  ]);
  if (!rows?.[0]?.length || rows[1]!.length) return null;
  const filas = rows[2] as Unread[], suyas = new Set(filas.map((c) => c.id));
  // Neither archived nor blocked ones: as today, those are not marked from here.
  return { filas, sinRecibir: rows[3]!.map((row) => String(row.id)).filter((id) => suyas.has(id)) };
}

async function database(): Promise<D1 | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { DATOS_D1?: D1 }).DATOS_D1 ?? null;
  } catch { return null; /* no Worker: nobody reads the copy either */ }
}

export type Aviso = { token: string | null } | null;
/**
 * BEFORE a change that may move somebody's number, and waited for: from here on the database answers those people. It never stops the change.
 * Noted also with `scope` off, so that it can be switched on at any moment.
 */
export async function avisarCambio(personas: readonly (string | null | undefined)[]): Promise<Aviso> {
  if (!on()) return null;
  const db = await database();
  if (!db) return null;
  const token = crypto.randomUUID(), quienes = [...new Set(personas.filter(Boolean).map((p) => p!.toLowerCase()))];
  try {
    await withPromiseTimeout(db.batch([
      db.prepare("insert into chat_unread_marks(person,token,at) select value,?2,?3 from json_each(?1)").bind(JSON.stringify(quienes), token, Date.now()),
      db.prepare(`delete from chat_unread_marks where at<${COPIED_AT}-?1`).bind(SURE_MS),
    ]), NOTE_MS, "unread: note timeout");
    return { token };
  } catch (error) {
    console.warn("[chat-unread] not noted", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return { token: null };
  }
}

/**
 * AFTER the change, without making anyone wait: copies it, and the note is no longer needed. Without `copiar` the note stays until the copy of the
 * minute has it, which costs nothing. If the note could not be written, it is always copied.
 * `guardado`: when Supabase had it, for a change that was already copied (writeArea). If the copy says so, only the note goes, without asking Supabase again.
 */
export async function cambioHecho(aviso: Aviso, copiar: boolean, guardado?: number): Promise<void> {
  if (!copiar && (!aviso || aviso.token)) return;
  if (guardado !== undefined && await yaCopiado(aviso, guardado)) return;
  if (!await refreshAreas("chat") || !aviso?.token) return;
  const db = await database();
  await db?.batch([db.prepare("delete from chat_unread_marks where token=?1").bind(aviso.token)]).catch(() => {});
}

/** Whether the copy of the chat began after this moment; then the note goes too, in the same trip. Any doubt: no. */
async function yaCopiado(aviso: Aviso, guardado: number): Promise<boolean> {
  if (process.env.CHAT_D1_SYNC !== "1") return true; /* there is no copy */
  const db = await database();
  if (!db) return true;
  try {
    const [r] = await withPromiseTimeout(db.batch([
      db.prepare(`select 1 x where ${COPIED_AT}>=?1`).bind(guardado),
      ...(aviso?.token ? [db.prepare(`delete from chat_unread_marks where token=?1 and ${COPIED_AT}>=?2`).bind(aviso.token, guardado)] : []),
    ]) as Promise<{ results: unknown[] }[]>, NOTE_MS, "unread: copy timeout");
    return !!r?.results.length;
  } catch { return false; }
}

/** After a card in a chat, whose note is of another function: copied soon, also if it could not be noted. Off: nothing, as always. */
export async function copiarCambio(): Promise<void> {
  if (on()) await refreshAreas("chat");
}
