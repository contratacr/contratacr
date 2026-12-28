import { areaRead, queryArea } from "@/lib/data-d1";
import { lectorConCopia } from "@/lib/notifications/copia";
import type { createAdminClient } from "@/lib/supabase/admin";

// Reading direct messages from the copy in D1 (docs/infra/chat-d1.md). Off unless CHAT_D1_SYNC and CHAT_D1_READ are 1, and
// only when the browser says that nothing changed lately (copy=1, copia-cliente.ts). Everything is written in Supabase.
// The copy has no permissions of its own: every query below carries the person, and the route checks the conversation live.
// Server only. Null always means: ask the database, as before.

type Db = ReturnType<typeof createAdminClient>;
type Row = Record<string, unknown>;

export const copiaPedida = (params: URLSearchParams) => areaRead("chat") && params.get("copia") === "1";

/** With the copy on: the answer that refuses a closed account or a missing second factor, or null to go on. */
export async function cuentaQueNoLee(req: Request): Promise<Response | null> {
  if (!areaRead("chat")) return null;
  const lector = await lectorConCopia(req, true);
  return lector instanceof Response ? lector : null;
}

async function rows(table: string, what: string, sql: string, args: readonly unknown[]): Promise<Row[] | null> {
  const found = await queryArea("chat", what, [{ sql, args }]);
  if (!found) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables");
  return found[0]!.map((row) => decodeRow(table, row));
}

const mine = (column: "archived" | "deleted", state: "is null" | "is not null") =>
  `((client_id=?1 and client_${column}_at ${state}) or (professional_profile_id=?1 and professional_${column}_at ${state}))`;

/** The list of GET /api/direct-chat, open or archived, with the professional of each conversation asked live. */
export async function bandejaDeLaCopia(db: Db, userId: string, archived: boolean): Promise<Row[] | null> {
  const conversations = await rows("direct_conversations", "list",
    `select * from direct_conversations where (client_id=?1 or professional_profile_id=?1) and status<>'blocked'
     and ${mine("archived", archived ? "is not null" : "is null")} and ${mine("deleted", "is null")}
     order by last_message_at desc nulls last, created_at desc limit 50`, [userId]);
  if (!conversations) return null;
  const ids = [...new Set(conversations.map((c) => c.professional_id as string))];
  const { data, error } = ids.length
    ? await db.from("professionals").select("id, slug, business_name, public_business_name_only, whatsapp, is_banned, profiles(full_name, avatar_url, is_disabled)").in("id", ids)
    : { data: [], error: null };
  if (error) return null;
  const professionals = new Map((data ?? []).map((p) => [p.id as string, p]));
  return conversations.map((c) => ({ ...c, professionals: professionals.get(c.professional_id as string) ?? null }));
}

/** What a person is given of a message: never who hid it, nor where a voice note is. */
export const COLUMNS = ["id", "conversation_id", "sender_id", "body", "attachment_urls", "read_at", "delivered_at", "created_at", "edited_at", "deleted_at", "reply_to_id", "card", "message_type", "voice_duration_ms"];
const LONG = 1000;

/**
 * The messages of a conversation that the route already read live and allowed. Only when the answer would be the same as that of
 * the database and nothing would have to be marked: nothing unread, the newest message is the one the conversation names, and
 * no mark is pending on either side (a copy that is behind must not take back a tick the person already saw). `marksRead`:
 * whether this person sends read receipts; `seesRead`: whether they see those of the other one.
 */
export async function hiloDeLaCopia(conversation: Row, userId: string, marksRead: boolean, seesRead: boolean): Promise<Row[] | null> {
  const unread = conversation.client_id === userId ? conversation.client_unread_count : conversation.professional_unread_count;
  if (Number(unread ?? 0) !== 0 || !conversation.last_message_at) return null;
  const messages = await rows("direct_messages", "thread", `select * from direct_messages where conversation_id=?1 order by created_at limit ${LONG + 1}`, [conversation.id]);
  if (!messages || messages.length > LONG || messages.at(-1)?.created_at !== conversation.last_message_at) return null;
  if (messages.some((m) => !m.delivered_at || (!m.read_at && (m.sender_id === userId ? seesRead : marksRead)))) return null;
  return messages
    .filter((m) => !((m.hidden_for as string[] | null) ?? []).includes(userId))
    .map((m) => Object.fromEntries(COLUMNS.map((column) => [column, m[column]])));
}
