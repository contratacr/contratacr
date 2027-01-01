// Run: node --test tests/direct-chat/preguntar-a-negocios.test.mjs
// "Preguntar a los negocios": the real SQL of the directory on an in-memory Postgres (PGlite) and the application's own
// routes. Never a hosted database, and nothing is sent: push and realtime are replaced.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, LUIS, MARTA, EVA, SARA] = [1, 2, 3, 4, 5].map(uid);
process.env.DIR_ENABLED = "true";
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/supabase/get-user": "export const knownPerson=async()=>globalThis.__user;",
  "@/lib/rate-limit": "export const enforceRateLimit=async(req,key)=>{globalThis.__limits.push(key);return null;};",
  "@/lib/pro/route-common": "export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();",
  "@/lib/data-d1": "export const writeArea=(area,run)=>run();",
  // With the data door off it runs what comes after at once.
  "@/lib/datos/puerta": "export const alLlegar=async(area,f)=>{await f();};",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{p.catch(()=>{});};",
  "@/lib/push/worker": "export const drainPushOutbox=async()=>{globalThis.__push++;};",
  "@/lib/realtime/emitir": "export const avisarHilosDeNegocio=()=>{};",
  // The professional profiles of the list of a kind (section-accounts.ts): one, only listed, never written to.
  "./section-accounts": "export const loadSectionAccounts=async(section,v)=>v.kind==='parts'?[]:[{slug:'perfil-ferre',businessName:'Ferre Perfil',profileId:'p'}];export const accountsNotListed=async(accounts)=>({accounts});",
};
const stubs = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
/** The route with the switch as given: it is read when the module loads. */
async function app(on) {
  if (on) process.env.ASK_BUSINESSES_ENABLED = "true"; else delete process.env.ASK_BUSINESSES_ENABLED;
  const out = await build({ stdin: { contents: "export * from './src/app/api/preguntar-a-negocios/route';export {askBanner} from './src/components/directory/ask-businesses-banner';", resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [stubs], external: ["react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "preguntar-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(react(?:\/[\w-]+)?|lucide-react)"/g, (_, m) => `from "${import.meta.resolve(m)}"`));
  return import(file);
}

const pg = new PGlite();
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
 create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
 create table profiles(id uuid primary key,full_name text,email text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
 create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create table moderation_restrictions(user_id uuid primary key,expires_at timestamptz);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
 create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581"]) await pg.exec(migration(n));
await pg.exec("alter table notifications drop constraint notifications_type_check");
await pg.exec(migration("840").match(/create or replace function public\.dir_place_message_send[\s\S]*?\$\$;|create or replace function public\.dir_place_message_send[\s\S]*?end \$\$;/)[0]);
await pg.exec("grant select,insert,update,delete on all tables in schema public to service_role;grant execute on all functions in schema public to service_role;");

/** The part of supabase-js that these routes use. */
const client = {
  from(table) {
    const where = [], args = []; let cols = "*", page = "", single = false;
    const cond = (sql, v) => { args.push(v); where.push(sql.replace("?", `$${args.length}`)); return q; };
    const q = {
      select(c) { cols = c.replace("kind:attributes->>kind", "attributes->>'kind' as kind"); return q; },
      eq: (c, v) => cond(`${c}=?`, v), ilike: (c, v) => cond(`${c} ilike ?`, v), in: (c, v) => cond(`${c}::text=any(?::text[])`, v),
      order(c) { page = ` order by ${c}`; return q; }, limit(n) { page += ` limit ${n}`; return q; }, range(a, b) { page += ` limit ${b - a + 1} offset ${a}`; return q; }, maybeSingle() { single = true; return q; },
      then(done, fail) { globalThis.__asked.push(table); return pg.query(`select ${cols} from ${table}${where.length ? ` where ${where.join(" and ")}` : ""}${page}`, args).then((r) => ({ data: single ? r.rows[0] ?? null : r.rows, error: null })).then(done, fail); },
    };
    return q;
  },
  async rpc(name, a) {
    const keys = Object.keys(a);
    try { return { data: (await pg.query(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) as v`, keys.map((k) => (k === "p_input" ? JSON.stringify(a[k]) : a[k])))).rows[0].v, error: null }; }
    catch (e) { return { data: null, error: { message: e.message, code: e.code, hint: e.hint } }; }
  },
};
Object.assign(globalThis, { __db: client, __user: null, __limits: [], __asked: [], __push: 0 });

for (const [id, name] of [[ANA, "Ana"], [LUIS, "Luis"], [MARTA, "Marta"], [EVA, "Eva"], [SARA, "Sara"]]) await pg.query("insert into profiles(id,full_name,is_disabled) values($1,$2,$3)", [id, name, id === SARA]);
let n = 100;
async function place(slug, { vertical = "auto_services", kind = "parts", canton = "Poás", province = "Alajuela", owner = null, status = "published" } = {}) {
  const id = uid(++n);
  await pg.query("insert into dir_places(id,slug,vertical_id,name,admin_area_1,admin_area_2,attributes,status,claim_status) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [id, slug, vertical, `Negocio ${slug}`, province, canton, JSON.stringify(kind ? { kind } : {}), status, owner ? "claimed" : "unclaimed"]);
  if (owner) await pg.query("insert into dir_place_managers(id,place_id,user_id,role,status,granted_by) values(gen_random_uuid(),$1,$2,'manager','active',$2)", [id, owner]);
  return id;
}
await place("repuestos-luis", { owner: LUIS });
await place("repuestos-marta", { owner: MARTA });
await place("repuestos-ana", { owner: ANA });
await place("repuestos-cerrada", { owner: SARA });
await place("repuestos-sin-cuenta");
await place("repuestos-grecia", { canton: "Grecia", owner: EVA });
await place("taller-eva", { kind: "repair", owner: EVA });
await place("ferre-sin-cuenta", { vertical: "hardware", kind: null });
await place("ferre-oculta", { vertical: "hardware", kind: "hardware", status: "hidden" });
after(() => pg.close());

const count = async (table) => Number((await pg.query(`select count(*) from ${table}`)).rows[0].count);
const ask = (route, extra = {}) => route.POST(new Request("https://site.test/api/preguntar-a-negocios", { method: "POST", body: JSON.stringify({ actionId: uid(900), rubro: "repuestos", canton: "al-po", question: "aceite Liqui Moly", ...extra }) }));
const reach = async (route, rubro, canton = "al-po") => (await route.GET(new Request(`https://site.test/api/preguntar-a-negocios?rubro=${rubro}&canton=${canton}`))).json();

test("switched off: 404, nothing is read or written and the lists show no entry", async () => {
  const route = await app(false);
  globalThis.__user = { id: ANA, open: true }; globalThis.__asked = []; globalThis.__limits = [];
  assert.equal((await ask(route)).status, 404);
  assert.equal((await route.GET(new Request("https://site.test/api/preguntar-a-negocios?rubro=repuestos&canton=al-po"))).status, 404);
  assert.deepEqual([globalThis.__asked, globalThis.__limits, await count("dir_place_threads")], [[], [], 0]);
  for (const page of ["ferreterias", "talleres"]) assert.match(readFileSync(`src/app/[locale]/${page}/page.tsx`, "utf8"), /banner=\{ASK_BUSINESSES_ENABLED\?askBanner\(.*\):undefined\}/);
});

test("the entry shows only on lists of its kind", async () => {
  const { askBanner } = await app(true);
  assert.ok(askBanner("ferreterias", "es", {}));
  assert.ok(askBanner("repuestos", "es", { kind: "parts", canton: "Poás" }).props.href.endsWith("?rubro=repuestos&canton=al-po"));
  assert.equal(askBanner("repuestos", "es", {}), undefined);
  assert.equal(askBanner("ferreterias", "es", { kind: "paint" }), undefined);
});

test("only businesses of the kind and canton with an open account count, and never one's own", async () => {
  const route = await app(true);
  globalThis.__user = { id: ANA, open: true };
  assert.deepEqual(await reach(route, "repuestos"), { total: 2, reach: 2, places: [] });
  assert.deepEqual(await reach(route, "ferreterias"), { total: 0, reach: 0, places: [
    { slug: "perfil-ferre", name: "Ferre Perfil", path: "/profesionales/perfil-ferre" }, { slug: "ferre-sin-cuenta", name: "Negocio ferre-sin-cuenta", path: "/negocios/ferre-sin-cuenta" }] });
});

test("with none, nothing is sent", async () => {
  const route = await app(true);
  globalThis.__user = { id: ANA, open: true };
  const answer = await (await ask(route, { rubro: "ferreterias" })).json();
  assert.deepEqual(answer, { sent: [], reach: 0 });
  assert.deepEqual([await count("dir_place_threads"), await count("notifications"), globalThis.__push], [0, 0, 0]);
});

test("sent to exactly those counted; a retry writes nothing more; another account cannot read it", async () => {
  const route = await app(true);
  globalThis.__user = { id: ANA, open: true };
  const answer = await (await ask(route)).json();
  assert.deepEqual(answer.sent.map((p) => p.slug).sort(), ["repuestos-luis", "repuestos-marta"]);
  await ask(route);
  assert.deepEqual([await count("dir_place_threads"), await count("dir_place_thread_messages"), await count("notifications")], [2, 2, 2]);
  const threads = (await pg.query("select t.id,m.user_id,t.customer_id from dir_place_threads t join dir_place_managers m on m.place_id=t.place_id")).rows;
  const luis = threads.find((t) => t.user_id === LUIS), read = (who) => client.rpc("dir_place_thread_read", { p_actor: who, p_thread: luis.id });
  for (const who of [ANA, LUIS]) assert.equal((await read(who)).error, null);
  // Neither another person nor another business that got the same question.
  for (const who of [EVA, MARTA]) assert.equal((await read(who)).error.hint, "dir_message_not_party");
  const theirs = await client.rpc("dir_place_threads_list", { p_actor: EVA, p_side: "customer", p_place: null });
  assert.deepEqual(theirs.data, []);
});

test("no session, a closed or restricted account, links and offensive words send nothing", async () => {
  const route = await app(true), before = await count("dir_place_thread_messages");
  globalThis.__user = null;
  assert.equal((await ask(route, { actionId: uid(901) })).status, 401);
  globalThis.__user = { id: SARA, open: false };
  assert.equal((await ask(route, { actionId: uid(902) })).status, 403);
  globalThis.__user = { id: MARTA, open: true };
  await pg.query("insert into moderation_restrictions values($1,now()+interval '1 day')", [MARTA]);
  assert.equal((await ask(route, { actionId: uid(905) })).status, 403);
  globalThis.__user = { id: ANA, open: true };
  assert.equal((await ask(route, { actionId: uid(903), question: "vea www.ejemplo.com" })).status, 400);
  assert.equal((await ask(route, { actionId: uid(904), rubro: "talleres" })).status, 400);
  assert.equal(await count("dir_place_thread_messages"), before);
});
