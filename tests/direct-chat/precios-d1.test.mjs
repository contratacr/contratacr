// Run: node --test tests/direct-chat/precios-d1.test.mjs
// The prices of a place, the national ones and the queue of price reports from their private copy (docs/infra/precios-d1.md): the real SQL of the
// directory with 808 to 814 and 829 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the real routes with their check
// of the person and of the administrator, with the switches off and on. Never a hosted database.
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
const [ANA, LUIS, MARTA, EVA, ADMIN] = [1, 2, 3, 4, 9].map(uid);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true" });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,DIRECTORIO_D1:globalThis.__dir}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({auth:{getClaims:async()=>({data:{claims:globalThis.__claims},error:null})}});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`,
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};export const notifyReservationReceived=async()=>{};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>null;export const safeGetUser=async()=>globalThis.__user;", "@/lib/directory/place-photo-store": "const m=new Map();const s={name:'supabase',put:async(k,b,t)=>{m.set(k,{bytes:b,contentType:t});return 'created';},get:async(k)=>m.get(k)??{bytes:new Uint8Array([1]),contentType:'image/webp'},remove:async()=>{}};export const uploadPlacePhotoStore=async()=>s;export const placePhotoStoreOf=async()=>s;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{Promise.resolve(p).catch(()=>{});};",
  "@/lib/directory/d1": "export const readDirectoryCopy=async(n)=>n==='place_page'?globalThis.__page:null;export const renewDirectoryPage=async()=>{};export const renewDirectoryPlace=async(id)=>{globalThis.__renewed.push(id);};export const hideFromDirectoryCopy=async()=>{};",
  "@/lib/directory/place-request-notice": "export const notifyPlaceRequestDecision=async()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
  "@/lib/edge-cache/clean-cache": "export const cleanCache=(f)=>f;",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;export const getLocale=async()=>'es';",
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
  const file = join(mkdtempSync(join(tmpdir(), "precios-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * from './src/lib/directory/d1/prices';export {unitPrice} from './src/lib/directory/d1/prices-copy';export {publicRpc} from './src/lib/edge-cache/public-rpc';
 export {pricesComparable,sectionHasProductPrices} from './src/lib/directory/price-availability-server';
 export {nationalFuelPrices} from './src/lib/directory/price-compare-server';export * as staff from './src/app/api/admin/directorio/route';export * as report from './src/app/api/lugar/[slug]/precios/reporte/route';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.precios.tables, AREAS = ["resenas", "negocio", "precios"], KEYS = AREAS.map((a) => app.AREAS[a].sync).concat("PRICES_D1_READ"), EVERY = app.AREA_NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
// It moves to supabase/migrations when it is applied.
const SQL829 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/829_price_copies.sql`).find((f) => existsSync(f));

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,email text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key,type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`); await pg.exec("grant select on dir_listings,dir_listing_saves to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await pg.exec(readFileSync("supabase/migrations/814_queue_contact_copies.sql", "utf8")); const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL829, "utf8")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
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
function d1(files = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0018_prices"]) {
  const sql = new DatabaseSync(":memory:");
  for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "precios") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "precios") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── Prices in every state, in places that are public and that are not ──
const PLACES = { 101: ["super-uno", "grocery"], 102: ["oculto", "grocery", "hidden"], 103: ["borrador", "grocery", "draft"], 104: ["cerrado", "grocery", "closed_permanently"], 105: ["bomba-uno", "fuel"], 106: ["farmacia", "pharmacy"], 107: ["sin-precios", "grocery"] };
const ITEMS = { 201: ["arroz", "grocery", "Arroz", 0.9], 202: ["frijoles", "grocery", "Frijoles \"Ñ\"", 3], 203: ["leche", "grocery", "leche", 1], 204: ["retirado", "grocery", "Producto retirado", 1, "false,false"], 205: ["con-receta", "medicine", "Con receta", 20, "true,true"], 206: ["super", "fuel", "Gasolina súper", 1], 207: ["gas-lp", "lpg", "Gas LP", 25], 208: ["venta-libre", "medicine", "Venta libre", 7] };
const DAY = "interval '1 day'";
/** One observation. `from`: days since it is valid; `left`: days until it is old. */
const obs = (n, item, place, price, { kind = "business", status = "published", confidence = { business: "business", user_report: "community" }[kind] ?? "official", from = 1, left = 20, to = null, who = null, note = null, evidence = false } = {}) =>
  `insert into price_observations(id,item_id,place_id,price,source_kind,source_id,source_ref,observed_at,valid_from,valid_to,stale_after,reporter_id,evidence_sha256,action_id,actor_id,moderation_status,confidence,moderation_note,moderated_by,superseded_by,created_at)
   values('${uid(n)}','${uid(item)}',${place ? `'${uid(place)}'` : "null"},${price},'${kind}','${{ business: "owner", user_report: "community", official_aresep: "aresep", official_meic: "meic" }[kind]}','Ref interna ${n}',now()-(${from})*${DAY},now()-(${from})*${DAY},${to === null ? "null" : `now()+(${to})*${DAY}`},now()+(${left})*${DAY},${who ? `'${who}'` : "null"},${evidence ? `'${"a".repeat(64)}'` : "null"},'${uid(n)}','${who ?? ADMIN}','${status}','${confidence}',${note ? `'${note}'` : "null"},${note ? `'${ADMIN}'` : "null"},${status === "superseded" ? `'${uid(301)}'` : "null"},now()-${n - 300}*interval '61.5 seconds')`;
const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,80) n;
insert into profiles(id,full_name,email,role) values('${ANA}','Ana Prueba','ana@correo.test','client'),('${LUIS}','Luis Dueño','luis@correo.test','professional'),('${MARTA}','Marta','marta@correo.test','client'),('${EVA}','Eva','eva@correo.test','client'),('${ADMIN}','Equipo','equipo@correo.test','admin');
${Object.entries(PLACES).map(([n, [slug, vertical, status = "published"]]) => `insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${uid(n)}','${slug}','Lugar ${n}','${vertical}','${status}','claimed')`).join(";")};
insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(401)}','${uid(101)}','${LUIS}','manager','${ADMIN}');
${Object.entries(ITEMS).map(([n, [slug, kind, name, qty, flags = "false,true"]]) => `insert into price_items(id,slug,kind,name,presentation,unit_base,unit_qty,rx_required,active) values('${uid(n)}','${slug}','${kind}','${name}','Bolsa',${kind === "fuel" ? "'l'" : "'kg'"},${qty},${flags})`).join(";")};
${[obs(301, 201, 101, 1249.55), obs(302, 201, 101, 990, { kind: "user_report", confidence: "community_verified", who: ANA, from: 0.5, left: 5 }), obs(303, 201, 101, 111.11, { status: "superseded", from: 9 }), obs(304, 201, 101, 222.22, { kind: "user_report", status: "pending", who: EVA, left: 5 }), obs(305, 201, 101, 333.33, { status: "rejected", note: "Nota del equipo" }),
    obs(306, 202, 101, 2000, { left: -3, from: 40 }), obs(307, 202, 101, 1900.5, { left: -9, from: 60 }), obs(308, 203, 101, 850, { from: 30, to: -2, left: -2, kind: "official_meic", evidence: true }), obs(309, 204, 101, 444.44), obs(310, 205, 106, 555.55), obs(311, 203, 101, 665.15, { from: -2 }),
    obs(312, 208, 106, 100), obs(313, 201, 102, 777.77), obs(314, 201, 103, 888.88), obs(315, 201, 104, 999.99), obs(316, 206, null, 741, { kind: "official_aresep" }), obs(317, 206, null, 730, { kind: "official_aresep", from: 3 }), obs(318, 207, null, 8130.25, { kind: "official_aresep", left: -1, from: 90 }),
    obs(319, 207, 105, 7999, { from: 5 }), obs(320, 203, 101, 123.45, { kind: "user_report", status: "pending", who: ANA, left: 6, evidence: true }), obs(321, 203, 101, 124.45, { kind: "user_report", status: "pending", who: MARTA, left: 6 }), obs(322, 203, 101, 125.45, { kind: "user_report", status: "pending", who: MARTA, left: 6 }),
    obs(323, 202, 102, 126.45, { kind: "user_report", status: "pending", who: MARTA, left: 6 }), obs(324, 202, 101, 127.45, { kind: "user_report", status: "pending", who: EVA, left: -1 }), obs(325, 202, 101, 128.45, { kind: "user_report", status: "rejected", who: EVA, note: "Nota del equipo" })].join(";")}`;
/** Prices that no public answer may ever carry: replaced, waiting, rejected, of a retired product, of a prescription, of tomorrow, or of a place that is not public. */
const HIDDEN = [111.11, 222.22, 333.33, 444.44, 555.55, 665.15, 777.77, 888.88, 999.99, 123.45, 124.45, 125.45, 126.45, 127.45, 128.45];
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]); await start(base.after);
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __claims: null, __page: null, __jar: jar(), __renewed: [] });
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
const plain = (x) => JSON.parse(JSON.stringify(x ?? null)), params = (slug) => ({ params: Promise.resolve({ slug }) });
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", origin: "https://site.test" }, body: JSON.stringify(body) }), get = (query = "") => new Request(`https://site.test/x?${query}`);
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
let actions = 0; const act = () => uid(900_000 + ++actions);
/** Who has the session, with a second step registered and passed unless `step` says otherwise. */
const as = (id, { factor = true, step = true, claimsOf = id } = {}) => {
  globalThis.__user = id ? { id, email: "x@correo.test", user_metadata: {}, factors: factor ? [{ factor_type: "totp", status: "verified" }] : [] } : null;
  globalThis.__claims = id ? { sub: claimsOf, aal: step ? "aal2" : "aal1", amr: [{ method: "password", timestamp: 1_700_000_000 }, ...(step ? [{ method: "totp", timestamp: 1_700_000_000 }] : [])] } : null;
};
const fromDatabase = async (work) => { const kept = process.env.PRICES_D1_READ; delete process.env.PRICES_D1_READ; try { return await work(); } finally { if (kept) process.env.PRICES_D1_READ = kept; } };
/** What a page shows, without the moment of the answer. */
const prices = async (slug) => { const r = await app.readPrices(client()).rpc("public_price_current", { p_place_slug: slug, p_item_slug: null }); assert.equal(r.error, null); const { asOf, ...rest } = plain(r.data) ?? { none: true }; assert.ok(rest.none || Math.abs(Date.now() - Date.parse(asOf)) < 60_000); return rest; };
const queue = async (status = "pending") => (await ok(await app.staff.GET(get(`queue=prices&status=${status}`)))).items;
const sorted = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
const sourceRows = async (t) => (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j);

test("the lists of tables and columns are the same; what is not published is not in the public list, and who reported, notes and receipts never leave the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='precios'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl); assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "text" ? "text" : d === "numeric" ? "num" : "id", `${tbl}.${c}`);
    for (const internal of ["reporter_id", "actor_id", "action_id", "moderated_by", "moderation_note", "evidence_media_id", "evidence_sha256"]) assert.ok(!cols.includes(internal), `${tbl}.${internal}`);
  }
  await fill(); const dump = (t) => JSON.stringify(globalThis.__d1.sql.prepare(`select * from ${t}`).all()), everything = TABLES.map(dump).join("");
  for (const secret of ["Nota del equipo", ANA, EVA, MARTA, ADMIN, "a".repeat(64), "333.33", "111.11", "128.45"]) assert.ok(!everything.includes(secret), secret);
  for (const waiting of ["222.22", "123.45", "124.45", "126.45"]) { assert.ok(!dump("price_published").includes(waiting), waiting); assert.ok(dump("price_report_queue").includes(waiting), waiting); }
  assert.ok(!dump("price_published").includes("Ref interna 301") && dump("price_published").includes("Ref interna 316"), "the reference only of an official price");
});

test("the first load copies every row with the same content, and every kind of change ends in the same rows", async () => {
  await fill(); for (const t of TABLES) { const want = await sourceRows(t); assert.ok(want.length > 5, t); assert.deepEqual(sorted(rowsOf(t)), sorted(want), t); }
  const notes = async () => (await pg.query("select tbl,count(*)::int n from area_sync_log where area='precios' group by 1 order by 1")).rows.map((r) => `${r.tbl} ${r.n}`);
  await admin("update price_items set updated_at=now(),revision=revision+1"); assert.deepEqual(await notes(), []);
  await admin(`update price_items set name='Arroz nuevo' where id='${uid(201)}';update price_items set active=false where id='${uid(208)}'`); assert.deepEqual(await notes(), ["price_items 2"]);
  await rpc("price_observation_moderate", { p_actor: ADMIN, p_input: { actionId: act(), observationId: uid(301), decision: "reject", note: "Ya no" } }); await rpc("price_observation_record", { p_actor: LUIS, p_input: { actionId: act(), itemSlug: "leche", placeSlug: "super-uno", price: 901.25, sourceKind: "business", observedAt: new Date().toISOString() } });
  await minute(); for (const t of TABLES) assert.deepEqual(sorted(rowsOf(t)), sorted(await sourceRows(t)), t); assert.ok(!rowsOf("price_published").some((r) => r.id === uid(301)));
});

test("every place and the national prices are the same with the copy, and none is asked to the database", async () => {
  await on(); const least = { "super-uno": 3, "bomba-uno": 2, farmacia: 1, "sin-precios": 0 };
  for (const slug of [...Object.keys(least), null]) { const want = await fromDatabase(() => prices(slug)); asked.length = 0; const got = await prices(slug); assert.deepEqual(asked, [], String(slug)); assert.deepEqual(got, want, String(slug)); assert.equal(got.items.length, slug ? least[slug] : 2); }
  const shop = Object.fromEntries((await prices("super-uno")).items.map((i) => [i.item.slug, i])), fuel = Object.fromEntries((await prices("bomba-uno")).items.map((i) => [i.item.slug, i]));
  assert.deepEqual([shop.arroz.current.price, shop.arroz.current.unitPrice, shop.arroz.current.confidence, shop.arroz.current.sourceRef], [1249.55, 1388.3889, "business", null], "the business before what people report");
  assert.deepEqual([shop.frijoles.current, shop.frijoles.lastKnown.price, shop.frijoles.lastKnown.staleReason], [null, 2000, "stale"]); assert.deepEqual([shop.leche.lastKnown.staleReason, shop.leche.lastKnown.hasEvidence], ["expired", true]);
  assert.deepEqual([fuel.super.current.price, fuel.super.current.regulated, fuel["gas-lp"].current.price, fuel["gas-lp"].current.regulated], [741, true, 7999, false]);
  // The three pages that ask: the place, the fuel stations (kept answer) and the comparator.
  asked.length = 0; const kept = await app.publicRpc("public_price_current", { p_place_slug: null, p_item_slug: null }, { freshSeconds: 600 }), again = await app.nationalFuelPrices(); assert.deepEqual(asked, []); for (const r of [kept.data, again]) assert.deepEqual(plain(r.items), (await prices(null)).items);
});

test("the price per unit is that of the database, to the last decimal", async () => {
  const cases = []; for (let i = 1; i <= 400; i++) cases.push([((i * 7919) % 9_999_999) / 100 + 0.01, ((i * 104729) % 99_999 + 1) / 10_000]); cases.push([0.01, 0.0001], [99_999_999.99, 0.0001], [99_999_999.99, 99_999_999.9999], [1, 3], [0.05, 1000], [741, 1]);
  for (const [p, q] of cases) assert.equal(app.unitPrice(+p.toFixed(2), +q.toFixed(4)), Number((await one("select round($1::numeric/$2::numeric,4) v", [p.toFixed(2), q.toFixed(4)])).v), `${p}/${q}`);
});

test("what is not published or not public comes out of no public read, off or on", async () => {
  const clean = async (what) => {
    for (const slug of [...Object.values(PLACES).map((p) => p[0]), "no-existe", null]) { const text = JSON.stringify(await prices(slug)); for (const n of HIDDEN) assert.ok(!text.includes(String(n)), `${what} ${slug} ${n}`); for (const secret of [ANA, EVA, MARTA, ADMIN, "Nota del equipo", "Ref interna 301", "Ref interna 302", uid(301), "reporter"]) assert.ok(!text.includes(secret), `${what} ${secret}`); }
    for (const slug of ["oculto", "borrador", "cerrado", "no-existe"]) assert.deepEqual(await prices(slug), { none: true }, `${what} ${slug}`);
    const offered = async (slug) => (await ok(await app.report.GET(get(), params(slug)))).items.map((i) => i.slug).sort(); assert.deepEqual(await offered("super-uno"), ["arroz", "frijoles", "leche", "venta-libre"], what); assert.deepEqual(await offered("farmacia"), ["arroz", "frijoles", "leche", "venta-libre"], "never one with a prescription");
    for (const slug of ["oculto", "borrador", "cerrado", "bomba-uno"]) assert.notEqual((await app.report.GET(get(), params(slug))).status, 200, slug);
  };
  await clean("off"); await on(); await clean("on"); asked.length = 0; await app.report.GET(get(), params("super-uno")); assert.deepEqual(asked, ["dir_place_public"], "the products from the copy");
  // Even if the copy held one that waits as published, a retired product or one with a prescription is not shown.
  await admin(`update price_items set active=false where id='${uid(201)}'`); await minute(); assert.ok(!(await prices("super-uno")).items.some((i) => i.item.slug === "arroz"));
  await admin(`update dir_places set status='hidden' where id='${uid(101)}'`); await minute(); assert.deepEqual(await prices("super-uno"), { none: true });
});

test("the queue of the team is the same with the copy, and a decision is seen at once in the queue and in the page", async () => {
  await on(); as(ADMIN);
  for (const s of ["pending", "published", "otro"]) { const want = await fromDatabase(() => queue(s)); asked.length = 0; const got = await queue(s); assert.deepEqual([...new Set(asked)], ["profiles"], s); assert.deepEqual(got, want, s); assert.ok(got.length); }
  assert.deepEqual((await queue()).map((r) => [r.price, r.similarReports, r.placeSlug]), [[126.45, 1, "oculto"], [125.45, 2, "super-uno"], [124.45, 2, "super-uno"], [123.45, 2, "super-uno"], [222.22, 2, "super-uno"]]); assert.ok(!JSON.stringify(await queue()).includes("mark"));
  const db = client(), door = app.readPriceQueue({ id: ADMIN }, db); for (const p_limit of [1, 2, 0, -4, 900, null]) { const a = { p_status: "pending", p_limit }; assert.deepEqual(plain((await door.rpc("dir_admin_price_queue", a)).data), plain((await db.rpc("dir_admin_price_queue", a)).data), String(p_limit)); }
  const decide = async (n, decision, expectedStatus) => ok(await app.staff.POST(post({ kind: "price", actionId: act(), observationId: uid(n), decision, reason: "Prueba del equipo", expectedStatus }))), same = async () => { asked.length = 0; const now = [await queue(), await queue("published"), await prices("super-uno")]; assert.deepEqual([...new Set(asked)], ["profiles"]); assert.deepEqual(now, await fromDatabase(async () => [await queue(), await queue("published"), await prices("super-uno")])); return now; };
  await decide(320, "publish", "pending"); let now = await same(); assert.ok(!now[0].some((r) => r.observationId === uid(320))); assert.equal(now[2].items.find((i) => i.item.slug === "leche").current.price, 123.45);
  await decide(320, "reject", "published"); now = await same(); assert.deepEqual(((c) => [c.price, c.confidence])(now[2].items.find((i) => i.item.slug === "leche").current), [124.45, "community_verified"], "the one that it confirmed stays, as in the database"); assert.equal((await app.staff.POST(post({ kind: "price", actionId: act(), observationId: uid(320), decision: "publish", expectedStatus: "pending" }))).status, 409);
  for (const a of AREAS) assert.equal(state("hold", a), "0", a);
});

test("a report waits: its person, others and the page do not see it, and the team does at once", async () => {
  await on(); as(EVA); const before = await prices("sin-precios"), today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date());
  const body = (actionId) => post({ actionId, itemSlug: "arroz", price: 1010, observedOn: today });
  as(null); assert.equal((await app.report.POST(body(act()), params("sin-precios"))).status, 401); assert.equal(rowsOf("price_report_queue").some((r) => r.price === 1010), false);
  as(EVA); assert.equal((await ok(await app.report.POST(body(act()), params("sin-precios")))).status, "pending"); assert.deepEqual(await prices("sin-precios"), before); assert.equal((await app.staff.GET(get("queue=prices"))).status, 403);
  as(ADMIN); asked.length = 0; assert.equal((await queue()).at(-1).price, 1010); assert.deepEqual([...new Set(asked)], ["profiles"]);
  as(EVA); for (const slug of ["oculto", "borrador", "bomba-uno"]) assert.notEqual((await app.report.POST(body(act()), params(slug))).status, 200, slug);
});

test("no queue and no decision for anyone but an administrator with the second step passed; the copy is not even opened", async () => {
  await on(); const dump = () => JSON.stringify(TABLES.map((t) => rowsOf(t))), before = dump();
  const CASES = { "without a session": [null], "a person": [ANA], "the owner of the business": [LUIS], "an administrator without the second step": [ADMIN, { step: false }], "one who never registered it": [ADMIN, { factor: false }], "with the proof of another account": [ADMIN, { claimsOf: ANA }], "an administrator whose account is closed": [ADMIN, {}, "update profiles set is_disabled=true where id="], "one who is no longer an administrator": [ADMIN, {}, "update profiles set is_disabled=false,role='client' where id="] };
  for (const [who, [id, how, sql]] of Object.entries(CASES)) {
    if (sql) await admin(`${sql}'${ADMIN}'`); as(id, how); globalThis.__d1.uses = 0; asked.length = 0;
    for (const s of ["pending", "published"]) { const r = await app.staff.GET(get(`queue=prices&status=${s}&actor=${ADMIN}`)); assert.equal(r.status, 403, who); assert.deepEqual(Object.keys(await r.json()).filter((k) => !["error", "reason"].includes(k)), []); }
    assert.equal((await app.staff.POST(post({ kind: "price", actionId: act(), observationId: uid(320), decision: "publish", expectedStatus: "pending" }))).status, 403, who); assert.equal(globalThis.__d1.uses, 0, who); assert.ok(asked.every((x) => x === "profiles"), who);
  }
  await minute(); assert.equal(dump(), before); for (const nobody of [null, undefined, {}, { id: "" }]) assert.throws(() => app.readPriceQueue(nobody, client()), /administrators only/);
});

test("only the door reads these lists, the queue only from the route of the team, and every write of the site copies", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]), who = (re) => files.filter(([f, t]) => re.test(t) && !f.startsWith("lib/data-d1/")).map(([f]) => f).sort();
  assert.deepEqual(who(/prices-copy'/), ["lib/directory/d1/comparator-copy.ts", "lib/directory/d1/prices.ts"]); assert.deepEqual(who(/price_published/), ["lib/directory/d1/comparator-copy.ts", "lib/directory/d1/prices-copy.ts"]); assert.deepEqual(who(/price_report_queue/), ["lib/directory/d1/prices-copy.ts"]); assert.deepEqual(who(/readPriceQueue\(admin,db\)/), ["app/api/admin/directorio/route.ts"]);
  assert.deepEqual(who(/(readArea|queryArea)\(\s*'precios'/), ["app/api/lugar/[slug]/precios/reporte/route.ts", "lib/directory/d1/prices-copy.ts"]);
  // The queue is not in the functions of the public door, and no page asks for the prices around it.
  const copy = files.find(([f]) => f === "lib/directory/d1/prices-copy.ts")[1]; assert.ok(!copy.slice(copy.indexOf("export const currentPrices"), copy.indexOf("/** dir_admin_price_queue")).includes("price_report_queue"));
  for (const [f, t] of files) for (const m of t.matchAll(/.*rpc\('(?:public_price_current|dir_admin_price_queue)'.*/g)) assert.match(m[0], /readPrices\(|readPriceQueue\(/, f); assert.match(files.find(([f]) => f.includes("precios/reporte"))[1], /writeArea\(\['precios','comparador'\],\(\)=>db\.rpc\('price_observation_record'/);
  for (const k of ["PRICES_D1_SYNC", "PRICES_D1_READ"]) assert.ok(readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8").includes(`${k}: \${{ vars.${k} }}`)); assert.match(readFileSync("scripts/cloudflare/data-d1-binding.mjs", "utf8"), /"PRICES"/);
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(), team = { id: ADMIN }; assert.equal(app.readPrices(db), db); assert.equal(app.readPriceQueue(team, db), db); assert.equal(await app.pricesFromCopy("public_price_current", {}), null);
  process.env.PRICES_D1_READ = "1"; assert.equal(app.readPrices(db), db); process.env.PRICES_D1_SYNC = process.env.REVIEWS_D1_SYNC = "1"; assert.equal(app.readPrices(db), db, "the sources are needed too"); KEYS.forEach((k) => delete process.env[k]);
  as(ADMIN); asked.length = 0; await queue(); await prices("super-uno"); await app.nationalFuelPrices(); assert.deepEqual(asked, ["profiles", "dir_admin_price_queue", "public_price_current", "public_price_current"]); asked.length = 0; await app.report.GET(get(), params("super-uno")); assert.deepEqual(asked, ["dir_place_public", "price_items"]); assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or one that it needs: the database answers", async () => {
  await on(); as(ADMIN); const read = async () => { asked.length = 0; assert.equal((await prices("super-uno")).items.length, 3); assert.equal((await queue()).length, 5); return asked.filter((x) => x !== "profiles").length === 0; }; assert.equal(await read(), true);
  for (const area of AREAS) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); setState(k, good, area); assert.equal(await read(), true); }
  globalThis.__d1.sql.exec("delete from dir_data_sources"); asked.length = 0; assert.equal((await prices("super-uno")).items.length, 3); assert.deepEqual(asked, ["public_price_current"], "without its source it is not answered");
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("if copying fails, a price that the team rejected is not shown by the copy: the database answers until the next minute", async () => {
  await on(); as(ADMIN); const db = globalThis.__db; globalThis.__db = { ...db, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  await ok(await app.staff.POST(post({ kind: "price", actionId: act(), observationId: uid(302), decision: "reject", reason: "Prueba del equipo", expectedStatus: "published" }))); globalThis.__db = db; asked.length = 0;
  assert.ok(!(await queue("published")).length); assert.ok(asked.includes("dir_admin_price_queue")); for (const a of AREAS) setState("hold", Math.max(0, Number(state("hold", a)) - 1000), a); await minute(); asked.length = 0; assert.ok(!(await queue("published")).length); assert.ok(!asked.includes("dir_admin_price_queue"));
});

test("with the switches on before 829 or 0018 exist, everything answers from the database", async () => {
  const works = async (what) => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(AREAS.slice(0, 2)); await app.syncArea(globalThis.__d1, rpc, "precios", HOST).catch(() => {}); assert.notEqual(state("complete"), "1", what); as(ADMIN); asked.length = 0; assert.equal((await prices("super-uno")).items.length, 3, what); assert.equal((await queue()).length, 5, what); assert.ok(asked.includes("public_price_current") && asked.includes("dir_admin_price_queue"), what); await ok(await app.staff.POST(post({ kind: "price", actionId: act(), observationId: uid(320), decision: "reject", reason: "Prueba del equipo", expectedStatus: "pending" }))); assert.equal((await queue()).length, 4, what); };
  globalThis.__d1 = d1(["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions"]); await works("without 0018"); app = await bundle(SOURCE);
  await start(base.before); globalThis.__db = client(); globalThis.__d1 = d1(); await works("without 829");
});

test("the browser roles cannot read any of this, and undoing 829 removes it and leaves prices and the other areas working", async () => {
  await on(); for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const t of TABLES) await assert.rejects(pg.query(`select * from ${t}`), /permission denied/, `${role} ${t}`); await assert.rejects(pg.query("select area_sync_rows('price_published','{}')"), /permission denied/); }
  await pg.exec("reset role;set role service_role"); for (const t of TABLES.slice(1)) await assert.rejects(pg.query(`delete from ${t}`), /permission denied|cannot delete/, t);
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/829_price_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgname like 'area_sync%' and c.relname in('price_items','price_observations'))+(select count(*) from area_sync_tables where area='precios')+(select count(*) from area_sync_state where area='precios')+(select count(*) from pg_class where relname in('price_published','price_report_queue')) n")).n), 0);
  await admin(`update price_items set name='Otro nombre' where id='${uid(201)}';update dir_places set name='Otro lugar' where id='${uid(101)}'`); assert.equal((await app.syncArea(globalThis.__d1, rpc, "resenas", HOST)).reason, undefined); assert.ok(rowsOf("dir_places").some((p) => p.name === "Otro lugar"));
});

test("whether there is something to compare, and whether a section has prices: the same answer from the copy and from the database", async () => {
  await pg.exec("reset role"); await pg.exec("set session_replication_role=replica");
  for (const n of ["279", "290", "761", "797"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  // Twelve shops; the products are in the catalogue, except the last one.
  await pg.exec(`${Array.from({ length: 12 }, (_, i) => `insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${uid(501 + i)}','tienda-${i}','Tienda ${i}','hardware','published','claimed')`).join(";")};
   insert into price_catalog(item_id,category,search_norm,source_id) select id,'granos',slug,'owner' from price_items where slug<>'leche';set session_replication_role=origin;set role service_role`);
  const ask = async (work) => { asked.length = 0; const answer = await work(); return { answer, asked: [...asked] }; };
  let seen = 0;
  /** Off and on, always from a new application: a failure is remembered for a minute. */
  const both = async (what, comparable, hardware) => {
    seen++;
    for (const mode of ["off", "on"]) {
      EVERY.forEach((k) => delete process.env[k]); app = await bundle(SOURCE);
      if (mode === "on") { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); await minute(); }
      const [a, b, c] = [await ask(() => app.pricesComparable()), await ask(() => app.sectionHasProductPrices("ferreterias")), await ask(() => app.sectionHasProductPrices("restaurantes"))];
      assert.deepEqual([a.answer, b.answer, c.answer], [comparable, hardware, false], `${what} ${mode}`);
      assert.deepEqual(b.asked, mode === "on" ? [] : ["price_places_count"], `${what} ${mode}`);
      if (mode === "on" && !comparable) assert.ok(what === "not in the catalogue" ? a.asked.includes("public_price_overview") : !a.asked.includes("public_price_overview"), what);
    }
  };
  const add = (sql) => admin(`set session_replication_role=origin;${[sql].flat().join(";")}`);
  await both("one shop for each product", false, false);
  await add([obs(603, 202, 102, 10), obs(604, 202, 501, 11), obs(605, 202, 502, 12, { from: 40 }), obs(606, 202, 503, 12, { status: "pending", kind: "user_report", who: ANA }), obs(607, 202, 504, 12, { from: -1 }), obs(608, 202, 505, 12, { to: -0.1 })]);
  await both("the second shop is hidden, or its price is old, waits, is of tomorrow or ended", false, false);
  await add([obs(601, 203, 501, 10), obs(602, 203, 101, 11)]); await both("not in the catalogue", false, false);
  await add(Array.from({ length: 9 }, (_, i) => obs(620 + i, 208, 501 + i, 5 + i))); await both("nine shops with prices", true, false);
  await add(obs(640, 208, 510, 5)); await both("ten shops with prices", true, true);
  await admin("update dir_places set status='hidden' where slug='tienda-9'"); await both("one of the ten is hidden", true, false);
  assert.equal(seen, 6);
  // Old copy: the database answers.
  setState("fresh_at", 1); assert.equal((await ask(() => app.sectionHasProductPrices("ferreterias"))).asked[0], "price_places_count");
});
