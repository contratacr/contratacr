import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshAreas } from "@/lib/data-d1";
import { database, saveFirst } from "@/lib/data-d1/copy";
import { arg } from "@/lib/data-d1/first";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { contarCierre } from "./contar-cierre";

// A client closes or archives their own request, saved first in D1, and Supabase right after (docs/infra/publicaciones-primero-d1.md, section 7). The same way as choosing
// a proposal (propuesta-primero.ts): D1 takes only what is clearly allowed, Supabase decides it again (900), and whoever waited hears it once Supabase has it. Neither
// publishes anything, so when D1 does not confirm, the usual way goes on: doing it twice leaves the same.
const AREA = "solicitudes", ESPERA_MS = 2_500, MINUTO = 60_000;
/** In `proposal_tells`, what is of a closed request. */
export const CIERRE = "cerrar:";
type Fila = Record<string, unknown>;
type Db = NonNullable<Awaited<ReturnType<typeof database>>>;
export type Cerrada = { title: string; status: string };
/** `avisa`: whether whoever waits is told. `owner`, `de`, `dicho`: who closed it, how it was before, and when they were told that it was closed; an older note has none of the four. */
type Nota = { title: string; revision: string; avisa?: boolean; owner?: string; de?: string; dicho?: number };

const momento = (ms: number) => new Date(ms).toISOString().replace(/\.?0*Z$/, "+00:00");
const una = async (db: Db, sql: string, ...values: unknown[]) => (await withPromiseTimeout(db.prepare(sql).bind(...values).all<Fila>(), ESPERA_MS, "read timeout")).results[0];
const COMO_ESTA = `select j.status,j.title,j.updated_at,j.client_id,coalesce(j.archived_by_client,0) archivada,exists(select 1 from pending_writes w where w.area='${AREA}' and w.k=json_array('projects',j.id)) espera,
  (select json_group_array(x.id) from (select p.professional_id id from proposals p where p.project_id=j.id and p.status in('pending','accepted') union select j.target_professional_id where j.target_professional_id is not null) x) esperan from projects j where j._k=json_array(?1)`;

/** Null: not by this way; the usual way decides and answers. `puede`: whether whoever waits may be told again today. */
export async function cerrarPrimero(admin: SupabaseClient, { id, userId, que, puede }: { id: string; userId: string; que: "cerrar" | "archivar"; puede: () => Promise<boolean> }): Promise<Cerrada | null> {
  id = id.toLowerCase(); userId = userId.toLowerCase();
  const db = await database();
  if (!db) return null;
  try {
    // Only to know how it was seen; whether it is allowed is looked at again when it is saved.
    const vista = await una(db, COMO_ESTA, id);
    if (vista?.client_id !== userId || !(que === "cerrar" ? ["open", "in_progress"].includes(String(vista.status)) : vista.status === "cancelled" && !vista.archivada)) return null;
    const cierra = que === "cerrar", ahora = Date.now(), revision = String(vista.updated_at ?? ""), act = `${cierra ? CIERRE : "archivar:"}${id}:${revision}`, title = String(vista.title ?? "");
    const avisa = cierra && (vista.esperan === "[]" || await puede());
    const nota: Nota = { title, revision, avisa, owner: userId, de: String(vista.status), dicho: ahora };
    const r = await saveFirst(AREA, id, {
      act, input: act, wait: true,
      args: { tell: act.toLowerCase(), user: userId, visto: vista.updated_at ?? null, de: vista.status, at: momento(ahora), ms: ahora, next: ahora + MINUTO, data: nota },
      // With something else of this request on its way to Supabase, this waits for it, by the usual way: one note says one thing.
      when: `exists(select 1 from projects j where j.id=?1 and j.client_id=${arg("user")} and j.status=${arg("de")} and j.updated_at is ${arg("visto")}) and not exists(select 1 from pending_writes w where w.owner=?1 and w.area='${AREA}')${sinSancion(arg("user"), { tipo: "project", id: "?1" }, ahora)}`,
      keys: ["json_array('projects',?1)"],
      steps: [
        ...(cierra ? [(done: string) => `insert into proposal_tells(id,project_id,professional_id,data,at,next) select ${arg("tell")},?1,'',${arg("data")},${arg("ms")},${arg("next")} where ${done} on conflict(id) do nothing`] : []),
        (done) => `update projects as j set _h='',${cierra ? `status='cancelled',updated_at=${arg("at")}` : "archived_by_client=1"} where j.id=?1 and ${done}`,
      ],
      answer: "1",
    });
    if (typeof r === "string" || !("value" in r)) return null;
    const hecha = { title, status: String(vista.status) };
    if (!cierra) {
      const queda = await una(db, COMO_ESTA, id).catch(() => null);
      return queda === null || queda?.archivada ? hecha : null;
    }
    return await contarElCierre(admin, db, { ...nota, id }, act.toLowerCase(), false) === "no" ? null : hecha;
  } catch (error) {
    console.warn("[projects] not closed first in D1", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

/** It was said to be closed, and it is not: whoever closed it hears it, if it is still as it was. What the database has is asked there. False: not now. */
async function decirQueNo(admin: SupabaseClient, c: Nota & { id: string }, nota: string): Promise<boolean> {
  if (!c.owner) return true;
  const { data, error } = await admin.from("projects").select("client_id,status").eq("id", c.id).maybeSingle();
  // Closed there after all: the copy has not seen it yet.
  if (error || data?.status === "cancelled") return false;
  if (data?.client_id !== c.owner || data.status !== c.de) return true;
  return avisarNoSeGuardo(admin, { que: "solicitud", llave: `${nota}:${c.dicho}`, userId: c.owner, nombre: c.title || null, link: `/solicitudes/${c.id}`, data: { project_id: c.id } });
}

/** `despues`: nobody waits for this answer any more. Null: Supabase does not have it yet, or it could not be told now; the job of every minute goes on. "no": it is not closed. */
async function contarElCierre(admin: SupabaseClient, db: Db, c: Nota & { id: string }, nota: string, despues: boolean): Promise<"si" | "no" | null> {
  const quitar = async () => { await db.prepare("delete from proposal_tells where id=?1").bind(nota).run(); };
  try {
    let fila = await una(db, COMO_ESTA, c.id);
    if (fila?.espera) return null;
    if (fila?.status !== "cancelled") {
      if (despues && !await decirQueNo(admin, c, nota)) return null;
      await quitar();
      return "no";
    }
    // It leaves the board now, and whoever else Supabase had waiting is told too.
    await refreshAreas("tableros", AREA);
    if (c.avisa === false) { await quitar(); return "si"; }
    fila = await una(db, COMO_ESTA, c.id) ?? fila;
    // Whether they may be told was asked before closing it.
    if (!await contarCierre(admin, c, JSON.parse(String(fila.esperan)) as string[], async () => true)) return null;
    await quitar();
    return "si";
  } catch (error) {
    console.error("[projects] closing left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

/** A note of `proposal_tells` that this file left. True: it was told. */
export async function contarCierreEnEspera(admin: SupabaseClient, db: Db, t: { id: string; project_id: string; data: string }): Promise<boolean> {
  return await contarElCierre(admin, db, { ...(JSON.parse(t.data) as Nota), id: t.project_id }, t.id, true) === "si";
}

/** It is being published again by the person: nobody has to hear about the closing, or the choice, before it. */
export async function olvidarCierre(id: string): Promise<void> {
  if (!process.env.REQUESTS_D1_WRITE) return;
  try {
    const db = await database();
    if (db) await withPromiseTimeout(db.prepare("delete from proposal_tells where project_id=?1 and (id like ?2 or id like 'elegir:%')").bind(id.toLowerCase(), `${CIERRE}%`).run(), ESPERA_MS, "write timeout");
  } catch (error) { console.warn("[projects] note of a closing not removed", error instanceof Error ? error.message.slice(0, 160) : "failed"); }
}
