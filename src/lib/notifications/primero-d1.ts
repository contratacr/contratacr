import type { AvisoConId } from "@/lib/notifications/avisar";
import { database, guarded, refreshCopies, refusedText, resting, sendNow, settleFirst } from "@/lib/data-d1/copy";
import { areaRead } from "@/lib/data-d1";
import { leading, recentCopy } from "@/lib/data-d1/first";
import { translate, type AreaAnswer, type Call } from "@/lib/data-d1/read";
import { sourceHost } from "@/lib/directory/d1/sync";
import { ONCE_NOTIFICATION_TYPES } from "@/lib/notifications/once-types";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { enlaceDePush } from "@/lib/push/cola-enlace";
import { envioDirecto } from "@/lib/push/cola-reglas";

// D1 saves the notices of a person first and Supabase receives them after (docs/infra/avisos-primero-d1.md). Loaded only with NOTICES_D1_WRITE on.
//  · Whose turn it is comes out of ONE condition (`manda`), looked at in the same transaction that reads or writes: the area leads and its copy
//    is complete and recent (first.ts), the person is chosen, active and not an administrator. Whoever has something still to send stays in D1.
//  · A notice is (person, id, hour). What SQL writes by itself arrives with the copy, and its later version is another key: neither covers the other.
//  · Every change can also be made in Supabase without harm: read only goes forward, and an id enters once. So when D1 is not the one, or
//    does not answer, the database is written as always, after what this person had pending.
const AREA = "avisos", ESPERA_MS = 2_500;
const pendiente = (p: string) => `exists(select 1 from pending_writes w where w.area='avisos' and w.owner=${p})`;
/** Chosen, active and not of the team. Its notices of the panel are never here: they are only for administrators (257). */
const elegida = (p: string) => `(exists(select 1 from account_states a where a.id=${p} and a.is_disabled=0 and a.role is not 'admin') and (${pendiente(p)} or case (select v from copy_state where area='avisos' and k='scope')`
  + ` when 'all' then not exists(select 1 from notice_people x where x.user_id=${p} and x.first=0) when 'chosen' then exists(select 1 from notice_people x where x.user_id=${p} and x.first=1) else 0 end))`;
const manda = (p: string, s: string, ahora: number) => `(${leading(AREA, ahora)("'avisos'", s)} and ${elegida(p)})`;
const origen = () => sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL);
const fallo = (que: string, e: unknown) => console.warn("[avisos-d1]", que, e instanceof Error ? e.message.slice(0, 160) : "failed");
/** Before the database is read or written: what this person had pending is there. False: it is still on its way. D1 not answering is not a reason to wait. */
const asentar = (persona: string) => withPromiseTimeout(settleFirst(AREA, persona, true), 2 * ESPERA_MS, "settle timeout").catch(() => false);

/** The answer to a read of the notices of `persona`; `null`: ask the database; `espera`: what this person did has not reached it yet. */
export async function leer(persona: string, calls: readonly Call[]): Promise<AreaAnswer | null | "espera"> {
  persona = persona.toLowerCase();
  let queda = false;
  const respuesta = await guarded(AREA, "first", async (db, o) => {
    const q = translate("notifications", calls);
    const [turno, filas] = await db.batch<Record<string, unknown>>([
      db.prepare(`select ${manda("?1", "?2", Date.now())} manda,${pendiente("?1")} queda`).bind(persona, o.source), db.prepare(q.sql).bind(...q.args)]);
    const { manda: es, queda: hay } = turno!.results[0]!;
    if (es && !o.apart) return q.answer(filas!.results);
    queda = !!hay;
    return null;
  });
  return respuesta ?? (queda && !await asentar(persona) ? "espera" : null);
}

/** Marks as read or deletes. True: it is in D1 and on its way. `base`: write in the database. `espera`: neither now. */
export async function cambiar(persona: string, que: "leer" | "borrar", cuales: { ids?: string[]; caso?: string }): Promise<true | "base" | "espera"> {
  const db = await database();
  if (!db || resting(AREA)) return "base";
  persona = persona.toLowerCase();
  const ahora = Date.now(), n = crypto.randomUUID(), turno = manda("?1", "?2", ahora);
  const suyos = `t.user_id=?1 and (?3 is null or t.id in(select value from json_each(?3))) and (?4 is null or (t.type='support_reply' and json_extract(t.data,'$.ticketId')=?4))${que === "leer" ? " and t.read=0" : ""} and ${turno}`;
  const valores = [persona, origen(), cuales.ids ? JSON.stringify(cuales.ids.map((id) => id.toLowerCase())) : null, cuales.caso ?? null] as const;
  try {
    const [antes] = await withPromiseTimeout(db.batch<Record<string, unknown>>([
      db.prepare(`select ${turno} manda,${pendiente("?1")} queda,(select count(distinct value) from json_each(?3)) pedidos,(select count(*) from notifications t where t.user_id=?1 and t.id in(select value from json_each(?3))) hay`).bind(valores[0], valores[1], valores[2]),
      // The note goes first, and the change only over what was noted.
      db.prepare(`insert into pending_writes(area,k,owner,n,at) select 'avisos',json_array('notifications',t.user_id,t.id,t.created_at),?1,?5,?6 from notifications t where ${suyos} on conflict(area,k) do update set n=excluded.n,next_at=0,tries=0`).bind(...valores, n, ahora),
      db.prepare(que === "leer" ? `update notifications as t set read=1,_h='' where ${suyos}` : `delete from notifications as t where ${suyos}`).bind(...valores),
    ]), ESPERA_MS, "write timeout");
    const { manda: es, queda, pedidos, hay } = antes!.results[0]!;
    if (es) {
      await sendNow(db, AREA, persona);
      // One that SQL wrote a moment ago is not here yet: the database changes it, after what was just saved, and the copy receives it.
      return Number(hay) >= Number(pedidos) ? true : await asentar(persona) ? "base" : "espera";
    }
    return !queda || await asentar(persona) ? "base" : "espera";
  } catch (e) { fallo("not saved", e); return "base"; }
}

/** Whose the push of what is saved now is (docs/infra/push-directo.md). `1`: of the object of each person, when the copy says that they have the app; `compare`: of the queue, as always, and D1
 * notes what it would have done; null, also without the queue in objects or its binding in this Worker: of the queue. */
async function modoDelPush(db: NonNullable<Awaited<ReturnType<typeof database>>>): Promise<"1" | "compare" | null> {
  if (process.env.PUSH_COLA_DO !== "1" || !areaRead("aparatos")) return null;
  try {
    const { results } = await withPromiseTimeout(db.prepare("select v from copy_state where area='avisos' and k='push'").all<{ v: string }>(), ESPERA_MS, "read timeout"), v = results[0]?.v;
    return v === "compare" || (v === "1" && await enlaceDePush()) ? v : null;
  } catch (e) { fallo("pushes left to the queue", e); return null; }
}
const callado = (data: AvisoConId["data"]) => ["true", "1", "yes", "on"].includes(String(data?.push_suppressed ?? "").toLowerCase());

/** Saves the new notices of whoever has theirs in D1. `resto`: those of everybody else, for the database. All or none of the first ones. */
export async function guardar(filas: AvisoConId[]): Promise<{ nuevos: AvisoConId[]; resto: AvisoConId[]; personas: string[] }> {
  const db = await database(), todas = { nuevos: [], resto: filas, personas: [] };
  // The database keeps the receipt of the ones that are given once in a life (236), and answers its own error to what it refuses.
  const aptas = filas.filter((f) => !(ONCE_NOTIFICATION_TYPES as readonly string[]).includes(f.type) && !refusedText(f));
  if (!db || !aptas.length || resting(AREA)) return todas;
  const modo = await modoDelPush(db);
  const ahora = Date.now(), n = crypto.randomUUID(), created_at = new Date(ahora).toISOString().replace(/\.?0*Z$/, "+00:00");
  const texto = JSON.stringify(aptas.map((f) => ({ ...f, ...(modo && !callado(f.data) ? { _p: envioDirecto() } : {}), id: f.id.toLowerCase(), user_id: f.user_id.toLowerCase(), created_at: f.created_at ?? created_at, _k: JSON.stringify([f.id.toLowerCase()]) })));
  const de = (c: string) => `json_extract(j.value,'$.${c}')`, nota = `json_array('notifications',${de("user_id")},${de("id")},${de("created_at")})`;
  // The mark of the note says whose the push is, in the same transaction: `push:<number>`, the object has it; `quiet:<number>`, there is no phone (923). Any other mark: the queue sends it.
  const push = de("_p"), telefono = `exists(select 1 from app_phone_accounts a where a.id=${de("user_id")})`;
  const sabe = (v: string, o: string) => `(${push} is not null and (select v from copy_state where area='avisos' and k='push')='${v}' and ${recentCopy("aparatos", o, ahora)})`;
  const marca = modo === "1" ? `case when ${sabe("1", "?2")} then case when ${telefono} then 'push:' else 'quiet:' end||${push} else ?3 end` : "?3";
  const mia = (m: string) => (modo === "1" ? `(w.n=${m} or w.n in('push:'||${push},'quiet:'||${push}))` : `w.n=${m}`);
  const deuda = (cual: string, tel: string, cuando: string) => `insert into push_dues(envio,aviso,persona,nacio,k,mode,phone,next_at) select ${push},${de("id")},${de("user_id")},?2,w.k,'${cual}',${tel},?2+${cuando} from json_each(?1) j join pending_writes w on w.area='avisos' and w.k=${nota} where `;
  try {
    const [quienes, , , entraron] = await withPromiseTimeout(db.batch<{ id: string }>([
      db.prepare(`select u.id from (select distinct ${de("user_id")} id from json_each(?1) j) u where ${manda("u.id", "?2", ahora)}`).bind(texto, origen()),
      db.prepare(`insert into pending_writes(area,k,owner,n,at) select 'avisos',${nota},${de("user_id")},${marca},?4 from json_each(?1) j where not exists(select 1 from notifications t where t._k=${de("_k")}) and ${manda(de("user_id"), "?2", ahora)} on conflict(area,k) do nothing`).bind(texto, origen(), n, ahora),
      db.prepare(`insert into notifications(_k,_h,_at,_seen,id,user_id,type,title,message,data,read,created_at) select ${de("_k")},'',0,(select cast(v as integer) from copy_state where area='avisos' and k='walk_run'),${["id", "user_id", "type", "title", "message"].map(de)},nullif(j.value->'$.data','null'),coalesce(${de("read")},0),${de("created_at")}`
        + ` from json_each(?1) j where exists(select 1 from pending_writes w where w.area='avisos' and w.k=${nota} and ${mia("?2")}) on conflict(_k) do nothing`).bind(texto, n),
      modo ? db.prepare(`select ${de("id")} id from json_each(?1) j join pending_writes w on w.area='avisos' and w.k=${nota} where ${mia("?2")}`).bind(texto, n)
        : db.prepare("select json_extract(k,'$[2]') id from pending_writes where area='avisos' and n=?1").bind(n),
      ...(modo === "1" ? [db.prepare(`${deuda("go", "1", "0")}w.n='push:'||${push}`).bind(texto, ahora)] : []),
      ...(modo === "compare" ? [db.prepare(`${deuda("compare", telefono, "120000")}w.n=?3 and ${sabe("compare", "?4")}`).bind(texto, ahora, n, origen())] : []),
    ]), ESPERA_MS, "write timeout");
    const suyas = new Set(quienes!.results.map((r) => r.id)), nuevas = new Set(entraron!.results.map((r) => r.id)), enD1 = new Set(aptas.filter((f) => suyas.has(f.user_id.toLowerCase())));
    if (nuevas.size) await sendNow(db, AREA, undefined, undefined, modo === "1" ? async () => (await import("@/lib/push/directo")).entregarDirectos(db) : undefined);
    const nuevos = [...enD1].filter((f) => nuevas.has(f.id.toLowerCase()));
    return { nuevos, resto: filas.filter((f) => !enD1.has(f)), personas: [...new Set(nuevos.map((f) => f.user_id))] };
  } catch (e) { fallo("new ones left to the database", e); return todas; }
}

/** The database wrote notices of these people by itself: if one of them has theirs in D1, they are copied now. Never throws. */
export async function traer(personas: readonly string[]): Promise<void> {
  try {
    const db = await database();
    if (!db || !personas.length) return;
    const { results } = await withPromiseTimeout(db.prepare(`select 1 x from json_each(?1) j where ${elegida("j.value")} limit 1`).bind(JSON.stringify(personas.map((p) => p.toLowerCase()))).all(), ESPERA_MS, "read timeout");
    if (results.length) await refreshCopies([AREA]);
  } catch (e) { fallo("left to the next minute", e); }
}
