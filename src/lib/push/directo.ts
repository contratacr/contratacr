import { alObjeto, enlaceDePush } from "@/lib/push/cola-enlace";
import { CADUCA_MS, EN_OBJETO } from "@/lib/push/cola-reglas";
import { database } from "@/lib/data-d1/copy";
import type { D1Database } from "@/lib/directory/d1/read";
import { createAdminClient } from "@/lib/supabase/admin";

// The pushes that D1 gives to the object of each person, without the queue of the database (docs/infra/push-directo.md). They are noted in `push_dues` in the same transaction as their notice
// (primero-d1.ts). First Supabase receives the notice, and closes its row of the queue as the object's (923); then the object receives the push; only then the note leaves. Repeating any of it is
// harmless: the object knows each push by its number, and before sending it asks whether it is really its own (cola.ts).
const POR_TANDA = 25, PRESUPUESTO_MS = 20_000, OTRA_VEZ_MS = 60_000;
/** Supabase already has the notice. */
const RECIBIDO = "not exists(select 1 from pending_writes w where w.area='avisos' and w.k=push_dues.k)";
type Deuda = { envio: string; aviso: string; persona: string; nacio: number; offered: number };

/** Gives what is due to the objects. How many. */
export async function entregarDirectos(db: D1Database, reloj: () => number = Date.now): Promise<number> {
  const inicio = reloj(), enlace = await enlaceDePush();
  let entregados = 0;
  while (reloj() - inicio < PRESUPUESTO_MS) {
    const ahora = reloj();
    // Taken for a minute: another run does not give them meanwhile, and it would change nothing. `offered` stays as it was when no object can be reached.
    const { results } = await db.prepare(`update push_dues set next_at=?2,offered=max(offered,?3) where envio in(select envio from push_dues where mode='go' and next_at<=?1 and ${RECIBIDO} order by nacio limit ${POR_TANDA}) returning envio,aviso,persona,nacio,offered`)
      .bind(ahora, ahora + OTRA_VEZ_MS, enlace ? 1 : 0).all<Deuda>();
    if (!results.length) break;
    const listas = enlace ? (await Promise.all(results.map(async (d) => {
      // Hours late it is no longer news (201).
      if (ahora - Number(d.nacio) >= CADUCA_MS) return [d.envio];
      const ofrecer = () => alObjeto(enlace, d.persona, (o) => o.ofrecer({ envio: d.envio, aviso: d.aviso, persona: d.persona, nacio: Number(d.nacio) }));
      try { await ofrecer().catch(ofrecer); await alObjeto(enlace, d.persona, (o) => o.confirmar(d.envio)); entregados += 1; return [d.envio]; }
      catch { return []; }
    }))).flat() : await devolver(results, ahora);
    if (listas.length) await db.prepare("delete from push_dues where envio in(select value from json_each(?1))").bind(JSON.stringify(listas)).run();
    if (results.length < POR_TANDA) break;
  }
  return entregados;
}

/** The queue in objects was turned off. What no object ever saw goes back to the queue of the database; what one may have is finished by it. `attempts`: the queue has not taken it yet, so asking twice does not send it twice. */
async function devolver(deudas: Deuda[], ahora: number): Promise<string[]> {
  const tarde = deudas.filter((d) => ahora - Number(d.nacio) >= CADUCA_MS).map((d) => d.envio), nunca = deudas.filter((d) => !d.offered && !tarde.includes(d.envio)).map((d) => d.envio);
  if (!nunca.length) return tarde;
  const hora = new Date(ahora).toISOString();
  const { error } = await createAdminClient().from("notification_push_outbox").update({ status: "pending", last_error: null, completed_at: null, available_at: hora, updated_at: hora })
    .in("id", nunca).eq("status", "delivered").eq("last_error", EN_OBJETO).eq("attempts", 0);
  if (error) { console.error("[push] not back in the queue yet", nunca.length); return tarde; }
  return [...tarde, ...nunca];
}

/** Comparing: the queue sent, and D1 only noted who had a phone. Some minutes later, whether both say the same. */
async function comparar(db: D1Database, ahora: number): Promise<void> {
  const { results } = await db.prepare(`select envio,aviso,phone from push_dues where mode='compare' and next_at<=?1 and ${RECIBIDO} order by next_at limit 100`).bind(ahora).all<{ envio: string; aviso: string; phone: number }>();
  if (!results.length) return;
  const { data, error } = await createAdminClient().rpc("push_compare", { p_notices: results.map((d) => d.aviso) });
  if (error || !Array.isArray(data)) { console.error("[push] not compared yet", results.length); return; }
  const alla = new Map((data as { id: string; queued: number; phone: boolean }[]).map((x) => [x.id, x])), cuentas: Record<string, number> = {};
  for (const d of results) {
    const x = alla.get(d.aviso), como = !x ? "gone" : x.queued !== 1 ? "other" : x.phone === (d.phone === 1) ? "same" : x.phone ? "only_db" : "only_d1";
    cuentas[como] = (cuentas[como] ?? 0) + 1;
  }
  await db.batch([
    ...Object.entries(cuentas).map(([como, n]) => db.prepare("insert into copy_state(area,k,v) values('avisos',?1,?2) on conflict(area,k) do update set v=cast(cast(copy_state.v as integer)+cast(excluded.v as integer) as text)").bind(`push_${como}`, String(n))),
    db.prepare("delete from push_dues where mode='compare' and envio in(select value from json_each(?1))").bind(JSON.stringify(results.map((d) => d.envio))),
  ]);
}

/** Every minute (cloudflare-worker.js), only when D1 has some. */
export async function atenderDirectos(ahora = Date.now()): Promise<number> {
  const db = await database();
  if (!db) return 0;
  await comparar(db, ahora);
  return entregarDirectos(db);
}
