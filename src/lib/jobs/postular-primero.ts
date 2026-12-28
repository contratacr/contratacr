import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { areaWrite, settleArea } from "@/lib/data-d1";
import { database, saveFirst } from "@/lib/data-d1/copy";
import { arg, type Act } from "@/lib/data-d1/first";
import { fileBucket } from "@/lib/files";
import { CV_BUCKET } from "@/lib/cv/file-validation";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { crTodayISO } from "@/lib/time-cr";
import type { createAdminClient } from "@/lib/supabase/admin";
import { CIERRE, contarCierreEnEspera } from "./cerrar-primero";
import { contarPostulacion } from "./contar-postulacion";
import type { RespuestaFiltro } from "./postulacion";
import { autorNoDisponible } from "@/lib/jobs/empleador";

// An application to a job, saved first in D1, and Supabase right after (docs/infra/empleos-d1.md, section 11). The same way as the proposals (projects/propuesta-primero.ts).
//  · D1 takes it only when its recent copy says that it is clearly allowed. Anything else goes the usual way, with the usual answer.
//  · The résumé and the letter are never in D1: `application_tells`, which no page reads, only names them, and leaves when all is done. Supabase takes their content
//    from the documents of the same person when it receives the application (858), and decides everything again.
//  · Whoever publishes knows of it only once Supabase has it. What is left to tell is told by the job of every minute.
//  · The queue is by job: closing or editing one, and answering an application, wait for what is on its way (asentar…).
const AREA = "empleos", ESPERA_MS = 2_500, MINUTO = 60_000, TANDA = 10,/** About six hours. */ INTENTOS = 16;

type Admin = ReturnType<typeof createAdminClient>;
type Fila = Record<string, unknown>;
/** Where the documents are, as the columns of the application name them. Never what they say. */
export type Papeles = Partial<Record<"cv_source" | "cv_document_id" | "cv_file_path" | "cv_file_mime" | "letter_source" | "letter_document_id" | "letter_file_path" | "letter_file_mime", string>>;
const NOMBRES = ["cv_source", "cv_document_id", "cv_file_path", "cv_file_mime", "letter_source", "letter_document_id", "letter_file_path", "letter_file_mime"] as const;
export type EmpleoVisto = { id: string; title: string; preguntas: unknown; /** As D1 keeps them. */ crudas: string | null; owner: string; pro: string | null };
type Dicho = { owner: string; pro: string | null; title: string; cv: string; letter: string | null; en: boolean };
export type Envio = Dicho & { applicationId: string; userId: string; empleo: EmpleoVisto; note: string | null; answers: RespuestaFiltro[]; papeles: Papeles };

const momento = (ms: number) => new Date(ms).toISOString().replace(/\.?0*Z$/, "+00:00");
const leer = async (sql: string, ...values: unknown[]) => (await withPromiseTimeout((await database())!.prepare(sql).bind(...values).all<Fila>(), ESPERA_MS, "read timeout")).results;
const ABIERTO = (hoy: string) => `j.status='published' and (j.application_deadline is null or j.application_deadline>=${hoy})`;

/** The job that somebody is about to apply to, from D1, with who published it, of this moment. Null: not by this way. */
export async function empleoParaPostularse(admin: SupabaseClient, jobId: string, userId: string): Promise<EmpleoVisto | null> {
  if (!areaWrite(AREA) || !(await database())) return null;
  try {
    const [j] = await leer(`select j.id,j.title,j.screening_questions,j.employer_id,j.employer_profile_id from job_posts j where j._k=json_array(?1) and ${ABIERTO("?3")}
      and not exists(select 1 from job_applications a where a.job_id=?1 and a.applicant_id=?2)`, jobId.toLowerCase(), userId.toLowerCase(), crTodayISO());
    if (!j) return null;
    const [table, id] = j.employer_id ? ["professionals", j.employer_id] : ["employer_profiles", j.employer_profile_id];
    const { data, error } = await admin.from(table as string).select(j.employer_id ? "profile_id, is_banned, profiles(is_disabled)" : "profile_id, profiles(is_disabled)").eq("id", id as string).maybeSingle();
    const owner = (data as { profile_id?: string | null } | null)?.profile_id;
    if (error || !owner || owner === userId || autorNoDisponible({ professionals: data })) return null;
    const crudas = (j.screening_questions ?? null) as string | null;
    return { id: String(j.id), title: String(j.title ?? ""), preguntas: crudas === null ? null : JSON.parse(crudas), crudas, owner, pro: (j.employer_id as string | null) ?? null };
  } catch (error) {
    console.warn("[jobs/applications] job not read in D1", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

function accion(e: Envio, ahora: number): Act {
  const PAR = `a.job_id=?1 and a.applicant_id=${arg("user")}`;
  const papers = Object.fromEntries(NOMBRES.flatMap((n) => (e.papeles[n] ? [[n, e.papeles[n]]] : [])));
  const dicho: Dicho = { owner: e.owner, pro: e.pro, title: e.title, cv: e.cv, letter: e.letter, en: e.en };
  return {
    // Each call is another application: that there is only one for each person is in the condition.
    act: e.applicationId, input: e.applicationId, wait: true,
    args: { id: e.applicationId, user: e.userId, hoy: crTodayISO(), preguntas: e.empleo.crudas, note: e.note, answers: e.answers, cv_source: e.papeles.cv_source, letter_source: e.papeles.letter_source ?? "none", at: momento(ahora), ms: ahora, next: ahora + MINUTO, data: { ...dicho, papers } },
    when: `exists(select 1 from job_posts j where j._k=json_array(?1) and ${ABIERTO(arg("hoy"))} and j.screening_questions is ${arg("preguntas")}) and not exists(select 1 from job_applications a where ${PAR})${sinSancion(arg("user"), { tipo: "job", id: "?1" }, ahora)}`,
    keys: [`json_array('job_applications',?1,${arg("user")})`],
    steps: [
      (done) => `insert into application_tells(job_id,applicant_id,application_id,data,at,next) select ?1,${arg("user")},${arg("id")},${arg("data")},${arg("ms")},${arg("next")} where ${done} on conflict(job_id,applicant_id) do update set application_id=excluded.application_id,data=excluded.data,at=excluded.at,next=excluded.next,tries=0`,
      (done) => `insert into job_applications(_k,_h,_at,_seen,id,job_id,applicant_id,status,created_at,note,answers,cv_source,letter_source,conversation_id) select json_array(${arg("id")}),'',0,(select cast(v as integer) from copy_state where area='${AREA}' and k='walk_run'),${arg("id")},?1,${arg("user")},'submitted',${arg("at")},${arg("note")},${arg("answers")},${arg("cv_source")},${arg("letter_source")},null where ${done}`,
    ],
    answer: `select json_object('id',a.id) from job_applications a where ${PAR}`,
  };
}

const COMO_ESTA = `select a.id,a.status,a.note,a.answers,a.conversation_id,exists(select 1 from pending_writes w where w.area='${AREA}' and w.k=json_array('job_applications',?1,?2)) espera from (select 1) o left join job_applications a on a.job_id=?1 and a.applicant_id=?2`;
const quitar = async (jobId: string, userId: string, applicationId: string) => { await (await database())!.prepare("delete from application_tells where job_id=?1 and applicant_id=?2 and application_id=?3").bind(jobId, userId, applicationId).run(); };

/** Null: not by this way, and nothing is left saved; the database decides. "espere": D1 did not confirm, and nothing else may be written nor its files deleted: it may be saved. */
export async function postularPrimero(admin: Admin, e: Envio): Promise<{ conversationId: string | null } | null | "espere"> {
  e = { ...e, userId: e.userId.toLowerCase() };
  const jobId = e.empleo.id, r = await saveFirst(AREA, jobId, accion(e, Date.now()));
  if (r === "failed") return "espere";
  if (r === "database" || !("value" in r)) return null;
  let fila: Fila | undefined;
  // It is saved and noted: the job of every minute goes on from here.
  try { [fila] = await leer(COMO_ESTA, jobId, e.userId); } catch { return { conversationId: null }; }
  if (fila?.espera) return { conversationId: null };
  // Supabase did not take it, or this person had another one there: the usual way says so.
  if (fila?.id !== e.applicationId) { await quitar(jobId, e.userId, e.applicationId).catch(() => {}); return null; }
  return { conversationId: (await contar(admin, { ...e, jobId }, false)).conversationId };
}

async function contar(admin: Admin, e: Dicho & { applicationId: string; jobId: string; userId: string; note: string | null; answers: RespuestaFiltro[] }, otraVez: boolean) {
  const r = await contarPostulacion(admin, e, otraVez).catch((error) => { console.error("[jobs/applications] left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed"); return { conversationId: null, contada: false }; });
  if (r.contada) await quitar(e.jobId, e.userId, e.applicationId).catch(() => {});
  return r;
}

/** It was said to be sent, and Supabase does not have it: whoever applied hears it, unless they have another one there. False: not now. */
async function decirSinPostular(admin: Admin, t: { job_id: string; applicant_id: string; application_id: string }, title: string): Promise<boolean> {
  const { data, error } = await admin.from("job_applications").select("id").eq("job_id", t.job_id).eq("applicant_id", t.applicant_id).maybeSingle();
  if (error) return false;
  if (data) return true;
  return avisarNoSeGuardo(admin, { que: "postulacion", llave: `postulacion:${t.application_id}`, userId: t.applicant_id, nombre: title || null, link: `/empleos/${t.job_id}`, data: { job_id: t.job_id } });
}

/** What was saved and could not be finished in its own request (projects/propuestas-minuto.ts). How many were told. */
export async function contarPostulacionesEnEspera(admin: Admin, ahora = Date.now()): Promise<number> {
  const db = await database();
  if (!db) return 0;
  let contadas = 0;
  type Nota = { job_id: string; applicant_id: string; application_id: string; data: string; tries: number };
  const { results } = await db.prepare("select job_id,applicant_id,application_id,data,tries from application_tells where next<=?1 order by at limit ?2").bind(ahora, TANDA).all<Nota>();
  for (const t of results) {
    // Taken by one at a time, and tried again later each time, up to half an hour.
    const mia = await db.prepare("update application_tells set tries=tries+1,next=?3+min(1800000,60000*(1<<min(tries,5))) where job_id=?1 and applicant_id=?2 and application_id=?4 and next<=?3").bind(t.job_id, t.applicant_id, ahora, t.application_id).run() as { meta?: { changes?: number } };
    if (!mia.meta?.changes || !await settleArea(AREA, [t.job_id])) continue;
    if (t.applicant_id === CIERRE) {
      if (await contarCierreEnEspera(admin, db, t)) contadas++;
      continue;
    }
    const fila = (await leer(COMO_ESTA, t.job_id, t.applicant_id))[0]!, { papers, ...dicho } = JSON.parse(t.data) as Dicho & { papers: Papeles };
    if (fila.id !== t.application_id) {
      // Refused: what was uploaded for it goes too. Only when the database says that it does not have it: D1 may be the one that forgot.
      const { data, error } = await admin.from("job_applications").select("id").eq("id", t.application_id).maybeSingle();
      if (error) continue;
      const files = [papers.cv_file_path, papers.letter_file_path].filter((x): x is string => !!x);
      if (!data && !await decirSinPostular(admin, t, dicho.title)) continue;
      if (!data && files.length) await fileBucket(admin, CV_BUCKET).remove(files);
      await quitar(t.job_id, t.applicant_id, t.application_id);
      continue;
    }
    // Withdrawn meanwhile, or tried for hours: there is nothing more to tell.
    if (fila.status === "withdrawn" || fila.conversation_id || t.tries >= INTENTOS) { await quitar(t.job_id, t.applicant_id, t.application_id); continue; }
    const r = await contar(admin, { ...dicho, applicationId: t.application_id, jobId: t.job_id, userId: t.applicant_id, note: fila.note as string | null, answers: JSON.parse(String(fila.answers ?? "[]")) as RespuestaFiltro[] }, true);
    if (r.contada) contadas++;
  }
  return contadas;
}

/** Before the database is asked, or changes something these depend on: what waits in D1 is there already. False: it could not be sent, or it is not known. */
async function asentar(columna: "applicant_id" | "application_id", id: string): Promise<boolean> {
  if (!(await database())) return true;
  try {
    const suyas = await leer(`select distinct x.job_id id from application_tells x where x.${columna}=?1 and exists(select 1 from pending_writes w where w.area='${AREA}' and w.owner=x.job_id)`, id.toLowerCase());
    return !suyas.length || await settleArea(AREA, suyas.map((s) => String(s.id)));
  } catch (error) {
    if (error instanceof Error && /no such table/i.test(error.message)) return true;
    console.warn("[jobs/applications] pending ones not read", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return false;
  }
}
/** One application, for whoever answers or withdraws it. */
export const asentarPostulacion = (applicationId: string) => asentar("application_id", applicationId);
/** Those of a person: before it changes a résumé or a letter that one of them names, or sees which ones it sent. */
export const asentarPostulacionesDe = (userId: string) => asentar("applicant_id", userId);
/** Those of a job, before it is edited, closed or deleted. */
export const asentarPostulacionesDelEmpleo = (jobId: string) => settleArea(AREA, [jobId]);
