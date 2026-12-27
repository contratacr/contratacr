import type { SupabaseClient } from "@supabase/supabase-js";
import { areaWrite } from "@/lib/data-d1";
import { AREAS, LED, type Area } from "@/lib/data-d1/tables";
import type { Forgotten } from "@/lib/data-d1/first";

/**
 * An account that is deleted (process.ts): the rows that `buscar` names leave D1 and what D1 still had to send, so that nothing comes back
 * later (docs/infra/escrituras-d1.md). Returns the same step for after the deletion, for what was saved meanwhile. Nothing while the copy
 * is off or D1 has never been first. Throws only if D1 is the one that knows and does not answer.
 */
export async function olvidarEnD1(area: Area, buscar: () => Promise<Forgotten>): Promise<() => Promise<void>> {
  const nada = async () => {};
  if (process.env[AREAS[area].sync] !== "1") return nada;
  let known: Forgotten | undefined;
  const ids = async () => (known ??= await buscar());
  const { forgetFirst } = await import("@/lib/data-d1/copy");
  const olvidar = () => forgetFirst(area, ids).catch((error) => {
    if (areaWrite(area)) throw error;
    console.warn("[account-deletion] rows in D1", area, error instanceof Error ? error.message : error);
    return false;
  });
  return await olvidar() ? async () => { await olvidar().catch((error) => console.error("[account-deletion] rows in D1", area, error instanceof Error ? error.message : error)); } : nada;
}

/** An account that is deleted: whom it contacted, and what others contacted of its profile (see olvidarEnD1). */
export const olvidarContactos = (db: SupabaseClient, userId: string) => olvidarEnD1("seguimientos", async () => {
  const { data, error } = await db.from("professionals").select("id").eq("profile_id", userId);
  if (error) throw new Error(error.message);
  return [
    { table: "contact_followup_rows", column: "client_id", values: [userId] },
    { table: "contact_followup_rows", column: "professional_id", values: (data as { id: string }[]).map((row) => row.id) },
  ];
});

/** Its votes, its reactions and its reviews, also those that had not reached the database, and what was left to tell of them. Those on the reviews of its profile leave with them.
 * The review of a place that Supabase keeps without its text comes back in that way with the copy. */
export async function olvidarVotos(userId: string): Promise<() => Promise<void>> {
  const otraVez = await olvidarEnD1("votos", async () => [
    { table: "pro_review_votes", column: "voter_id", values: [userId] },
    { table: "review_reactions", column: "user_id", values: [userId] },
    { table: "dir_review_helpful_votes", column: "voter_id", values: [userId] },
    { table: "dir_reviews", column: "author_id", values: [userId] },
    { table: "pro_review_states", column: "client_id", values: [userId] },
  ]);
  // What it wrote stays a day in what it did (first.ts): not after this.
  const quien = userId.toLowerCase(), dicho = await olvidarHechos("votos", [["delete from first_actions where area='votos' and owner=?1", quien], ["delete from review_tells where owner=?1", quien], ["delete from refused_votes where owner=?1", quien]]);
  return async () => { await otraVez(); await dicho(); };
}

/** Its notices, also those that had not reached the database. */
export const olvidarAvisos = (userId: string) => olvidarEnD1("avisos", async () => [{ table: "notifications", column: "user_id", values: [userId] }]);

/** A step now and again after the deletion, as olvidarEnD1: what a person did (`first_actions`, a day) and what they were still to read. Each statement apart: one table may not be there yet. */
async function olvidarHechos(area: Area, sentencias: readonly (readonly [sql: string, valor: string])[], antes?: () => Promise<void>): Promise<() => Promise<void>> {
  if (process.env[AREAS[area].sync] !== "1") return async () => {};
  const borrar = async () => {
    const d1 = await (await import("@/lib/data-d1/copy")).database();
    for (const [sql, valor] of d1 ? sentencias : []) await d1!.prepare(sql).bind(valor).run().catch((error) => {
      if (/no such (table|column)/i.test(String(error))) return;
      if (areaWrite(area)) throw error;
      console.warn("[account-deletion] what it did in D1", area, error instanceof Error ? error.message : error);
    });
  };
  await antes?.();
  await borrar();
  return () => borrar().catch((error) => console.error("[account-deletion] what it did in D1", area, error instanceof Error ? error.message : error));
}

/** Its lists of businesses, also those that D1 had not sent, with what was in them and what it did in them. */
export async function olvidarListas(userId: string): Promise<() => Promise<void>> {
  const filas = await olvidarEnD1("guardados", async () => [
    { table: "dir_saved_list_items", column: "list_id", values: [userId], of: ["dir_saved_lists", "owner_id"] },
    { table: "dir_saved_lists", column: "owner_id", values: [userId] },
  ]);
  const hechos = await olvidarHechos("guardados", [["delete from first_actions where area='guardados' and owner=?1", userId.toLowerCase()], ["delete from refused_votes where kind='list' and owner=?1", userId.toLowerCase()]]);
  return async () => { await filas(); await hechos(); };
}

/** What it changed of the businesses it manages (docs/infra/lo-del-dueno-primero-d1.md, section 6). What belongs to the business stays: it reaches the database first, while the person still may; then
 * who did it leaves D1. What cannot be sent now stops the deletion, which is tried again, as with the rest. */
export async function olvidarNegocios(userId: string): Promise<() => Promise<void>> {
  const pasos: (() => Promise<void>)[] = [];
  for (const area of DEL_NEGOCIO) pasos.push(await olvidarCambios(area, userId));
  return async () => { for (const paso of pasos) await paso(); };
}
/** The queues of what whoever manages a business writes: by business, with the person in what they did. */
const DEL_NEGOCIO = (Object.keys(LED) as Area[]).filter((area) => LED[area]!.told);
const olvidarCambios = (area: Area, userId: string) => olvidarHechos(area, [
  [`delete from first_actions where area='${area}' and input->>'$.actor'=?1`, userId.toLowerCase()],
  ["delete from refused_changes where actor=?1", userId.toLowerCase()],
], async () => {
  const [d1, { settleArea }] = [await (await import("@/lib/data-d1/copy")).database(), await import("@/lib/data-d1")];
  const places = await d1?.prepare("select distinct w.owner from pending_writes w,json_each(w.acts) i join first_actions x on x.area=w.area and x.owner=w.owner and x.id=i.value where w.area=?2 and x.input->>'$.actor'=?1").bind(userId.toLowerCase(), area).all<{ owner: string }>()
    .then((r) => r.results.map((row) => row.owner), (error) => { if (areaWrite(area) && !/no such (table|column)/i.test(String(error))) throw error; return []; }) ?? [];
  if (places.length && !(await settleArea(area, places))) throw new Error("business changes not sent yet");
});

/** Its requests with the proposals of others, and the proposals it sent. What somebody still had to be told leaves D1 with the next minute, when there is
 * nothing to tell (propuesta-primero.ts). */
export async function olvidarPropuestas(db: SupabaseClient, userId: string): Promise<() => Promise<void>> {
  let pros: string[] = [];
  const filas = await olvidarEnD1("solicitudes", async () => {
    const { data, error } = await db.from("professionals").select("id").eq("profile_id", userId);
    if (error) throw new Error(error.message);
    pros = (data as { id: string }[]).map((row) => row.id);
    return [
      { table: "proposals", column: "project_id", values: [userId], of: ["projects", "client_id"] },
      { table: "proposals", column: "professional_id", values: pros },
      { table: "projects", column: "client_id", values: [userId] },
    ];
  });
  // What it sent is kept by its profile (propuesta-primero.ts).
  const hechos = pros.length ? await olvidarHechos("solicitudes", [["delete from first_actions where area='solicitudes' and substr(id,1,36) in(select value from json_each(?1))", JSON.stringify(pros)]]) : async () => {};
  return async () => { await filas(); await hechos(); };
}

/** The applications it sent, and those to its jobs. What names their documents leaves D1 with the next minute, with any file that was still there (postular-primero.ts). */
export async function olvidarPostulaciones(db: SupabaseClient, userId: string): Promise<() => Promise<void>> {
  const otraVez = await olvidarEnD1("empleos", async () => {
    const [pros, employers] = await Promise.all([db.from("professionals").select("id").eq("profile_id", userId), db.from("employer_profiles").select("id").eq("profile_id", userId)]);
    const error = pros.error ?? employers.error;
    if (error) throw new Error(error.message);
    const ids = (rows: unknown) => (rows as { id: string }[]).map((row) => row.id);
    return [
      { table: "job_applications", column: "job_id", values: ids(pros.data), of: ["job_posts", "employer_id"] },
      { table: "job_applications", column: "job_id", values: ids(employers.data), of: ["job_posts", "employer_profile_id"] },
      { table: "job_applications", column: "applicant_id", values: [userId] },
      { table: "job_posts", column: "employer_id", values: ids(pros.data) },
      { table: "job_posts", column: "employer_profile_id", values: ids(employers.data) },
    ];
  });
  if (process.env.JOBS_D1_SYNC !== "1") return otraVez;
  return async () => {
    await otraVez();
    // One that had been tried several times would wait up to half an hour more.
    const d1 = await (await import("@/lib/data-d1/copy")).database();
    await d1?.prepare("update application_tells set next=0 where applicant_id=?1 or json_extract(data,'$.owner')=?1").bind(userId.toLowerCase()).run()
      .catch((error) => console.warn("[account-deletion] what was left to tell", error instanceof Error ? error.message : error));
  };
}

/** How its quotes and its support cases were, also what had not reached the database. */
export const olvidarEstados = (userId: string) => olvidarEnD1("estados", async () => [
  { table: "quote_states", column: "maker_id", values: [userId] },
  { table: "quote_states", column: "client_id", values: [userId] },
  { table: "case_states", column: "user_id", values: [userId] },
]);
