import "server-only";
import { queryArea } from "@/lib/data-d1";

// Which of these professionals this person reaches in Mensajes, from the copies in D1 (docs/infra/alcance-d1.md). Off unless REACH_D1_SYNC, REACH_D1_READ
// and CHAT_D1_SYNC are 1 and `scope` is `all` in D1. Null: the caller asks the database, as always. The copy has no permissions of its own: `viewerId` is
// the person of the session, never what a request says. Only for the button that is shown, never to decide where something is sent.

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** `days`: how recent the last opening has to be. */
export async function reachFromCopy(viewerId: string, professionalIds: string[], days: number): Promise<Record<string, boolean> | null> {
  if (!professionalIds.length || ![viewerId, ...professionalIds].every((id) => UUID.test(id))) return null;
  // The copy knows the day and the database the hour: whoever is right on the limit is asked about there.
  const limit = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10), ids = JSON.stringify(professionalIds);
  const rows = await queryArea("alcance", "channel", [
    { sql: "select 1 from copy_state where area='alcance' and k='scope' and v='all'", args: [] },
    { sql: "select id,seen_on from app_reach where id in(select value from json_each(?1)) and seen_on>=?2", args: [ids, limit] },
    { sql: "select professional_id id from direct_conversations where client_id=?1 and status='blocked' and professional_id in(select value from json_each(?2))", args: [viewerId, ids] },
  ]);
  if (!rows?.[0]?.length || rows[1]!.some((row) => row.seen_on === limit)) return null;
  const inMessages = new Set([...rows[1]!, ...rows[2]!].map((row) => row.id));
  return Object.fromEntries(professionalIds.map((id) => [id, inMessages.has(id)]));
}
