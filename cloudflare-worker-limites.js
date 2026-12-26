import { DurableObject } from "cloudflare:workers";

// Rate limit Worker (docs/pro/rate-limits.md, "Durable Objects"): one Durable Object per limited key, with the same fixed
// window as the SQL function app_rate_limit_take. It is its own Worker so that the main, Pro and aux Workers share the same
// counters and never carry a Durable Object migration (their versions can always be rolled back). No public URL: only the
// LIMITES binding reaches it. It receives the HMAC of the key, never an IP, a user id or a token.
const VENTANA = "v";
/** How long after the window ends the object erases itself; someone who comes back sooner reuses the same alarm slot. */
const GRACIA_MS = 60_000;
const entero = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export class LimiteDeUso extends DurableObject {
  /** Everything up to the write is synchronous, so parallel calls are counted one by one. A denied call is not counted. */
  async take(limit, windowMs) {
    if (!entero(limit, 1, 100_000) || !entero(windowMs, 1_000, 86_400_000)) throw new Error("Invalid rate limit");
    const { kv } = this.ctx.storage;
    const ahora = Date.now();
    const ventana = kv.get(VENTANA);
    if (ventana && ahora <= ventana.fin) {
      if (ventana.usos >= limit) return { allowed: false, waitMs: ventana.fin - ahora };
      kv.put(VENTANA, { usos: ventana.usos + 1, fin: ventana.fin });
      return { allowed: true, waitMs: 0 };
    }
    // On disk, not only in memory: an idle object leaves memory in seconds, long before a 10 minute or 1 day window ends.
    kv.put(VENTANA, { usos: 1, fin: ahora + windowMs });
    await this.ctx.storage.setAlarm(ahora + windowMs + GRACIA_MS);
    return { allowed: true, waitMs: 0 };
  }

  /** An object with empty storage stops existing: nothing is left of a key that is no longer used. */
  async alarm() {
    const ventana = this.ctx.storage.kv.get(VENTANA);
    if (ventana && Date.now() <= ventana.fin) await this.ctx.storage.setAlarm(ventana.fin + GRACIA_MS);
    else await this.ctx.storage.deleteAll();
  }
}

// Visit and click counters (docs/infra/contadores-do.md): one object per place page and per listing, with the same rule as the
// database (once per device, metric and Costa Rica day; the device's HMAC is erased after three days) and every day's total
// for as long as the database keeps it. It lives here so that no other Worker carries a Durable Object migration.
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const METRICA = /^[a-z]{1,20}$/;
const VISITANTE = /^[0-9a-f]{64}$/;
const DIA_MS = 86_400_000;
/** Costa Rica is UTC-6 all year. */
const diaCR = (ms) => new Date(ms - 6 * 3_600_000).toISOString().slice(0, 10);

export class ContadorDeFicha extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.preparada = false;
  }

  /** Made on the first write: an object that is only asked never takes space. */
  tablas(crear) {
    const { sql } = this.ctx.storage;
    if (this.preparada) return sql;
    if (!crear && !sql.exec("select 1 from sqlite_master where name = 'dia'").toArray().length) return null;
    sql.exec("create table if not exists dia(day text, metric text, count integer not null, primary key(day, metric)) without rowid");
    sql.exec("create table if not exists visto(day text, metric text, visitor text, primary key(day, metric, visitor)) without rowid");
    this.preparada = true;
    return sql;
  }

  /** Synchronous up to the alarm: parallel visits are counted one by one. `total`: the day's count of this metric. */
  async count(day, metric, visitor) {
    if (!DIA.test(day) || !METRICA.test(metric) || !VISITANTE.test(visitor)) throw new Error("Invalid visit");
    const sql = this.tablas(true);
    const counted = sql.exec("insert or ignore into visto(day, metric, visitor) values(?, ?, ?)", day, metric, visitor).rowsWritten > 0;
    if (counted) sql.exec("insert into dia(day, metric, count) values(?, ?, 1) on conflict(day, metric) do update set count = count + 1", day, metric);
    const total = sql.exec("select count from dia where day = ? and metric = ?", day, metric).toArray()[0]?.count ?? 0;
    if (counted && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + DIA_MS);
    return { counted, total };
  }

  daily(from, to) {
    return this.tablas(false)?.exec("select day, metric, count from dia where day >= ? and day <= ? order by day, metric", from, to).toArray() ?? [];
  }

  /** History and corrections from the database: replaces, never adds. */
  set(rows) {
    const sql = this.tablas(true);
    for (const { day, metric, count } of rows) {
      if (!DIA.test(day) || !METRICA.test(metric) || !Number.isInteger(count) || count < 0) throw new Error("Invalid total");
      sql.exec("insert into dia(day, metric, count) values(?, ?, ?) on conflict(day, metric) do update set count = excluded.count", day, metric, count);
    }
  }

  /** The place or listing no longer exists in the database. */
  async erase() {
    this.preparada = false;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** The device keys last three days, as in the database. */
  async alarm() {
    const sql = this.tablas(false);
    if (!sql) return;
    sql.exec("delete from visto where day < ?", diaCR(Date.now() - 3 * DIA_MS));
    if (sql.exec("select 1 from visto limit 1").toArray().length) await this.ctx.storage.setAlarm(Date.now() + DIA_MS);
  }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
