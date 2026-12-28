import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshAreas, settleArea } from "@/lib/data-d1";
import { database, refusedText, saveFirst } from "@/lib/data-d1/copy";
import { arg, type Act } from "@/lib/data-d1/first";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { CIERRE, contarCierreEnEspera } from "./cerrar-primero";
import { contarEdicionEnEspera, EDICION } from "./editar-primero";
import { contarEleccion, contarPropuesta, sePuedeElegir, type PropuestaGuardada } from "./contar-propuesta";

// A proposal, and the choice of one, saved first in D1, and Supabase right after (docs/infra/solicitudes-d1.md, section 12). Loaded only with REQUESTS_D1_SYNC on.
//  · D1 takes it only when its recent copy says that it is clearly allowed. Anything else goes the usual way, where the database decides and the person
//    gets the usual answer.
//  · Supabase decides everything again when it receives it (855), with the request locked. Whoever sends or chooses waits for that.
//  · The others are told only once Supabase has it. What to tell is noted in D1 with it, so it is not lost if the request stops halfway or Supabase
//    does not answer: the job of every minute tells it (propuestas-minuto.ts).
//  · The queue is by request, not by person: choosing, publishing again and deleting wait for all the proposals of theirs (asentar…).
const AREA = "solicitudes", ESPERA_MS = 2_500, MINUTO = 60_000, TANDA = 10;

type Dicho = Pick<PropuestaGuardada, "mode" | "price" | "priceMax" | "startWhen" | "message" | "userId" | "proName" | "key">;
export type Envio = Dicho & { projectId: string; proId: string };
type Nota = Dicho & { updated: boolean };
type Fila = Record<string, unknown>;
/** A time as the copy keeps it. */
const momento = (ms: number) => new Date(ms).toISOString().replace(/\.?0*Z$/, "+00:00");

const PAR = `p.project_id=?1 and p.professional_id=${arg("pro")}`;
const CAMPOS = ["price", "price_max", "needs_visit", "start_when", "message"] as const;

function accion(e: Envio, ahora: number): Act {
  const que = [e.mode, e.price, e.priceMax, e.startWhen, e.message];
  // Another text is another action. Without the key of the page (one from before), each call is.
  const act = `${e.proId}:${e.key ?? crypto.randomUUID()}:${createHash("sha256").update(JSON.stringify(que)).digest("hex").slice(0, 32)}`;
  const nota: Omit<Nota, "updated"> = { mode: e.mode, price: e.price, priceMax: e.priceMax, startWhen: e.startWhen, message: e.message, userId: e.userId, proName: e.proName, key: e.key ?? crypto.randomUUID() };
  return {
    act, input: act, wait: true,
    args: { tell: act, id: crypto.randomUUID(), pro: e.proId, user: e.userId, price: e.price, price_max: e.priceMax, needs_visit: e.mode === "visit" ? 1 : 0, start_when: e.startWhen, message: e.message, at: momento(ahora), ms: ahora, next: ahora + MINUTO, data: nota },
    // Open, taking proposals, of somebody else, and for everybody or for this professional. One that was answered is not changed.
    when: `exists(select 1 from projects j where j.id=?1 and j.status='open' and j.contact_mode='proposals' and j.client_id<>${arg("user")} and (j.target_professional_id is null or j.target_professional_id=${arg("pro")})) and not exists(select 1 from proposals p where ${PAR} and (p.status<>'pending' or p.withdrawn_at is not null))${sinSancion(arg("user"), { tipo: "project", id: "?1" }, ahora)}`,
    keys: [`json_array('proposals',?1,${arg("pro")})`],
    steps: [
      // First what to tell: whether there was one already is seen before writing it.
      (done) => `insert into proposal_tells(id,project_id,professional_id,data,at,next) select ${arg("tell")},?1,${arg("pro")},json_set(${arg("data")},'$.updated',json(case when exists(select 1 from proposals p where ${PAR}) then 'true' else 'false' end)),${arg("ms")},${arg("next")} where ${done} on conflict(id) do nothing`,
      (done) => `update proposals as p set _h='',${CAMPOS.map((c) => `${c}=${arg(c)}`).join(",")} where ${PAR} and ${done}`,
      (done) => `insert into proposals(_k,_h,_at,_seen,id,project_id,professional_id,${CAMPOS.join(",")},status,created_at,withdrawn_at) select json_array(${arg("id")}),'',0,(select cast(v as integer) from copy_state where area='solicitudes' and k='walk_run'),${arg("id")},?1,${arg("pro")},${CAMPOS.map(arg).join(",")},'pending',${arg("at")},null where not exists(select 1 from proposals p where ${PAR}) and ${done}`,
    ],
    answer: `select json_object('id',p.id,'updated',p.id<>${arg("id")}) from proposals p where ${PAR}`,
  };
}

const igual = (f: Fila, d: Dicho) => f.price === d.price && f.price_max === d.priceMax && f.needs_visit === (d.mode === "visit" ? 1 : 0) && f.start_when === d.startWhen && f.message === d.message;
/** How the proposal of this professional is in D1, with its request; `espera`: Supabase does not have it yet. */
const COMO_ESTA = "select p.id,p.price,p.price_max,p.needs_visit,p.start_when,p.message,j.client_id,j.title,exists(select 1 from pending_writes w where w.area='solicitudes' and w.k=json_array('proposals',?1,?2)) espera from projects j left join proposals p on p.project_id=j.id and p.professional_id=?2 where j.id=?1";

/** Only with REQUESTS_D1_WRITE on (the route looks). Null: not by this way, and nothing was saved; the database decides. "espere": D1 did not confirm, and nothing else must be written. "rechazada": Supabase did
 * not take it; whoever asked may no longer be allowed, so everything is looked at again. */
export async function enviarPropuestaPrimero(admin: SupabaseClient, e: Envio): Promise<{ proposalId: string; clientId: string; updated: boolean; conversationId: string | null } | null | "espere" | "rechazada"> {
  if (refusedText(e)) return null;
  e = { ...e, projectId: e.projectId.toLowerCase(), proId: e.proId.toLowerCase(), userId: e.userId.toLowerCase() };
  const act = accion(e, Date.now()), r = await saveFirst(AREA, e.projectId, act);
  if (r === "failed") return "espere";
  if (r === "database" || !("value" in r)) return null;
  const { id, updated } = r.value as { id: string; updated: number };
  const db = (await database())!, hecho = { proposalId: id, clientId: "", updated: updated === 1, conversationId: null };
  let fila: Fila | undefined;
  try { [fila] = (await withPromiseTimeout(db.prepare(COMO_ESTA).bind(e.projectId, e.proId).all<Fila>(), ESPERA_MS, "read timeout")).results; }
  // It is saved and noted: the job of every minute goes on from here.
  catch { return hecho; }
  hecho.clientId = String(fila?.client_id ?? "");
  if (fila?.espera) return hecho;
  if (!fila?.id || !igual(fila, e)) {
    await db.prepare("delete from proposal_tells where id=?1").bind(act.act).run().catch(() => {});
    return "rechazada";
  }
  const { conversationId } = await contar(admin, { ...e, key: e.key ?? (act.args.data as Dicho).key }, fila, hecho.updated, async () => { await db.prepare("delete from proposal_tells where id=?1").bind(act.act).run(); });
  return { ...hecho, proposalId: String(fila.id), conversationId };
}

async function contar(admin: SupabaseClient, d: Envio, fila: Fila, updated: boolean, listo: () => Promise<void>) {
  const r = await contarPropuesta(admin, { ...d, proposalId: String(fila.id), clientId: String(fila.client_id), title: String(fila.title ?? ""), updated, cambio: "" }, true)
    .catch((error) => { console.error("[proposals] left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed"); return { conversationId: null, contada: false }; });
  // Told twice is told once: the card, the notice and the e-mail carry the same key.
  if (r.contada) await listo().catch(() => {});
  return r;
}

const ELECCION = "elegir:";
type Elegida = { projectId: string; proId: string; proposalId: string; cuando: string };

/** The client chooses, with the same rules as the usual way: their request, still open, and a proposal that waits. `puede`: the daily limit. Null: not by this way. "tope": beyond it. "no_disponible": whoever sent it is suspended or closed their account. */
export async function elegirPrimero(admin: SupabaseClient, { proposalId, userId, puede }: { proposalId: string; userId: string; puede: (projectId: string) => Promise<boolean> }): Promise<{ projectId: string; proId: string; conversationId: string | null; whatsappHref: string | null } | null | "espere" | "tope" | "no_disponible"> {
  proposalId = proposalId.toLowerCase(); userId = userId.toLowerCase();
  const db = await database();
  if (!db) return null;
  // Only to know which request it is and as it was seen; whether it is allowed is looked at again when it is saved.
  const visto = await withPromiseTimeout(db.prepare("select j.id,j.client_id,j.status,j.updated_at,p.professional_id,p.status suya from proposals p join projects j on j.id=p.project_id where p._k=json_array(?1)").bind(proposalId).all<Record<string, string>>(), ESPERA_MS, "read timeout").then((r) => r.results[0], () => undefined);
  if (visto?.client_id !== userId || visto.status !== "open" || visto.suya !== "pending") return null;
  // Neither suspended nor closed: asked to the database, that knows it now. If it does not answer, the usual way decides.
  const disponible = await sePuedeElegir(admin, visto.professional_id!);
  if (disponible === null) return null;
  if (!disponible) return "no_disponible";
  if (!(await puede(visto.id!))) return "tope";
  const projectId = visto.id!, proId = visto.professional_id!, ahora = Date.now(), cuando = momento(ahora);
  // Published again, it is another request: it has another hour.
  const act = `${ELECCION}${proposalId}:${visto.updated_at}`, MIA = `j.id=?1 and j.client_id=${arg("user")} and j.status='open' and j.updated_at is ${arg("visto")}`;
  const r = await saveFirst(AREA, projectId, {
    act, input: act, wait: true, args: { tell: act.toLowerCase(), user: userId, visto: visto.updated_at, proposal: proposalId, pro: proId, at: cuando, ms: ahora, next: ahora + MINUTO, data: { proposalId, cuando } },
    // With a proposal still on its way to Supabase, the usual way waits for it.
    when: `exists(select 1 from projects j where ${MIA}) and exists(select 1 from proposals p where p._k=json_array(${arg("proposal")}) and p.project_id=?1 and p.status='pending' and p.withdrawn_at is null) and not exists(select 1 from pending_writes w where w.owner=?1 and w.area='solicitudes')${sinSancion(arg("user"), { tipo: "project", id: "?1" }, ahora)}`,
    keys: ["json_array('projects',?1)"],
    steps: [
      (done) => `insert into proposal_tells(id,project_id,professional_id,data,at,next) select ${arg("tell")},?1,${arg("pro")},${arg("data")},${arg("ms")},${arg("next")} where ${done} on conflict(id) do nothing`,
      // Only the request: which proposals were waiting for an answer, Supabase knows, and they come back with it.
      (done) => `update projects as j set _h='',status='in_progress',accepted_professional_id=${arg("pro")},updated_at=${arg("at")} where j.id=?1 and ${done}`,
    ],
    answer: `select json_object('cuando',j.updated_at) from projects j where j.id=?1`,
  });
  if (r === "failed") return "espere";
  if (r === "database" || !("value" in r)) return null;
  const quitar = async () => { await db.prepare("delete from proposal_tells where id=?1").bind(act.toLowerCase()).run(); };
  const hecho = await contarLaEleccion(admin, db, { projectId, proId, proposalId, cuando: (r.value as { cuando: string }).cuando }, quitar);
  return hecho === "no" ? null : { projectId, proId, conversationId: hecho?.conversationId ?? null, whatsappHref: hecho?.whatsappHref ?? null };
}

/** Null: Supabase does not have it yet, or it could not be told now; the job of every minute goes on. "no": Supabase did not take it. */
async function contarLaEleccion(admin: SupabaseClient, db: NonNullable<Awaited<ReturnType<typeof database>>>, e: Elegida, quitar: () => Promise<void>, /** Nobody waits for the answer any more. False: it could not be told now. */ decirQueNo?: () => Promise<boolean>) {
  const ver = async () => (await withPromiseTimeout(db.prepare("select j.status,j.accepted_professional_id pro,j.client_id,j.title,exists(select 1 from pending_writes w where w.area='solicitudes' and w.k=json_array('projects',?1)) espera,(select json_group_array(p.professional_id) from proposals p where p.project_id=?1 and p.professional_id<>j.accepted_professional_id and p.withdrawn_at is null) otros from projects j where j.id=?1").bind(e.projectId).all<Fila>(), ESPERA_MS, "read timeout")).results[0];
  const suya = (f?: Fila) => f?.status === "in_progress" && f.pro === e.proId;
  try {
    let fila = await ver();
    if (fila?.espera) return null;
    if (!suya(fila)) {
      if (decirQueNo && !await decirQueNo()) return null;
      await quitar();
      return "no" as const;
    }
    // It leaves the board now, and whoever else Supabase had waiting is told too.
    await refreshAreas("tableros", AREA);
    fila = await ver() ?? fila;
    const r = await contarEleccion(admin, { ...e, clientId: String(fila!.client_id), title: String(fila!.title ?? ""), otros: JSON.parse(String(fila!.otros)) as string[] });
    if (r.contada) await quitar();
    return r;
  } catch (error) {
    console.error("[proposals] left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

type Apuntada = { id: string; project_id: string; professional_id: string; data: string; at: number };
/** It was said to be sent, and Supabase does not have it as it was sent: whoever sent it hears it. What the database has is asked there. False: not now. */
async function decirSinPropuesta(admin: SupabaseClient, t: Apuntada, d: Nota): Promise<boolean> {
  const [{ data, error }, { data: solicitud, error: otro }] = await Promise.all([
    admin.from("proposals").select("price,price_max,needs_visit,start_when,message,status,updated_at").eq("project_id", t.project_id).eq("professional_id", t.professional_id).maybeSingle(),
    admin.from("projects").select("title").eq("id", t.project_id).maybeSingle()]);
  if (error || otro) return false;
  if (data) {
    // There after all: the copy has not seen it yet.
    if (igual({ ...data, needs_visit: data.needs_visit ? 1 : 0 }, d)) return false;
    // They sent another one later, which is the one that counts.
    if (data.status === "pending" && Date.parse(String(data.updated_at)) > t.at) return true;
  }
  return avisarNoSeGuardo(admin, { que: data ? "cambio_propuesta" : "propuesta", llave: `propuesta:${t.id}`, userId: d.userId, nombre: (solicitud?.title as string | undefined) || null, link: solicitud ? `/solicitudes/${t.project_id}` : "/solicitudes", data: { project_id: t.project_id } });
}

/** The same for a choice, to the client of the request, while it is still open. */
async function decirSinElegir(admin: SupabaseClient, t: Apuntada): Promise<boolean> {
  const { data, error } = await admin.from("projects").select("client_id,status,title,accepted_professional_id").eq("id", t.project_id).maybeSingle();
  if (error || data?.status === "in_progress" && data.accepted_professional_id === t.professional_id) return false;
  if (data?.status !== "open") return true;
  return avisarNoSeGuardo(admin, { que: "eleccion", llave: `${t.id}:${t.at}`, userId: String(data.client_id), nombre: (data.title as string | null) || null, link: `/solicitudes/${t.project_id}`, data: { project_id: t.project_id } });
}

/** What was saved and could not be told in its own request (propuestas-minuto.ts). How many were told. */
export async function contarPropuestasEnEspera(admin: SupabaseClient, ahora = Date.now()): Promise<number> {
  const db = await database();
  if (!db) return 0;
  let contadas = 0;
  const { results } = await db.prepare("select id,project_id,professional_id,data,at from proposal_tells where next<=?1 order by at limit ?2").bind(ahora, TANDA).all<Apuntada>();
  for (const t of results) {
    const quitar = async () => { await db.prepare("delete from proposal_tells where id=?1").bind(t.id).run(); };
    // Taken by one at a time, and tried again later each time, up to half an hour.
    const mia = await db.prepare("update proposal_tells set tries=tries+1,next=?2+min(1800000,60000*(1<<min(tries,5))) where id=?1 and next<=?2").bind(t.id, ahora).run() as { meta?: { changes?: number } };
    if (!mia.meta?.changes || !await settleArea(AREA, [t.project_id])) continue;
    if (t.id.startsWith(EDICION)) {
      if (await contarEdicionEnEspera(admin, t)) await quitar();
      continue;
    }
    if (t.id.startsWith(CIERRE)) {
      if (await contarCierreEnEspera(admin, db, t)) contadas++;
      continue;
    }
    if (t.id.startsWith(ELECCION)) {
      const r = await contarLaEleccion(admin, db, { ...(JSON.parse(t.data) as Pick<Elegida, "proposalId" | "cuando">), projectId: t.project_id, proId: t.professional_id }, quitar, () => decirSinElegir(admin, t));
      if (r !== "no" && r?.contada) contadas++;
      continue;
    }
    const [fila] = (await db.prepare(COMO_ESTA).bind(t.project_id, t.professional_id).all<Fila>()).results, d = JSON.parse(t.data) as Nota;
    // Refused, changed again since then, or of somebody who left: nobody else is told.
    if (!fila?.id || !igual(fila, d)) {
      if (await decirSinPropuesta(admin, t, d)) await quitar();
      continue;
    }
    if ((await contar(admin, { ...d, projectId: t.project_id, proId: t.professional_id }, fila, d.updated, quitar)).contada) contadas++;
  }
  return contadas;
}

/** Before a proposal is read to choose it: what waits in D1 for its request is in the database already. False: it could not be sent, or it is not known. */
export async function asentarLasDeEstaSolicitud(proposalId: string): Promise<boolean> {
  const db = await database();
  if (!db) return true;
  try {
    const { results: [suya] } = await withPromiseTimeout(db.prepare("select p.project_id id from proposals p where p._k=json_array(?1) and exists(select 1 from pending_writes w where w.owner=p.project_id and w.area='solicitudes')").bind(proposalId.toLowerCase()).all<{ id: string }>(), ESPERA_MS, "read timeout");
    return !suya || await settleArea(AREA, [suya.id]);
  } catch (error) {
    // As settleFirst (data-d1/copy.ts): D1 may have something, unless it was never the first.
    console.warn("[proposals] pending ones not read", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return !process.env.REQUESTS_D1_WRITE;
  }
}
