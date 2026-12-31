// The door of the site, the engine and an in-memory Postgres with the real migration 987, together: for puerta.test.mjs and revision.test.mjs. Not a test. Everybody is invented.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { modulo, motor, uid } from "./_motor.mjs";
import { ANA, LUIS } from "./_llamadas.mjs";
import { PG } from "./_prueba.sql.mjs";
import { siembra } from "./_siembra.mjs";
import { enSql } from "./_api.mjs";

export const SUPA = "https://demo.supabase.co", SERVICE = "llave-del-sitio", part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url"), token = (sub, aal = "aal1") => `${part({ alg: "ES256" })}.${part({ sub, aal })}.x`;
export let m, app, asked, engine, pg, people; export const read = (f) => readFileSync(f, "utf8");
/** The API of Supabase for what the trip asks: pages in order, a count and the functions of 987. */
async function api(q) {
  const u = new URL(q.url), what = u.pathname.replace("/rest/v1/", ""), p = u.searchParams; asked.push(`${q.method} ${what}`);
  if (u.pathname === "/auth/v1/user") { const who = people[q.headers.get("authorization").slice(7)]; return who === "down" ? new Response("{}", { status: 503 }) : who ? Response.json({ id: who.id, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] }) : Response.json({ code: 403 }, { status: 403 }); }
  if (what === "profiles") { const who = Object.values(people).find((x) => `eq.${x.id}` === p.get("id")); return Response.json(who && !who.gone ? [{ role: who.role ?? "client", is_disabled: !!who.closed }] : []); }
  try {
    if (what.startsWith("rpc/")) { const a = await q.json(), k = Object.keys(a), { rows: [r] } = await pg.query(`select public.${what.slice(4)}(${k.map((x, i) => `${x}=>$${i + 1}`)}) j`, k.map((x) => (typeof a[x] === "object" ? JSON.stringify(a[x]) : a[x]))); return Response.json(r.j); }
    if (q.method === "POST") { const b = await q.json(); await pg.query(`insert into public.${what} select * from jsonb_populate_record(null::public.${what},$1)`, [JSON.stringify(b)]); return new Response(null, { status: 201 }); }
    const w = enSql(p);
    if (q.method === "HEAD") { const { rows: [r] } = await pg.query(`select count(*) n from public.${what} where ${w}`); return new Response(null, { headers: { "content-range": `*/${r.n}` } }); }
    const { rows } = await pg.query(`select to_jsonb(t) j from (select ${p.get("select") ?? "*"} from public.${what} where ${w}${p.get("order") ? ` order by ${p.get("order").replaceAll(".", " ")}` : ""} limit ${p.get("limit") ?? 1000}) t`); return Response.json(rows.map((r) => r.j));
  } catch (e) { return Response.json({ code: e.code, message: e.message }, { status: e.code === "PT503" ? 503 : 400 }); }
}
export async function prende() {
  pg = new PGlite(); await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function public.content_is_held(text,uuid) returns boolean language sql as 'select false';create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table professionals(id uuid primary key,profile_id uuid);create table profiles(id uuid primary key);create table employer_profiles(id uuid primary key,profile_id uuid);create table dir_places(id uuid primary key);create table dir_saved_lists(id uuid primary key,owner_id uuid not null,name text not null,status text not null default 'active',share_token text unique,revision integer not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),shared boolean generated always as (share_token is not null) stored);
   create table dir_saved_list_items(list_id uuid not null references dir_saved_lists(id),place_id uuid not null references dir_places(id),added_at timestamptz not null default now(),removed_at timestamptz,primary key(list_id,place_id));
   create table dir_saved_list_changes(id bigint generated always as identity primary key,list_id uuid not null references dir_saved_lists(id),actor_id uuid not null,action_id uuid not null,action text not null,place_id uuid,at timestamptz not null default now());
   create table dir_place_actions(actor_id uuid not null,action_id uuid not null,input jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor_id,action_id));create table rastro(n integer);
   create function rastrea() returns trigger language plpgsql as 'begin insert into rastro values(1);return null;end';create trigger rastrea after insert or update or delete on dir_place_actions for each row execute function rastrea();create trigger apagado after insert on dir_saved_lists for each row execute function rastrea();alter table dir_saved_lists disable trigger apagado;`);
  await pg.exec(read("supabase/migrations/987_data_door.sql")); await pg.exec(PG);
  // What each later area adds to the list of closed tables.
  for (const f of readdirSync("supabase/migrations").filter((x) => parseInt(x, 10) > 987)) for (const [q] of read(`supabase/migrations/${f}`).matchAll(/^insert into public\.datos_tablas[^;]*;/gm)) await pg.exec(q);
  await pg.exec(`insert into dir_places values('${uid(101)}');insert into dir_saved_lists(id,owner_id,name,share_token) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${ANA}','Lista '||n,case when n%2=0 then md5(n::text) end from generate_series(70001,71203) n;
   insert into dir_saved_list_items(list_id,place_id) select id,'${uid(101)}' from dir_saved_lists;insert into dir_saved_list_changes(list_id,actor_id,action_id,action) select id,owner_id,gen_random_uuid(),'create' from dir_saved_lists limit 9;
   insert into dir_place_actions(actor_id,action_id,input,result) values('${ANA}','${uid(1)}','{"listId":"x","action":"create"}','{"shareToken":"secreta"}'),('${ANA}','${uid(2)}','{"action":"otra cosa"}','{}');delete from rastro;`);
  const { createServer } = await import("node:http"); const server = createServer(async (q, s) => { const b = []; for await (const c of q) b.push(c); const r = await api(new Request(`${SUPA}${q.url}`, { method: q.method, headers: q.headers, body: b.length ? Buffer.concat(b) : undefined })); s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer())); });
  asked = []; await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); m = await motor({ fuente: { url: `http://127.0.0.1:${server.address().port}`, llave: SERVICE } }); await siembra(m); m.server = server;
  // An area whose tables this small Postgres does not have has not moved: its trip and the deletion of an account are proved with the real tables in the tests of the areas (publicaciones, moderacion, empleos, solicitudes) and in scripts/datos/riesgo.mjs.
  for (const { area } of (await pg.query("select area from datos_tablas group by 1 having bool_or(to_regclass('public.'||tabla) is null)")).rows) await m.estado(area, "base");
  app = await modulo(`export {accountsFetch} from './src/lib/cuentas/puerta';export * from './src/lib/datos/puerta';export {AREAS,delEspejo,SOLO_ESCRITURA} from './src/lib/datos/areas';export {REGISTRO} from './src/lib/datos/registro';export {copias,PUBLICO} from './src/lib/datos/copias';export {PUBLIC} from './src/lib/directory/d1/private-copy';export {runDataNotices} from './src/lib/datos/minuto';export {createClient} from '@supabase/supabase-js';`,
    { "server-only": "", "../supabase/admin": "export const createAdminClient=()=>({});", "../notifications/avisar": "export const avisar=async(db,a)=>{globalThis.__avisos.push(a);return {nuevos:[a],error:null};};" });
}
export const apaga = async () => { await m.stop(); m.server.closeAllConnections(); m.server.close(); await pg.close(); };
export const reinicia = async () => {
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: SUPA, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: SERVICE, DATA_DOOR_D1: "1" }); asked = []; engine = []; app.olvidaRecuerdo(); globalThis.__avisos = [];
  people = { [token(ANA)]: { id: ANA }, [token(LUIS)]: { id: LUIS, closed: true }, [token(uid(3))]: { id: uid(3), totp: true }, [token(uid(3), "aal2")]: { id: uid(3), totp: true }, [token(uid(4))]: { id: uid(4), role: "admin" }, [token(uid(5))]: { id: uid(5), gone: true }, [token(uid(6))]: "down" };
  const DATOS = Object.fromEntries(["pide", "estado", "avisos", "avisados", "olvida"].map((k) => [k, async (...a) => { engine.push(k); return m.claro(k, a); }])); globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS }, ctx: undefined };
};
export const db = (key = SERVICE, bearer) => app.createClient(SUPA, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: app.accountsFetch(async (i, o) => api(new Request(i, o))), ...(bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}) } });
export const L = "dir_saved_lists";


// The engine in this same process, over the same two D1, so that a test can stop it in the middle of a step.
const real = new WeakMap(), DENTRO = "export * from './src/lib/datos/motor';export {viaja,vigila} from './src/lib/datos/pase';export {hora} from './src/lib/datos/valores';export {misFichas,todasMisFichas} from './src/lib/datos/fuera';export * as minuto from './src/lib/datos/trabajador';export * as espejo from './src/lib/datos/espejo';export {tablaDe} from './src/lib/datos/registro';export {keysOf} from './src/lib/contact/seal'";
export const dentro = (cambios) => modulo(DENTRO, {}, cambios);
/** `antes` and `despues` are waited for around each operation: (all, run or batch; its SQL). */
const gancho = (base, antes, despues) => {
  const op = async (que, q, f) => { await antes?.(que, q); const r = await f(); await despues?.(que, q); return r; };
  const w = (s, q) => { const x = { bind: (...v) => w(s.bind(...v), q), all: () => op("all", q, () => s.all()), run: () => op("run", q, () => s.run()) }; real.set(x, [s, q]); return x; };
  return { prepare: (q) => w(base.prepare(q), q), batch: (l) => op("batch", l.map((x) => real.get(x)[1]).join(";;"), () => base.batch(l.map((x) => real.get(x)[0]))) };
};
/** `sale`: waited for before each question to Supabase. */
export const entorno = (X, { antes, despues, sale, ahora } = {}) => ({ db: gancho(m.datos, antes, despues), contacto: gancho(m.contacto), claves: X.keysOf(`k1:${Buffer.alloc(32, 7).toString("base64")}`), ...(ahora ? { ahora } : {}),
  fuente: { url: SUPA, llave: SERVICE, fetcher: async (i, o) => { const q = new Request(i, o); await sale?.(q.clone()); return api(q); } } });
export async function pideA(X, e, metodo, ruta, cuerpo, { quien = { rol: "service_role", persona: null }, consulta = "", cabeceras = {} } = {}) {
  const r = await X.atiende(e, { metodo, ruta, consulta, cabeceras, cuerpo: cuerpo === undefined ? null : JSON.stringify(cuerpo) }, quien, () => {}); return { estado: r.estado, c: r.cuerpo ? JSON.parse(r.cuerpo) : null };
}
