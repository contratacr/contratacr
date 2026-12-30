// A Supabase of these tests for the trip, the mirror and what the engine asks there: PGlite with the tables that each test says and the real migrations of the door, behind the few words of its API that
// are used. Not a test.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { enSql } from "./_api.mjs";

export const migracion = (f) => readFileSync(`supabase/migrations/${f}`, "utf8");
/** One function of a migration, as it is written there. */
export const funcion = (f, name) => { const m = new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?\\$\\$;`).exec(migracion(f)); if (!m) throw new Error(`${name} is not in ${f}`); return m[0]; };
/** `antes`: tables and functions that were there. `despues`: whole migrations or the text of a part. `al(path)`: what happens while something is asked. */
export async function supabase({ antes, despues = [] }) {
  const pg = new PGlite(); await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('prueba.quien',true),'')::uuid$$;${antes}`);
  await pg.exec(migracion("987_data_door.sql").replace(/^insert into public\.datos_tablas[^;]*;/gm, "")); for (const q of despues) await pg.exec(q);
  const estado = { al: null }, server = createServer(async (q, s) => { let cuerpo = ""; for await (const c of q) cuerpo += c; const u = new URL(q.url, "http://x"), que = u.pathname.replace("/rest/v1/", ""), p = u.searchParams, da = (n, v, h = {}) => { s.writeHead(n, { "content-type": "application/json", ...h }); s.end(v === undefined ? undefined : JSON.stringify(v)); };
    try {
      await estado.al?.(`${que}${u.search}`);
      if (que.startsWith("rpc/")) { const a = JSON.parse(cuerpo), k = Object.keys(a); return da(200, (await pg.query(`select public.${que.slice(4)}(${k.map((x, i) => `${x}=>$${i + 1}`)}) j`, k.map((x) => (a[x] && typeof a[x] === "object" ? JSON.stringify(a[x]) : a[x])))).rows[0].j); }
      if (q.method === "HEAD") return da(200, undefined, { "content-range": `*/${(await pg.query(`select count(*) n from public.${que} where ${enSql(p)}`)).rows[0].n}` });
      da(200, (await pg.query(`select to_jsonb(t) j from (select ${p.get("select") ?? "*"} from public.${que} where ${enSql(p)}${p.get("order") ? ` order by ${p.get("order").replaceAll(".", " ")}` : ""} limit ${p.get("limit") ?? 1000} offset ${p.get("offset") ?? 0}) t`)).rows.map((r) => r.j));
    } catch (e) { da(/^PT(\d{3})$/.test(e.code) ? +e.code.slice(2) : e.code === "42501" ? 403 : /^P000[2-9]$/.test(e.code) || !e.code ? 500 : 400, { code: e.code, message: e.message, hint: e.hint ?? null, details: e.detail ?? null }); } });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { pg, estado, url: `http://127.0.0.1:${server.address().port}`, cierra: async () => { server.closeAllConnections(); server.close(); await pg.close(); } };
}
/** An area goes to D1 as it will: one pass of the job of every minute after another. */
export async function va(m, area) {
  await m.datos.prepare("update datos_areas set estado='yendo',desde=0,paso=null where area=?1").bind(area).run();
  for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area=?1", area))[0].estado === "yendo"; i++) await m.claro("minuto", [], { ms: m.reloj = (m.reloj ?? 0) + 20_000 });
  return (await m.filas("select estado,aviso from datos_areas where area=?1", area))[0];
}
