import type { SupabaseClient } from "@supabase/supabase-js";
import { areaRead } from "@/lib/data-d1";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// Sanctions, for what D1 saves first (docs/infra/sanciones-d1.md): the only file that looks at their copy. Off unless SANCTIONS_D1_SYNC and SANCTIONS_D1_READ are 1,
// and `scope` in D1 is `all`.
//  · D1 only ever says "clearly free". Anything else (a sanction, one that ended a moment ago, a copy that is old or incomplete, D1 with doubts) goes the usual way,
//    where the database decides and gives the usual answer. So nobody learns from here that somebody has a sanction, or why.
//  · It is part of the same transaction that saves, not a question before it: there is no gap between looking and saving.
//  · Before a sanction changes, `marcarSancion` leaves a mark: from then on the database decides about that person or content, whether the copy knows it yet or not.

/** The copy is not believed when it is older: the longest that a sanction given outside of the site can go unseen. */
export const EDAD_MS = 3 * 60_000;
/** How long a mark lasts. Above EDAD_MS plus what the change takes. */
export const MARCA_MS = 10 * 60_000;
const ESPERA_MS = 1_500;
type Tipo = "project" | "job" | "offer" | "review" | "professional" | "account";

/** For the `when` of an action (first.ts): a condition that is true only for a person, and what they touch, clearly without a sanction. Empty while this is off. The arguments
 * are pieces of SQL, already with their own parameters. */
export function sinSancion(persona: string, contenido?: { tipo: Exclude<Tipo, "account" | "professional">; id: string }, ahora = Date.now()): string {
  if (!areaRead("sanciones")) return "";
  // As sourceHost (directory/d1/sync.ts), which writes it in the copy.
  const host = /^https?:\/\/([\w.-]+)/.exec(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")?.[1];
  if (!host) return " and 0";
  const cosa = contenido ? ` and not exists(select 1 from held_content h where h.kind='${contenido.tipo}' and h.id=${contenido.id})` : "";
  return ` and (select count(*) from copy_state c where c.area='sanciones' and((c.k='schema' and c.v='1') or (c.k='source' and c.v='${host}') or (c.k='complete' and c.v='1') or (c.k='hold' and c.v='0') or (c.k='scope' and c.v='all') or (c.k='fresh_at' and cast(c.v as integer)>=${ahora - EDAD_MS})))=6
   and not exists(select 1 from sanctioned_accounts s where s.id=${persona} and (s.banned=1 or coalesce(unixepoch(s.until),9e15)>=${Math.floor(ahora / 1000) - 60}))${cosa}
   and not exists(select 1 from sanction_stops x where x.id in(${[persona, ...(contenido ? [contenido.id] : [])].join()}) and x.until>${ahora})`;
}

/** BEFORE a sanction is given, changed or taken away. True: marked, or nobody looks at the copy. False: D1 did not confirm it, or it is not known whose the profile is;
 * the sanction must not be saved as if it were already seen everywhere, and whoever moderates tries again. */
export async function marcarSancion(db: Pick<SupabaseClient, "from">, tipo: Tipo, id: string): Promise<boolean> {
  if (process.env.SANCTIONS_D1_SYNC !== "1" && process.env.SANCTIONS_D1_READ !== "1") return true;
  const ids = [id];
  if (tipo === "professional") {
    const { data, error } = await db.from("professionals").select("profile_id").eq("id", id).maybeSingle();
    if (error) return false;
    if (data?.profile_id) ids.push(String(data.profile_id));
  }
  return dejarMarca("sanction_stops", ids.map((x) => x.toLowerCase()));
}

/** Also for the files that are held back (archivos-copia.ts). */
export async function dejarMarca(tabla: "sanction_stops" | "held_file_stops", ids: string[]): Promise<boolean> {
  const d1 = await (await import("@/lib/data-d1/copy")).database();
  if (!d1) return true;
  for (let i = 0; i < 3; i++) {
    try {
      const ahora = Date.now();
      await withPromiseTimeout(d1.batch([
        ...ids.map((x) => d1.prepare(`insert into ${tabla}(id,until) values(?1,?2) on conflict(id) do update set until=max(until,excluded.until)`).bind(x, ahora + MARCA_MS)),
        d1.prepare(`delete from ${tabla} where until<?1`).bind(ahora),
      ]), ESPERA_MS, "write timeout");
      return true;
    } catch (error) {
      // Without its migration (0042, 0054) nobody can read the copy either, and the database decides.
      if (error instanceof Error && /no such table/i.test(error.message)) return true;
      console.error("[sanciones-d1] not marked", tabla, error instanceof Error ? error.message.slice(0, 160) : "failed");
    }
  }
  return false;
}
