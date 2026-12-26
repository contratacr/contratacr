import "server-only";
import { areaRead, queryArea } from "@/lib/data-d1";

// What a person saved, from its copy in D1 (docs/infra/favoritos-d1.md). Off unless FAVORITES_D1_SYNC and FAVORITES_D1_READ are 1.
// Every answer may be null: the caller then asks the database, as before. The copy has no permissions of its own: every query carries
// the owner, whom the caller took from the session after checking the account live. Only for showing.

type Row = Record<string, unknown>;
/** Without a limit the API of the database cuts by its own setting: a longer list is left to it. */
const MAX = 1000;

export const favoritosEnCopia = () => areaRead("favoritos");

/** `job:<id>`, `offer:<id>`, `project:<id>` and `pro:<id>`: up to `max` of each kind of table, for the save buttons. */
export async function clavesGuardadas(userId: string, max = 500): Promise<string[] | null> {
  const rows = await queryArea("favoritos", "claves", [
    { sql: "select item_type||':'||item_id k from saved_item_rows where user_id=?1 limit ?2", args: [userId, max] },
    { sql: "select 'pro:'||professional_id k from saved_professional_rows where client_id=?1 and professional_id is not null limit ?2", args: [userId, max] },
  ]);
  return rows && rows.flat().map((r) => String(r.k));
}

/** Which of these items this person has saved, as `type:id`. */
export async function cualesGuardados(userId: string, ids: readonly string[]): Promise<Set<string> | null> {
  const rows = await queryArea("favoritos", "cuales", [
    { sql: "select item_type||':'||item_id k from saved_item_rows where user_id=?1 and item_id in(select value from json_each(?2))", args: [userId, JSON.stringify(ids.map((id) => id.toLowerCase()))] },
  ]);
  return rows && new Set(rows[0]!.map((r) => String(r.k)));
}

/** Whether this person has saved this professional. */
export async function profesionalGuardado(userId: string, id: string): Promise<boolean | null> {
  const rows = await queryArea("favoritos", "profesional", [{ sql: "select 1 k from saved_professional_rows where client_id=?1 and professional_id=?2", args: [userId, id.toLowerCase()] }]);
  return rows && rows[0]!.length > 0;
}

async function lista(what: string, table: string, owner: string, columns: string[], userId: string): Promise<Row[] | null> {
  const rows = (await queryArea("favoritos", what, [
    { sql: `select ${columns},whole from ${table} where ${owner}=?1 order by created_at desc limit ${MAX + 1}`, args: [userId] },
  ]))?.[0];
  if (!rows) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables"); // not in every page: the layout loads this file
  // A card that was too long for the copy: the whole list from the database.
  return rows.length <= MAX && rows.every((r) => r.whole === 1) ? rows.map((r) => decodeRow(table, r, columns)) : null;
}
/** The lists of «Favoritos», newest first. */
export const itemsGuardados = (userId: string) => lista("items", "saved_item_rows", "user_id", ["id", "item_type", "item_id", "snapshot"], userId);
export const profesionalesGuardados = (userId: string) => lista("profesionales", "saved_professional_rows", "client_id", ["professional_id", "snapshot"], userId);
