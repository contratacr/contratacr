import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { areaWrite, refreshAreas } from "@/lib/data-d1";
import { database, saveFirst } from "@/lib/data-d1/copy";
import { arg } from "@/lib/data-d1/first";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { contarCierreDeEmpleo } from "./aviso-de-cierre";

// Whoever published a job pauses or closes it, saved first in D1, and Supabase right after (docs/infra/publicaciones-primero-d1.md, section 7). The same way as a request
// (projects/cerrar-primero.ts). It only takes the job out of sight, so when D1 does not confirm, the usual way goes on.
const AREA = "empleos", ESPERA_MS = 2_500, MINUTO = 60_000;
/** In `application_tells`, in the place of whoever applied: the job was closed. */
export const CIERRE = "cerrar";
type Fila = Record<string, unknown>;
type Db = NonNullable<Awaited<ReturnType<typeof database>>>;
type Nota = { title: string; revision: string; /** Whoever published it: an account that is deleted (olvidar.ts). */ owner: string; /** What they asked for, whether whoever applied is told, how it was before, and when they were told that it was done; an older note, of a closing, has none of the four. */ estado?: string; avisa?: boolean; de?: string; dicho?: number };

const una = async (db: Db, sql: string, ...values: unknown[]) => (await withPromiseTimeout(db.prepare(sql).bind(...values).all<Fila>(), ESPERA_MS, "read timeout")).results[0];
const COMO_ESTA = `select j.status,j.title,j.updated_at,j.employer_id,j.employer_profile_id,exists(select 1 from pending_writes w where w.area='${AREA}' and w.k=json_array('job_posts',j.id)) espera,
  (select json_group_array(json_object('id',a.id,'applicant_id',a.applicant_id,'status',a.status)) from job_applications a where a.job_id=j.id) postularon from job_posts j where j._k=json_array(?1)`;

/** True: done. False: not by this way; the usual way decides and answers. `cuenta`: whether this session may write now. `puede`: whether whoever applied may be told again today. */
export async function cerrarEmpleoPrimero(admin: SupabaseClient, { jobId, userId, estado, cuenta, puede }: { jobId: string; userId: string; estado: "paused" | "closed"; cuenta: () => Promise<boolean>; puede: () => Promise<boolean> }): Promise<boolean> {
  if (!areaWrite(AREA)) return false;
  jobId = jobId.toLowerCase(); userId = userId.toLowerCase();
  const db = await database();
  if (!db) return false;
  try {
    // Only to know how it was seen; whether it is allowed is looked at again when it is saved.
    const vista = await una(db, COMO_ESTA, jobId);
    if (!vista || !(vista.status === "published" || vista.status === "paused" && estado === "closed")) return false;
    const [table, id] = vista.employer_id ? ["professionals", vista.employer_id] : ["employer_profiles", vista.employer_profile_id];
    const [{ data, error }, activa] = await Promise.all([admin.from(table as string).select("profile_id").eq("id", id as string).maybeSingle(), cuenta()]);
    if (error || !activa || (data as { profile_id?: string | null } | null)?.profile_id !== userId) return false;
    const ahora = Date.now(), revision = String(vista.updated_at ?? ""), act = `${estado}:${revision}:${vista.status}`;
    const avisa = estado === "closed" && vista.status === "published" && (vista.postularon === "[]" || await puede());
    const nota: Nota = { title: String(vista.title ?? ""), revision, owner: userId, estado, avisa, de: String(vista.status), dicho: ahora };
    const r = await saveFirst(AREA, jobId, {
      act, input: act, wait: true,
      args: { user: userId, visto: vista.updated_at ?? null, de: vista.status, a: estado, pro: vista.employer_id, cliente: vista.employer_profile_id, act, tell: CIERRE, ms: ahora, next: ahora + MINUTO, data: nota },
      // With an application on its way to Supabase, or another change of this job, it waits for it by the usual way.
      when: `exists(select 1 from job_posts j where j.id=?1 and j.status=${arg("de")} and j.updated_at is ${arg("visto")} and j.employer_id is ${arg("pro")} and j.employer_profile_id is ${arg("cliente")}) and not exists(select 1 from pending_writes w where w.owner=?1 and w.area='${AREA}')${sinSancion(arg("user"), { tipo: "job", id: "?1" }, ahora)}`,
      keys: ["json_array('job_posts',?1)"],
      steps: [
        (done) => `insert into application_tells(job_id,applicant_id,application_id,data,at,next) select ?1,${arg("tell")},${arg("act")},${arg("data")},${arg("ms")},${arg("next")} where ${done} on conflict(job_id,applicant_id) do update set application_id=excluded.application_id,data=excluded.data,at=excluded.at,next=excluded.next,tries=0`,
        (done) => `update job_posts as j set _h='',status=${arg("a")} where j.id=?1 and ${done}`,
      ],
      answer: "1",
    });
    if (typeof r === "string" || !("value" in r)) return false;
    return await contar(admin, db, jobId, nota, act, false) !== "no";
  } catch (error) {
    console.warn("[jobs/posts] not closed first in D1", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return false;
  }
}

/** It was said to be done, and it is not: whoever published it hears it, if it is still as it was. What the database has is asked there. False: not now. */
async function decirQueNo(admin: SupabaseClient, jobId: string, nota: Nota, act: string): Promise<boolean> {
  if (!nota.de) return true;
  const { data, error } = await admin.from("job_posts").select("status").eq("id", jobId).maybeSingle();
  // So there after all: the copy has not seen it yet.
  if (error || data?.status === nota.estado) return false;
  if (data?.status !== nota.de) return true;
  return avisarNoSeGuardo(admin, { que: "empleo", llave: `${jobId}:${act}:${nota.dicho}`, userId: nota.owner, nombre: nota.title || null, link: `/empleos/mis-empleos?job=${jobId}`, data: { job_id: jobId } });
}

/** `despues`: nobody waits for this answer any more. Null: Supabase does not have it yet, or it could not be told now; the job of every minute goes on. "no": it is not so. */
async function contar(admin: SupabaseClient, db: Db, jobId: string, nota: Nota, act: string, despues: boolean): Promise<"si" | "no" | null> {
  const quitar = async () => { await db.prepare("delete from application_tells where job_id=?1 and applicant_id=?2 and application_id=?3").bind(jobId, CIERRE, act).run(); };
  try {
    let fila = await una(db, COMO_ESTA, jobId);
    if (fila?.espera) return null;
    if (fila?.status !== (nota.estado ?? "closed")) {
      if (despues && !await decirQueNo(admin, jobId, nota, act)) return null;
      await quitar();
      return "no";
    }
    // It leaves the board now, and whoever applied by the usual way a moment ago is told too.
    await refreshAreas("tableros", AREA);
    if (nota.avisa === false) { await quitar(); return "si"; }
    fila = await una(db, COMO_ESTA, jobId) ?? fila;
    // Whether they may be told was asked before closing it.
    if (!await contarCierreDeEmpleo(admin, jobId, nota, JSON.parse(String(fila.postularon)), async () => true)) return null;
    await quitar();
    return "si";
  } catch (error) {
    console.error("[jobs/posts] closing left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

/** What this file left in `application_tells`. True: it was told. */
export const contarCierreEnEspera = async (admin: SupabaseClient, db: Db, t: { job_id: string; application_id: string; data: string }): Promise<boolean> => await contar(admin, db, t.job_id, JSON.parse(t.data) as Nota, t.application_id, true) === "si";

/** The person is leaving it as `estado`: nobody has to hear about something else that they asked before. */
export async function olvidarCierreDeEmpleo(jobId: string, estado: string): Promise<void> {
  if (!process.env.JOBS_D1_WRITE) return;
  try {
    const db = await database();
    if (db) await withPromiseTimeout(db.prepare("delete from application_tells where job_id=?1 and applicant_id=?2 and coalesce(json_extract(data,'$.estado'),'closed')<>?3").bind(jobId.toLowerCase(), CIERRE, estado).run(), ESPERA_MS, "write timeout");
  } catch (error) { console.warn("[jobs/posts] note of a closing not removed", error instanceof Error ? error.message.slice(0, 160) : "failed"); }
}
