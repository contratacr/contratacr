// Run: node --test tests/datos/*.test.mjs
// The door of the data in the site (docs/infra/puerta-de-datos.md): accountsFetch, who asks, what is remembered, going and coming back with the real migration 987 on an in-memory Postgres, and that nobody
// reaches these tables without going through it. Everybody is invented. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test, { after, before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { modulo, motor, uid } from "./_motor.mjs";
import { ANA, LUIS } from "./_llamadas.mjs";
import { PG } from "./_prueba.sql.mjs";
import { siembra } from "./_siembra.mjs";

const SUPA = "https://demo.supabase.co", SERVICE = "llave-del-sitio", part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url"), token = (sub, aal = "aal1") => `${part({ alg: "ES256" })}.${part({ sub, aal })}.x`;
let m, app, asked, engine, pg, people; const read = (f) => readFileSync(f, "utf8");
/** The API of Supabase for what the trip asks: pages in order, a count and the functions of 987. */
async function api(q) {
  const u = new URL(q.url), what = u.pathname.replace("/rest/v1/", ""), p = u.searchParams; asked.push(`${q.method} ${what}`);
  if (u.pathname === "/auth/v1/user") { const who = people[q.headers.get("authorization").slice(7)]; return who === "down" ? new Response("{}", { status: 503 }) : who ? Response.json({ id: who.id, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] }) : Response.json({ code: 403 }, { status: 403 }); }
  if (what === "profiles") { const who = Object.values(people).find((x) => `eq.${x.id}` === p.get("id")); return Response.json(who && !who.gone ? [{ role: who.role ?? "client", is_disabled: !!who.closed }] : []); }
  try {
    if (what.startsWith("rpc/")) { const a = await q.json(), k = Object.keys(a), { rows: [r] } = await pg.query(`select public.${what.slice(4)}(${k.map((x, i) => `${x}=>$${i + 1}`)}) j`, k.map((x) => (typeof a[x] === "object" ? JSON.stringify(a[x]) : a[x]))); return Response.json(r.j); }
    if (q.method === "POST") { const b = await q.json(); await pg.query(`insert into public.${what} select * from jsonb_populate_record(null::public.${what},$1)`, [JSON.stringify(b)]); return new Response(null, { status: 201 }); }
    // `(a.gt.x)` or `(a.gt.x,and(a.eq.x,b.gt.y))`: the page after a key.
    const cmp = (s) => s.replace(/(\w+)\.(gt|eq)\.([^,()]+)/g, (_, c, o, v) => `${c}${o === "gt" ? ">" : "="}'${v}'`), or = p.get("or"), w = or ? cmp(or).replace(/,and\(([^)]*)\)/, (_, x) => ` or (${x.replace(",", " and ")})`) : "true", mine = p.get("input->>listId") ? "input->>'listId' is not null" : "true";
    if (q.method === "HEAD") { const { rows: [r] } = await pg.query(`select count(*) n from public.${what} where ${mine}`); return new Response(null, { headers: { "content-range": `*/${r.n}` } }); }
    const { rows } = await pg.query(`select to_jsonb(t) j from (select ${p.get("select") ?? "*"} from public.${what} where ${w} and ${mine}${p.get("order") ? ` order by ${p.get("order").replaceAll(".", " ")}` : ""} limit ${p.get("limit") ?? 1000}) t`); return Response.json(rows.map((r) => r.j));
  } catch (e) { return Response.json({ code: e.code, message: e.message }, { status: e.code === "PT503" ? 503 : 400 }); }
}
before(async () => {
  pg = new PGlite(); await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table professionals(id uuid primary key);create table profiles(id uuid primary key);create table employer_profiles(id uuid primary key);create table dir_places(id uuid primary key);create table dir_saved_lists(id uuid primary key,owner_id uuid not null,name text not null,status text not null default 'active',share_token text unique,revision integer not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),shared boolean generated always as (share_token is not null) stored);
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
  app = await modulo(`export {accountsFetch} from './src/lib/cuentas/puerta';export * from './src/lib/datos/puerta';export {AREAS} from './src/lib/datos/areas';export {REGISTRO} from './src/lib/datos/registro';export {copias,PUBLICO} from './src/lib/datos/copias';export {PUBLIC} from './src/lib/directory/d1/private-copy';export {runDataNotices} from './src/lib/datos/minuto';export {createClient} from '@supabase/supabase-js';`,
    { "server-only": "", "../supabase/admin": "export const createAdminClient=()=>({});", "../notifications/avisar": "export const avisar=async(db,a)=>{globalThis.__avisos.push(a);return {nuevos:[a],error:null};};" });
});
after(async () => { await m.stop(); m.server.closeAllConnections(); m.server.close(); await pg.close(); });
beforeEach(async () => {
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: SUPA, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: SERVICE, DATA_DOOR_D1: "1" }); asked = []; engine = []; app.olvidaRecuerdo(); globalThis.__avisos = [];
  people = { [token(ANA)]: { id: ANA }, [token(LUIS)]: { id: LUIS, closed: true }, [token(uid(3))]: { id: uid(3), totp: true }, [token(uid(3), "aal2")]: { id: uid(3), totp: true }, [token(uid(4))]: { id: uid(4), role: "admin" }, [token(uid(5))]: { id: uid(5), gone: true }, [token(uid(6))]: "down" };
  const DATOS = Object.fromEntries(["pide", "estado", "avisos", "avisados", "olvida"].map((k) => [k, async (...a) => { engine.push(k); return m.claro(k, a); }])); globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS }, ctx: undefined };
});
const db = (key = SERVICE, bearer) => app.createClient(SUPA, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: app.accountsFetch(async (i, o) => api(new Request(i, o))), ...(bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}) } }), L = "dir_saved_lists";

test("off, nothing is asked of the engine nor of D1; and what is not of an area never goes through it", async () => {
  delete process.env.DATA_DOOR_D1; assert.equal((await db().from(L).select("id").limit(1)).error, null); assert.deepEqual([asked, engine], [[`GET ${L}`], []]);
  assert.equal(await app.entregaAvisos(), 0); await app.olvidaEnDatos(ANA); assert.equal(await app.runDataNotices(null, { DATOS: {} }, {}), "off"); assert.deepEqual(engine, []);
  process.env.DATA_DOOR_D1 = "1"; await db().from("profiles").select("*").eq("id", `x`); assert.deepEqual(engine, []);
});
test("in Supabase it is asked once and remembered; without the engine nobody guesses", async () => {
  await m.estado("listas", "base"); const d = db(); for (let i = 0; i < 3; i++) assert.equal((await d.from(L).select("id").limit(1)).error, null); assert.deepEqual(engine, ["estado"]); assert.equal(asked.length, 3);
  app.olvidaRecuerdo(); globalThis[Symbol.for("__cloudflare-context__")] = { env: {} }; assert.equal((await d.from(L).select("id").limit(1)).status, 503); assert.equal(asked.length, 3);
  await m.estado("listas", "d1"); app.olvidaRecuerdo(); globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS: { estado: async () => { throw new Error("x"); } } } }; assert.equal((await d.from(L).insert({ id: uid(9), owner_id: ANA, name: "x" })).status, 503); assert.equal(asked.length, 3);
});
test("who asks: the site, nobody, an open session, and each one that is refused", async () => {
  await m.estado("listas", "d1"); await m.estado("prueba", "d1"); const p = { p_actor: ANA };
  assert.equal((await db().rpc("dir_saved_lists_mine", p)).status, 200); assert.deepEqual(asked, []);
  for (const [key, bearer, status, message] of [["anon", null, 401, /permission denied/], ["anon", token(ANA), 403, /permission denied/], ["anon", token(LUIS), 403, /ACCOUNT_CLOSED/], ["anon", token(uid(5)), 403, /ACCOUNT_CLOSED/], ["anon", token(uid(3)), 403, /MFA_REQUIRED/], ["anon", token(uid(3), "aal2"), 403, /permission denied/], ["anon", token(uid(4)), 403, /MFA_REQUIRED/], ["anon", "inventado", 401, /No suitable key/], ["anon", token(uid(6)), 503, /not available/], ["otra", null, 401, /No suitable key/]]) {
    const r = await db(key, bearer).rpc("dir_saved_lists_mine", p); assert.equal(r.status, status, `${bearer}`); assert.match(r.error.message, message);
  }
  // The code of "reload" is the one that the routes know.
  assert.equal((await db().rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(80_000), action: "create", listId: uid(80_001), name: "x" } })).error, null);
  const r = await db().rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(80_002), action: "rename", listId: uid(80_001), name: "y", revision: 7 } }); assert.deepEqual([r.status, r.error.code], [409, "40001"]);
});
test("there and back with the real 987: every row, the codes, the numbers, and no trigger runs", async () => {
  await m.datos.prepare("delete from datos_dir_saved_lists").run(); await m.datos.prepare("delete from datos_espejo").run(); await m.estado("listas", "yendo"); let ms = 0;
  const minute = async () => { ms += 20_000; await m.claro("minuto", [], { ms }); return (await m.filas("select estado,aviso from datos_areas where area='listas'"))[0]; }, one = async (q) => (await pg.query(q)).rows[0];
  let e; for (let i = 0; i < 9 && (e = await minute()).estado === "yendo"; i++); assert.deepEqual(e, { estado: "d1", aviso: null });
  for (const t of [L, "dir_saved_list_items", "dir_saved_list_changes"]) assert.equal((await m.filas(`select count(*) n from datos_${t}`))[0].n, Number((await one(`select count(*) n from ${t}`)).n), t); assert.equal((await m.filas("select count(*) n from datos_dir_place_actions"))[0].n, 1);
  const { data } = await db().from(L).select("id,share_token").eq("id", uid(70_002)).single(); assert.equal(data.share_token, (await one(`select share_token t from ${L} where id='${uid(70_002)}'`)).t); assert.ok(!JSON.stringify(await m.filas(`select * from datos_${L}`)).includes(data.share_token));
  await assert.rejects(pg.exec(`update ${L} set name='x' where id='${uid(70_001)}'`), /saved in another place/); await pg.exec("delete from rastro");
  const act = (n, o) => db().rpc("dir_saved_list_mutate", { p_actor: LUIS, p_input: { actionId: uid(81_000 + n), listId: uid(81_100), ...o } }); assert.equal((await act(1, { action: "create", name: "Nueva" })).error, null); const s = await act(2, { action: "share_on", revision: 1 }); assert.equal(s.error, null);
  await minute(); assert.deepEqual(await one(`select name,revision,share_token t,shared from ${L} where id='${uid(81_100)}'`), { name: "Nueva", revision: 2, t: s.data.shareToken, shared: true }); assert.equal(Number((await one("select count(*) n from rastro")).n), 0);
  // An account that goes away: here and in Supabase before the database deletes its own.
  await app.olvidaEnDatos(LUIS); assert.deepEqual(await one(`select name,status,share_token t from ${L} where id='${uid(81_100)}'`), { name: "-", status: "deleted", t: null });
  await m.estado("listas", "volviendo"); assert.equal((await act(3, { action: "rename", name: "z", revision: 3 })).status, 503); for (let i = 0; i < 9 && (e = await minute()).estado === "volviendo"; i++); assert.deepEqual(e, { estado: "base", aviso: null });
  await pg.exec(`update ${L} set name='x' where id='${uid(70_001)}'`); assert.deepEqual((await pg.query("select tgname,tgenabled::text e from pg_trigger where not tgisinternal and tgrelid in('dir_saved_lists'::regclass,'dir_place_actions'::regclass) order by 1")).rows, [{ tgname: "apagado", e: "D" }, { tgname: "rastrea", e: "O" }]);
  const { id } = await one(`insert into dir_saved_list_changes(list_id,actor_id,action_id,action) values('${uid(70_001)}','${ANA}',gen_random_uuid(),'rename') returning id`); assert.ok(id > 10); assert.equal((await m.filas(`select count(*) n from datos_${L}`))[0].n, 0);
  assert.equal((await m.contacto.prepare("select count(*) n from datos_sellados where tabla='dir_saved_lists'").all()).results[0].n, 0);
  await m.llama(null, [], { ms: 0 });
});
test("the mark written by hand: only the steps of a trip, and one that is on its way can be stopped", async () => {
  const guard = /create trigger datos_areas_orden[^\n]*end;/.exec(read("cloudflare/d1/datos/migrations/0077_data_door.sql"))[0], put = (e) => m.datos.prepare("update datos_areas set estado=?1,desde=0,paso=null where area='listas'").bind(e).run().then(() => "ok", () => "no"), from = async (e, to) => { await m.datos.prepare("drop trigger if exists datos_areas_orden").run(); await m.estado("listas", e); await m.datos.prepare(guard).run(); return put(to); };
  try { for (const [a, b, r] of [["base", "yendo", "ok"], ["d1", "volviendo", "ok"], ["volviendo", "base", "ok"], ["yendo", "d1", "ok"], ["base", "d1", "no"], ["base", "volviendo", "no"], ["yendo", "volviendo", "no"], ["d1", "base", "no"], ["d1", "yendo", "no"]]) assert.equal(await from(a, b), r, `${a} > ${b}`); } finally { await m.datos.prepare("drop trigger if exists datos_areas_orden").run(); }
  const now = async () => (await m.filas("select estado,paso from datos_areas where area='listas'"))[0], closed = async () => (await pg.query("select cerrada c from datos_tablas where tabla='dir_saved_lists'")).rows[0].c;
  await m.estado("listas", "yendo"); await m.claro("minuto", [], { ms: 1 }); assert.deepEqual([(await now()).estado, await closed()], ["yendo", true]);
  await m.datos.prepare("update datos_areas set paso='cancela' where area='listas'").run(); await m.claro("minuto", [], { ms: 2 }); assert.deepEqual([await now(), await closed()], [{ estado: "base", paso: null }, false]); assert.equal((await m.filas(`select count(*) n from datos_${L}`))[0].n, 0); await m.llama(null, [], { ms: 0 });
});
test("the notices of the engine are given by avisar, and taken away only then", async () => {
  await m.estado("prueba", "d1"); const areas = app.AREAS; areas.prueba = { tablas: ["zz_padre"], funciones: { zz_toma: "escribe" } };
  try { await db().from("zz_padre").insert({ id: uid(82_000), owner_id: ANA }); assert.equal((await db().rpc("zz_toma", { p_id: uid(82_000), p_n: 1, p_quien: "a" })).error, null); } finally { delete areas.prueba; }
  assert.deepEqual(globalThis.__avisos.map((a) => [a.user_id, a.llave]), [[ANA, "prueba:a"]]); assert.equal(await app.entregaAvisos(), 0);
});

// ── What must go on being true ──
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.(tsx?|js)$/.test(f.name) ? [`${d}/${f.name}`] : []));
test("the list of the site, the engine, the tables of D1 and the ones of Supabase say the same", async () => {
  const real = app.REGISTRO.filter((a) => a.nombre !== "prueba"); assert.deepEqual(Object.keys(app.AREAS).sort(), real.map((a) => a.nombre).sort());
  const { rows } = await pg.query("select tabla,area,compartida from datos_tablas where area<>'prueba'");
  for (const a of real) {
    const mine = app.AREAS[a.nombre]; assert.deepEqual([...mine.tablas].sort(), a.tablas.filter((t) => !t.parte).map((t) => t.nombre).sort(), a.nombre); assert.deepEqual(mine.funciones, Object.fromEntries(Object.entries(a.funciones).map(([n, f]) => [n, "escribe" in f ? "escribe" : "lee"])));
    assert.deepEqual(rows.filter((r) => r.area === a.nombre).map((r) => [r.tabla, r.compartida]).sort(), a.tablas.map((t) => [t.nombre, !!t.parte]).sort());
    for (const t of a.tablas) {
      const cols = (await m.datos.prepare(`select name,"notnull" n,pk from pragma_table_info('${t.en}')`).all()).results; assert.deepEqual(cols.map((c) => c.name).sort(), Object.keys(t.columnas).flatMap((c) => (t.huellas?.includes(c) ? [c, `${c}_h`] : [c])).sort(), t.en);
      assert.deepEqual(cols.filter((c) => c.pk).sort((x, y) => x.pk - y.pk).map((c) => c.name), [...t.clave]); for (const c of cols) if (t.columnas[c.name] && !c.pk) assert.equal(!c.n, t.columnas[c.name].nula, `${t.en}.${c.name}`);
    }
    assert.ok(a.olvida || !a.tablas.some((t) => Object.keys(t.columnas).some((c) => /owner|user|client|actor|profile/.test(c))), `${a.nombre}: what happens when an account is deleted?`);
  }
  assert.equal(app.PUBLICO, app.PUBLIC);
});
test("nobody asks for these tables without the door: neither the browser, nor a request made by hand", () => {
  const names = Object.values(app.AREAS).flatMap((a) => [...a.tablas, ...Object.keys(a.funciones)]), src = files("src").filter((f) => !f.startsWith("src/lib/datos/")), left = {};
  for (const f of [...src, ...readdirSync(".").filter((f) => /^cloudflare-worker.*\.js$/.test(f))]) {
    const code = read(f);
    // Files that write the address of the API by themselves, or a helper that does: none may name something of an area.
    if (/\/rest\/v1\/|supabaseRpc\(/.test(code)) { left[f] = true; for (const n of names) assert.ok(!new RegExp(`["'\`/]${n}\\b`).test(code), `${f} asks for ${n} without the door`); }
    // The client of the browser is only for the session and realtime.
    if (/@\/lib\/supabase\/client/.test(code)) assert.ok(!/\bsupabase(?:\(\))?\s*\.(?:from|rpc)\(|createClient\(\)\s*\.(?:from|rpc)\(/.test(code), `${f}: the browser asks for rows by itself`);
  }
  // One more is decided, not found out later (docs/infra/puerta-de-datos.md, section 7).
  assert.deepEqual(Object.keys(left).sort(), ["src/lib/contact/copy.ts", "src/lib/counters/sync.ts", "src/lib/cron/ask.ts", "src/lib/cuentas/espejo.ts", "src/lib/cuentas/minuto.ts", "src/lib/data-d1/sync.ts", "src/lib/directory/d1/sync.ts", "src/lib/outage-watch.ts", "src/lib/pro/admin-gate.ts", "src/lib/pro/integrations/registry.ts", "src/lib/pro/request-gate.ts", "src/lib/pro/workspace-gate.ts", "src/lib/professionals/d1/sync.ts", "src/lib/realtime/avisar-escritura.ts", "src/middleware.ts"].filter((f) => existsSync(f)));
});
test("the engine is not in the site: only its door", () => {
  for (const f of ["puerta", "quien", "minuto", "areas"]) for (const [, from] of read(`src/lib/datos/${f}.ts`).matchAll(/^import (?!type).*from '(\.\/[\w-]+)'/gm)) assert.ok(["./areas", "./quien"].includes(from), `${f} loads ${from}`);
  for (const f of files("src").filter((x) => !x.startsWith("src/lib/datos/"))) for (const [, what] of read(f).matchAll(/["'](?:@\/lib|\.\.)\/datos\/([\w-]+)["']/g)) assert.equal(what, "puerta", f);
});
test("the deploy: off nothing changes; on, the engine and the variable go together, or it stops", async () => {
  const { spawnSync } = await import("node:child_process"), { mkdtempSync, writeFileSync } = await import("node:fs"), { tmpdir } = await import("node:os"), dir = mkdtempSync(`${tmpdir()}/puerta-`);
  const pone = (env, name = "wrangler.jsonc", text = '{"vars": {"X": "1"}}') => { writeFileSync(`${dir}/${name}`, text); const r = spawnSync("node", ["scripts/cloudflare/data-door-binding.mjs", `${dir}/${name}`], { env: { PATH: process.env.PATH, ...env } }); return r.status ? "stops" : read(`${dir}/${name}`); };
  const on = { D1_SWITCHES: "A=1 DATA_DOOR_D1=1", DATOS_WORKER: "contratacr-datos-motor-preview" }; for (const e of [{}, { D1_SWITCHES: "DATA_DOOR_D1=0" }, { D1_SWITCHES: "X_DATA_DOOR_D1=1" }]) assert.equal(pone(e), '{"vars": {"X": "1"}}');
  for (const n of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) assert.deepEqual(JSON.parse(pone(on, n)), { services: [{ binding: "DATOS", service: on.DATOS_WORKER }], vars: { DATA_DOOR_D1: "1", X: "1" } });
  for (const [e, ...o] of [[{ ...on, DATOS_WORKER: "" }], [{ ...on, EFFECTIVE_TARGET_ENVIRONMENT: "production" }], [on, "wrangler.push.jsonc"], [on, "wrangler.jsonc", '{"services":[{"binding":"DATOS"}],"vars":{}}'], [on, "wrangler.jsonc", "{}"]]) assert.equal(pone(e, ...o), "stops");
  const yml = read(".github/workflows/cloudflare-compatibility.yml"); for (const f of ["", ".pro", ".aux"]) assert.ok(yml.indexOf(`data-door-binding.mjs wrangler${f}.jsonc`) > 0, f);
});
