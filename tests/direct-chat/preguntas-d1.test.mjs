// Run: node --test tests/direct-chat/preguntas-d1.test.mjs
// Questions, answers and visits of a place, and the reports that wait for the team, from their private copy (docs/infra/preguntas-d1.md): the real
// SQL of the directory with 808, 809, 810, 812 and 813 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the
// application's own routes with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, LUIS, MARTA, EVA, ADMIN] = [1, 2, 3, 4, 9].map(uid), PLACE = uid(101), PEPPER = "pepper-for-tests-only-0123456789abcdef";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true", DIR_VISITOR_PEPPER: PEPPER, DIR_CLAIM_OTP_PEPPER: PEPPER });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,DIRECTORIO_D1:globalThis.__dir}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};export const notifyReservationReceived=async()=>{};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>null;export const safeGetUser=async()=>globalThis.__user;", "@/lib/directory/place-photo-store": "const m=new Map();const s={name:'supabase',put:async(k,b,t)=>{m.set(k,{bytes:b,contentType:t});return 'created';},get:async(k)=>m.get(k)??{bytes:new Uint8Array([1]),contentType:'image/webp'},remove:async()=>{}};export const uploadPlacePhotoStore=async()=>s;export const placePhotoStoreOf=async()=>s;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{Promise.resolve(p).catch(()=>{});};",
  "@/lib/directory/d1": "export const readDirectoryCopy=async(n)=>n==='place_page'?globalThis.__page:null;export const renewDirectoryPage=async()=>{};export const renewDirectoryPlace=async(id)=>{globalThis.__renewed.push(id);};export const hideFromDirectoryCopy=async()=>{};",
  "@/lib/directory/place-request-notice": "export const notifyPlaceRequestDecision=async()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : /^@\/components\//.test(a.path) && !a.path.endsWith("/admin-phone-report") ? { path: a.path, namespace: "component" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
  // The pages are called, not drawn: every component is an empty one that keeps its name.
  b.onLoad({ filter: /.*/, namespace: "component" }, (a) => {
    const file = ["tsx", "ts"].map((x) => a.path.replace("@/", "src/") + `.${x}`).find((f) => existsSync(f)), names = new Set();
    for (const m of readFileSync(file, "utf8").matchAll(/^export\s+(?:async\s+)?(?:const|function)\s+([\w,=' ]+)|^export\s*\{([^}]+)\}/gm)) for (const n of (m[2] ?? m[1].split("=")[0]).split(",")) names.add(n.trim().split(/\s+as\s+/).at(-1));
    return { contents: [...names].filter((n) => /^\w+$/.test(n)).map((n) => `export const ${n}=Object.assign(()=>[],{part:"${n}"});`).join("") };
  });
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["sharp", "next", "next/*", "react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "preguntas-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {readArea,refreshAreas,writeArea} from './src/lib/data-d1';
 export {readQuestions} from './src/lib/directory/d1/questions';export {questionsAnswerFromCopy} from './src/lib/directory/d1/questions-copy';export * as questions from './src/app/api/lugar/[slug]/preguntas/route';
 export * as visits from './src/app/api/lugar/[slug]/checkin/route';export * as report from './src/app/api/lugar/[slug]/reporte/route';export * as reviewReport from './src/app/api/lugar/[slug]/resenas/reporte/route';
 export * as staff from './src/app/api/admin/directorio/route';export * as pending from './src/app/api/admin/pending-counts/route';export * as health from './src/app/api/admin/salud/route';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.preguntas.tables, AREAS = ["resenas", "ficha", "preguntas"];

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key,type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`); await pg.exec("grant select on dir_listings,dir_listing_saves to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
const SQL_JSON = new Set(["p_input", "p_after"]);
/** The part of supabase-js that these routes use. Every request is written down; the errors are those of the database. */
function client() {
  const wrong = (e) => (process.env.SHOW && console.log(e.message), { data: null, count: null, error: { message: e.message, code: e.code === "42883" ? "PGRST202" : e.code, hint: e.hint } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, skip = 0, single = false, set = null;
    const col = (c) => { const [name, ...path] = c.split(/->>?/); return `t.${name}${path.map((p, i) => `${i === path.length - 1 ? "->>" : "->"}'${p}'`).join("")}`; };
    const cond = (c, op, v) => { args.push(v); where.push(`${col(c)} ${op} $${args.length}`); return q; };
    /** `or`: the forms that these routes write. */
    const either = (text) => text.split(/,(?![^(]*\))/).map((x) => { const [, c, op, v] = /^(.+?)\.(eq|neq|like|in)\.(.*)$/.exec(x); if (op === "in") { args.push(v.slice(1, -1).split(",")); return `${col(c)}=any($${args.length}::text[])`; } args.push(v); return `${col(c)} ${{ eq: "=", neq: "<>", like: "like" }[op]} $${args.length}`; }).join(" or ");
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), neq: (c, v) => cond(c, "<>", v), gte: (c, v) => cond(c, ">=", v), lt: (c, v) => cond(c, "<", v), like: (c, v) => cond(c, "like", v), ilike: (c, v) => cond(c, "ilike", v), not(c) { where.push(`${col(c)} is not null`); return q; }, or(x) { where.push(`(${either(x)})`); return q; }, range(a, b) { max = b - a + 1; skip = a; return q; },
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; }, is(c) { where.push(`t.${c} is null`); return q; },
      update(v) { set = v; return q; }, order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      async run() {
        asked.push(table); if (table === "dir_place_media" && !o.head) globalThis.__cols?.push(cols);
        const w = where.length ? ` where ${where.join(" and ")}` : "";
        try {
          if (set) {
            const vals = Object.entries(set).map(([k, v]) => { args.push(v); return `${k}=$${args.length}`; });
            const changed = (await pg.query(`update public.${table} t set ${vals}${w} returning t.id`, args)).rows;
            return { data: changed, error: null, count: null };
          }
          if (o.head) return { data: null, count: Number((await pg.query(`select count(*) n from public.${table} t${w}`, args)).rows[0].n), error: null };
          const pick = cols.split(/,(?![^(]*\))/).map((c) => c.trim()).map((c) => (/^dir_places/.test(c) ? `'dir_places',(select jsonb_build_object('name',p.name,'slug',p.slug) from public.dir_places p where p.id=t.place_id)` : /:/.test(c) ? `'${c.split(":")[0]}',${col(c.split(":")[1])}` : `'${c}',t.${c}`));
          const rows = (await pg.query(`select jsonb_build_object(${pick}) j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max} offset ${skip}`}`, args)).rows.map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null, count: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, storage: { from: () => ({}) }, rpc: async (name, a = {}) => {
    asked.push(name);
    const keys = Object.keys(a);
    try { return { data: (await one(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}${SQL_JSON.has(k) && !name.startsWith("area_sync") ? "::jsonb" : ""}`)}) j`, keys.map((k) => a[k]))).j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };

// ── The part of D1 that the copy uses ──
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions"]) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "preguntas") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "preguntas") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── Places in every state, with the same questions ──
const PLACES = { 101: ["soda-uno"], 102: ["vacio"], 103: ["oculto", { status: "hidden" }], 104: ["cerrado", { status: "closed_permanently" }], 105: ["farmacia", { vertical_id: "pharmacy" }], 106: ["super", { vertical_id: "grocery" }], 107: ["borrador", { status: "draft" }] };
const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", claim_status: "claimed", admin_area_1: "Alajuela", lat: 9.97891, lng: -84.37912, location_precision: "exact", ...extra }; return `insert into dir_places(${Object.keys(p)}) values(${Object.values(p).map((v) => `'${v}'`)})`; };
const ASK = (p, n) => uid(p * 1000 + n), SAY = (p, n) => uid(p * 1000 + 500 + n), REVIEW = uid(301), REPORT = uid(302), TODAY = "(now() at time zone 'America/Costa_Rica')::date", HASH = "a".repeat(64), FULL = [101, 103, 104, 105, 106, 107];
const full = (p) => `
insert into dir_questions(id,place_id,author_id,author_name_snapshot,body,created_at) select ('00000000-0000-4000-8000-'||lpad((${p * 1000}+n)::text,12,'0'))::uuid,'${uid(p)}','${ANA}','Ana "Ñ"','¿Tienen parqueo? '||n,timestamptz '2026-05-01 10:00:00+00'+(n/2)*interval '0.25 seconds' from generate_series(1,34) n;
insert into dir_questions(id,place_id,author_id,author_name_snapshot,body,created_at,status,moderation_reason,moderated_by,moderated_at) values('${ASK(p, 90)}','${uid(p)}','${EVA}','Eva Otra','Pregunta escondida','2026-05-09','hidden','Motivo interno','${ADMIN}',now());
insert into dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,created_at) values('${SAY(p, 1)}','${ASK(p, 34)}','${EVA}','Eva Otra',false,'Creo que sí','2026-05-02 10:00:00+00'),('${SAY(p, 2)}','${ASK(p, 34)}','${LUIS}','Soda',true,'Sí, "atrás"','2026-05-03 10:00:00.5+00'),('${SAY(p, 3)}','${ASK(p, 34)}','${ANA}','Ana',false,'Gracias','2026-05-02 10:00:00.1+00'),('${SAY(p, 4)}','${ASK(p, 90)}','${ANA}','Ana',false,'A la escondida',now());
insert into dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,created_at,status,moderation_reason,moderated_by,moderated_at) values('${SAY(p, 5)}','${ASK(p, 34)}','${EVA}','Eva Otra',false,'Respuesta escondida','2026-05-09','hidden','Motivo interno','${ADMIN}',now());
insert into dir_place_checkins(place_id,user_id,day,verified) values('${uid(p)}','${ANA}',${TODAY},true),('${uid(p)}','${ANA}',${TODAY}-1,false),('${uid(p)}','${EVA}',${TODAY}-2,false)`;
const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,80) n;
insert into profiles(id,full_name) values('${ANA}','Ana Prueba'),('${LUIS}','Luis Dueño'),('${MARTA}','Marta Antes'),('${EVA}','Eva Otra'),('${ADMIN}','Equipo');
update dir_verticals set requires_license=true where id='pharmacy';update dir_verticals set active=false where id='grocery';
${Object.entries(PLACES).map(([n, [slug, extra]]) => place(n, slug, extra)).join(";")};
insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(401)}','${PLACE}','${LUIS}','manager','${ADMIN}');
insert into dir_place_managers(id,place_id,user_id,role,granted_by,status,revoked_at,revoke_reason) values('${uid(402)}','${PLACE}','${MARTA}','manager','${ADMIN}','revoked',now(),'left');
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,revision) values('${REVIEW}','${PLACE}','${EVA}','Eva',4,'Muy buen lugar para comer','published',1);
insert into dir_reports(id,place_id,kind,message,contact_email,reporter_id,input_hash,created_at) values('${REPORT}','${PLACE}','wrong_info','Mensaje de quien reporta','reporta@correo.test','${ANA}','${HASH}',now()-interval '2 days'),('${uid(303)}','${PLACE}','other','Otro mensaje interno',null,null,'${HASH}',now());
insert into dir_review_flags(id,review_id,reporter_id,reason,message,input_hash) values('${uid(304)}','${REVIEW}','${ANA}','spam','Nota de quien reporta','${HASH}'),('${uid(305)}','${REVIEW}','${MARTA}','spam',null,'${HASH}');
insert into dir_place_media(id,place_id,kind,url,source_id,origin,status,uploader_id,sha256,width,height,path_1600,path_800,path_320) values('${uid(306)}','${PLACE}','photo','https://site.test/api/fotos-lugar/${uid(306)}','community','user','pending','${ANA}','${HASH}',800,600,'dir-places/${uid(306)}/1600.webp','dir-places/${uid(306)}/800.webp','dir-places/${uid(306)}/320.webp');
${FULL.map(full).join(";")};`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const KEYS = AREAS.map((a) => app.AREAS[a].sync).concat("QUESTIONS_D1_READ"), EVERY = app.AREA_NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null, __page: null, __jar: jar(), __renewed: [] });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const minute = async () => { for (const a of AREAS) await app.syncArea(globalThis.__d1, rpc, a, HOST); };
async function fill(areas = AREAS) {
  for (const a of areas) {
    for (let i = 0; i < 8 && state("complete", a) !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t)).reason, undefined, a); }
    assert.equal(state("complete", a), "1", a); setState("fresh_at", Date.now(), a);
  }
  asked.length = 0;
}
const on = async () => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const plain = (x) => JSON.parse(JSON.stringify(x ?? null)), params = (slug) => ({ params: Promise.resolve({ slug }) }), page = (slug) => ({ params: Promise.resolve({ locale: "es", slug }), searchParams: Promise.resolve({}) });
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), get = (query) => new Request(`https://site.test/x?${query}`);
const as = (id) => { globalThis.__user = id ? { id, user_metadata: {} } : null; };
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
let actions = 0; const act = () => uid(900_000 + ++actions);
const isPublic = async (slug) => (await rpc("dir_place_public", { p_slug: slug })) !== null;
/** The same question to the database and to the copy. `here`: whether the copy answers it alone, or leaves it to the database. */
const same = async (name, args, here = true) => {
  const want = await client().rpc(name, args); asked.length = 0; const got = await app.readQuestions(client()).rpc(name, args);
  assert.deepEqual(asked, here ? [] : [name], `${name} ${JSON.stringify(args)}`); assert.deepEqual(plain(got.data), plain(want.data), `${name} ${JSON.stringify(args)}`); return plain(got.data);
};
const list = () => same("dir_place_questions_public", { p_slug: "soda-uno" }), visits = (who) => same("dir_place_checkin_state", { p_slug: "soda-uno", p_actor: who });

test("the lists of tables and columns are the same; who wrote or reported, and why something was hidden, never leaves the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='preguntas'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl); assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "text" ? "text" : "id", `${tbl}.${c}`);
    for (const internal of ["author_id", "member_id", "reporter_id", "visitor_hash", "message", "contact_email", "moderation_reason", "moderated_by", "resolution_note", "input_hash"]) assert.ok(!cols.includes(internal), `${tbl}.${internal}`);
  }
  await fill(); const everything = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())); for (const secret of ["Motivo interno", "Mensaje de quien", "Nota de quien", "reporta@correo.test"]) assert.ok(!everything.includes(secret), secret);
});

test("the first load copies every row with the same content, and only a change in what is copied is noted", async () => {
  await fill(); const sort = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
  for (const t of TABLES) { const want = (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j); assert.ok(want.length > 1, t); assert.deepEqual(sort(rowsOf(t)), sort(want), t); const c = JSON.parse(state(`compared_${t}`)); assert.deepEqual([c.source, c.copy], [want.length, want.length], t); }
  const notes = async () => Number((await one("select count(*) n from area_sync_log where area='preguntas'")).n);
  await admin(`update dir_place_checkins set verified=verified;delete from dir_place_checkins where user_id='${EVA}' and place_id='${PLACE}'`); assert.equal(await notes(), 1); await minute(); assert.ok(!rowsOf("dir_place_checkins").some((c) => c.user_id === EVA && c.place_id === PLACE));
});

test("the copy answers as the functions of the database, for every place and person", async () => {
  await on();
  for (const [slug] of Object.values(PLACES)) { const here = await isPublic(slug); await same("dir_place_questions_public", { p_slug: slug }, here); for (const p_actor of [ANA, EVA, LUIS]) await same("dir_place_checkin_state", { p_slug: slug, p_actor }, here); }
  const all = await list(); assert.equal(all.total, 34); assert.equal(all.items.length, 30); assert.deepEqual(all.items[0].answers.map((a) => a.isOwner), [true, false, false]); assert.equal((await visits(ANA)).count, 2); assert.equal((await visits(ANA)).today.verified, true); assert.equal((await visits(EVA)).today, null);
  for (const bad of ["no-existe", "X", null]) await same("dir_place_questions_public", { p_slug: bad }, false); await same("dir_place_checkin_state", { p_slug: "soda-uno", p_actor: null }, false);
});

const counts = async () => {
  // The other queues of the panel are not of this test: empty.
  const db = globalThis.__db, none = new Proxy({}, { get: (_, k) => (k === "then" ? (ok) => ok({ data: [], count: 0, error: null }) : () => none) });
  globalThis.__db = { ...db, from: (t) => (t.startsWith("dir_") ? db.from(t) : none) }; globalThis.__admin = { id: ADMIN }; const p = await ok(await app.pending.GET()), h = await ok(await app.health.GET());
  globalThis.__db = db; globalThis.__admin = null; return [p.directorio, h.rows.find((r) => r.key === "dir_reports").count, h.rows.find((r) => r.key === "dir_photos").count];
};
test("the counters of the panel are the same with the copy, and none of these tables is asked to the database", async () => {
  const before = await counts(); assert.deepEqual(before, [4, 1, 1]); await on(); process.env.PLACE_D1_READ = "1"; asked.length = 0; assert.deepEqual(await counts(), before); for (const t of ["dir_reports", "dir_review_flags", "dir_place_media"]) assert.ok(!asked.includes(t), t);
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readQuestions(db), db); process.env.QUESTIONS_D1_READ = "1"; assert.equal(app.readQuestions(db), db); process.env.QUESTIONS_D1_SYNC = "1"; assert.equal(app.readQuestions(db), db, "the places are needed too"); KEYS.forEach((k) => delete process.env[k]);
  const questions = async (work) => { asked.length = 0; await ok(await work()); return [...asked]; }; as(ANA);
  assert.deepEqual(await questions(() => app.questions.GET(get(""), params("soda-uno"))), ["dir_place_questions_public"]); assert.deepEqual(await questions(() => app.visits.GET(get(""), params("soda-uno"))), ["dir_place_checkin_state"]); assert.deepEqual(await questions(() => app.visits.POST(post({}), params("soda-uno"))), ["dir_place_checkin"]);
  assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or that of the places: the database answers", async () => {
  await on(); const read = async () => { asked.length = 0; assert.equal((await app.readQuestions(client()).rpc("dir_place_questions_public", { p_slug: "soda-uno" })).data.total, 34); return asked.length === 0; }; assert.equal(await read(), true);
  for (const area of ["resenas", "preguntas"]) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); setState(k, good, area); assert.equal(await read(), true); }
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("whoever asks, answers or visits sees it at once, and so does what the team hides or resolves", async () => {
  await on(); process.env.PLACE_D1_READ = "1"; as(EVA); const questionId = uid(5001);
  await ok(await app.questions.POST(post({ type: "question", actionId: act(), questionId, body: "¿Abren los domingos?" }), params("soda-uno"))); assert.equal((await list()).items[0].body, "¿Abren los domingos?");
  as(LUIS); await ok(await app.questions.POST(post({ type: "answer", actionId: act(), answerId: uid(5002), questionId, body: "Sí, todo el día" }), params("soda-uno"))); assert.deepEqual((await list()).items[0].answers.map((a) => [a.body, a.isOwner]), [["Sí, todo el día", true]]);
  as(EVA); await ok(await app.visits.POST(post({ lat: 9.97891, lng: -84.37912 }), params("soda-uno"))); assert.equal((await visits(EVA)).today.verified, true);
  const staff = async (b) => { globalThis.__admin = { id: ADMIN }; await ok(await app.staff.POST(post({ actionId: act(), ...b }))); globalThis.__admin = null; };
  await staff({ kind: "qa", targetKind: "question", targetId: questionId, decision: "hide", reason: "Prueba del equipo", expectedStatus: "published" }); assert.ok(!JSON.stringify(await list()).includes("domingos"));
  await staff({ kind: "report", reportId: REPORT, decision: "reject", reason: "Prueba del equipo" }); await staff({ kind: "review", reviewId: REVIEW, target: "review", decision: "dismiss", reason: "Prueba del equipo", expectedStatus: "published" });
  assert.deepEqual(await counts(), [2, 0, 1]); for (const a of AREAS) assert.equal(state("hold", a), "0");
});

test("if copying fails the database answers whoever wrote, until the next minute", async () => {
  await on(); as(EVA); const db = globalThis.__db; globalThis.__db = { ...db, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  await ok(await app.questions.POST(post({ type: "question", actionId: act(), questionId: uid(5001), body: "¿Abren los domingos?" }), params("soda-uno"))); globalThis.__db = db;
  const read = async () => { asked.length = 0; return (await ok(await app.questions.GET(get(""), params("soda-uno")))).items[0].body; }; assert.equal(await read(), "¿Abren los domingos?"); assert.deepEqual(asked, ["dir_place_questions_public"]);
  for (const a of AREAS) setState("hold", Math.max(0, Number(state("hold", a)) - 1000), a); await minute(); assert.equal(await read(), "¿Abren los domingos?"); assert.deepEqual(asked, []);
});

test("every write that a person sees goes through writeArea", () => {
  const RPC = /rpc\((?:'(dir_question_ask|dir_answer_post|dir_place_checkin)'|FEATURE_STAFF_RPC|STAFF_DECISION_RPC)/, TABLE = new RegExp(`from\\('(${TABLES.join("|")})'\\)\\s*\\.(update|insert|upsert|delete)`); let found = 0;
  for (const f of readdirSync("src", { recursive: true }).filter((x) => /\.tsx?$/.test(x))) readFileSync(`src/${f}`, "utf8").split("\n").forEach((l, i) => { if (/^\s*(\/\/|\*)/.test(l) || !(RPC.test(l) || TABLE.test(l))) return; found++; assert.match(l, /writeArea\((\[[^\]]*)?'preguntas'/, `${f}:${i + 1}`); });
  assert.equal(found, 5);
});

// ── Permissions: the copy has none of its own ──
test("a place that is not public, a hidden question or answer, and who wrote them are never answered", async () => {
  await on(); for (const slug of ["oculto", "borrador", "farmacia", "super", "no-existe"]) for (const name of ["dir_place_questions_public", "dir_place_checkin_state"]) assert.equal(await app.questionsAnswerFromCopy(name, { p_slug: slug, p_actor: ANA }), undefined, `${slug} ${name}`);
  const all = JSON.stringify(await app.questionsAnswerFromCopy("dir_place_questions_public", { p_slug: "soda-uno" })); for (const x of ["escondida", "Motivo", ANA, EVA, LUIS]) assert.ok(!all.includes(x), x);
});
test("the visits are only those of the session, whatever the browser says; without a session, nothing", async () => {
  await on(); as(EVA); const hers = await ok(await app.visits.GET(get(`p_actor=${ANA}&actor=${ANA}`), params("soda-uno"))); assert.deepEqual(hers, { today: null, count: 1 }); as(null); assert.equal((await app.visits.GET(get(""), params("soda-uno"))).status, 401);
});
test("nobody without a session writes, a business does not visit itself, and only the team reads the counters or decides", async () => {
  await on(); const dump = () => JSON.stringify(TABLES.map((t) => rowsOf(t))), before = dump(); as(null);
  for (const b of [{ type: "question", actionId: act(), questionId: uid(5001), body: "¿Abren los domingos?" }, { type: "answer", actionId: act(), answerId: uid(5002), questionId: ASK(101, 34), body: "Ajena" }]) assert.equal((await app.questions.POST(post(b), params("soda-uno"))).status, 401);
  assert.equal((await app.visits.POST(post({}), params("soda-uno"))).status, 401); as(LUIS); assert.equal((await app.visits.POST(post({}), params("soda-uno"))).status, 403); as(EVA); for (const slug of ["oculto", "borrador"]) assert.ok([403, 404].includes((await app.questions.POST(post({ type: "question", actionId: act(), questionId: uid(5003), body: "¿Abren los domingos?" }), params(slug))).status), slug);
  for (const r of [await app.pending.GET(), await app.health.GET(), await app.staff.POST(post({ kind: "report", actionId: act(), reportId: REPORT, decision: "reject", reason: "Ajeno total" }))]) assert.equal(r.status, 403);
  // A former manager answers as any person, never as the business.
  assert.equal(dump(), before); as(MARTA); await ok(await app.questions.POST(post({ type: "answer", actionId: act(), answerId: uid(5004), questionId: ASK(101, 33), body: "Ya no trabajo ahí" }), params("soda-uno"))); assert.equal(rowsOf("dir_answers").find((a) => a.id === uid(5004)).is_owner, false);
});

test("an account that is deleted leaves its visits, and undoing 813 removes everything of this area", async () => {
  await on(); await admin(`delete from dir_place_checkins where user_id='${ANA}'`); await app.refreshAreas(); assert.ok(!JSON.stringify(TABLES.map((t) => rowsOf(t))).includes(ANA));
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); await assert.rejects(pg.query("select area_sync_rows('dir_questions','{}')"), /permission denied/); }
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/813_business_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync%' and tgrelid::regclass::text=any($1))+(select count(*) from area_sync_tables where area='preguntas')+(select count(*) from area_sync_state where area='preguntas') n", [TABLES])).n), 0);
});
