// Run: node --test tests/direct-chat/resenas-d1.test.mjs
// The reviews of the directory from their private copy (docs/infra/resenas-d1.md): the real SQL of migrations 270 to 277, 604 and
// 720 with 808, 809, 810 and 812 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own
// routes and pages with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, LUIS, MARTA, EVA, ADMIN] = [1, 2, 3, 4, 9].map(uid), PLACE = uid(101), HASH = "a".repeat(64);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true", DIR_VISITOR_PEPPER: "pepper-for-tests-only-0123456789abcdef" });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "@/lib/contact/no-response-server": "export const responseStanding=async()=>new Map();export const contactPaused=async()=>false;export const afterFollowupAnswer=async()=>{};export const reporterCounts=async()=>new Map();",
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const livePerson=async()=>null,liveSession=async()=>null,liveSessionOf=async()=>null;export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/session-mfa": "export const sessionClosed=async()=>Boolean(globalThis.__closed);", "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/reviews/resena-primero": "export const resenarLugarPrimero=async()=>null;",
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};",
  "@/lib/edge-cache/public-rpc": "export const publicRpc=(n,a)=>globalThis.__db.rpc(n,a);export const publicValue=async()=>[];",
  "@/lib/directory/d1": "export const readDirectoryCopy=async(n)=>n==='place_page'?globalThis.__page:null;export const renewDirectoryPage=async()=>{};export const hideFromDirectoryCopy=async()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : /^@\/components\//.test(a.path) ? { path: a.path, namespace: "component" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
  // The pages are called, not drawn: every component is an empty one that keeps its name.
  b.onLoad({ filter: /.*/, namespace: "component" }, (a) => {
    const file = ["tsx", "ts"].map((x) => a.path.replace("@/", "src/") + `.${x}`).find((f) => existsSync(f)), names = new Set();
    for (const m of readFileSync(file, "utf8").matchAll(/^export\s+(?:async\s+)?(?:const|function)\s+([\w,=' ]+)|^export\s*\{([^}]+)\}/gm)) for (const n of (m[2] ?? m[1].split("=")[0]).split(",")) names.add(n.trim().split(/\s+as\s+/).at(-1));
    return { contents: [...names].filter((n) => /^\w+$/.test(n)).map((n) => `export const ${n}=Object.assign(()=>[],{part:"${n}"});`).join("") };
  });
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "resenas-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {readArea,refreshAreas,writeArea} from './src/lib/data-d1';
 export {readReviews,reviewStarsFromCopy,reviewsByFromCopy} from './src/lib/directory/d1/reviews';
 export * as list from './src/app/api/lugar/[slug]/resenas/route';export * as vote from './src/app/api/lugar/[slug]/resenas/votos/route';
 export * as contact from './src/app/api/lugar/[slug]/contacto/route';export * as react from './src/app/api/review-reactions/route';export * as reply from './src/app/api/negocio/respuestas/route';
 export * as proReply from './src/app/api/pro/review-replies/route';export * as staff from './src/app/api/admin/directorio/route';
 export {default as placePage} from './src/app/[locale]/negocios/[slug]/page';export {default as businessPage} from './src/app/[locale]/dashboard/negocio/resenas/page';
 export {default as mePage} from './src/app/[locale]/yo/page';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.resenas.tables;

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table moderation_restrictions(user_id uuid,expires_at timestamptz);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`);
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
const SQL_JSON = new Set(["p_input", "p_after"]);
/** The part of supabase-js that these routes use. Every request is written down; the errors are those of the database. */
function client() {
  const wrong = (e) => ({ data: null, count: null, error: { message: e.message, code: e.code, hint: e.hint } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, single = false;
    const cond = (c, op, v) => { args.push(v); where.push(`t.${c} ${op} $${args.length}`); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), neq: (c, v) => cond(c, "<>", v), gte: (c, v) => cond(c, ">=", v), lt: (c, v) => cond(c, "<", v),
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; }, is(c) { where.push(`t.${c} is null`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      async run() {
        asked.push(table);
        const w = where.length ? ` where ${where.join(" and ")}` : "";
        try {
          if (o.head) return { data: null, count: Number((await pg.query(`select count(*) n from public.${table} t${w}`, args)).rows[0].n), error: null };
          const pick = cols.split(/,(?![^(]*\))/).map((c) => c.trim()).map((c) => (/^dir_places/.test(c) ? `'dir_places',(select jsonb_build_object('name',p.name,'slug',p.slug) from public.dir_places p where p.id=t.place_id)` : `'${c}',t.${c}`));
          const rows = (await pg.query(`select jsonb_build_object(${pick}) j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).rows.map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null, count: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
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
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k) => globalThis.__d1.sql.prepare("select v from copy_state where area='resenas' and k=?").get(k)?.v;
const setState = (k, v) => globalThis.__d1.sql.prepare("update copy_state set v=? where area='resenas' and k=?").run(String(v), k);

const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", phone: "2222-3333", email: "dueno@correo.test", claim_status: "claimed", ...extra }; return `insert into dir_places(${Object.keys(p)}) values(${Object.values(p).map((v) => `'${v}'`)})`; };
const R = (n) => uid(1000 + n);
const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,80) n;
insert into profiles(id,full_name) values('${ANA}','Ana Prueba'),('${LUIS}','Luis Dueño'),('${MARTA}','Marta Antes'),('${EVA}','Eva Otra');
update dir_verticals set requires_license=true where id='pharmacy';update dir_verticals set active=false where id='grocery';
${place(101, "soda-uno")};${place(102, "soda-dos")};${place(103, "oculto", { status: "hidden" })};${place(104, "cerrado", { status: "closed_permanently" })};${place(105, "farmacia", { vertical_id: "pharmacy" })};${place(106, "super", { vertical_id: "grocery" })};${place(107, "borrador", { status: "draft" })};
insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(201)}','${PLACE}','${LUIS}','manager','${ADMIN}'),('${uid(202)}','${uid(103)}','${LUIS}','manager','${ADMIN}');
insert into dir_place_managers(id,place_id,user_id,role,granted_by,status,revoked_at,revoke_reason) values('${uid(203)}','${PLACE}','${MARTA}','manager','${ADMIN}','revoked',now(),'left');
insert into dir_place_contacts(id,place_id,channel,visitor_hash) values('${uid(301)}','${PLACE}','whatsapp','${HASH}');
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,created_at)
 select ('00000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,'${PLACE}',('00000000-0000-4000-8000-'||lpad((10+n)::text,12,'0'))::uuid,'Persona '||n,(1+n%9)/2.0,'Comentario "'||n||'" ñ',timestamptz '2026-05-01 10:00:00+00'+(n/2)*interval '1.5 hours'+(n%3)*interval '0.1 seconds' from generate_series(1,45) n;
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,created_at) select x.*,now()-row_number() over()*interval '1 hour' from(values('${R(100)}'::uuid,'${PLACE}'::uuid,'${ANA}'::uuid,'Ana Prueba',4.5,'La mía'),('${R(101)}'::uuid,'${uid(103)}'::uuid,'${ANA}'::uuid,'Ana Prueba',3,'En un lugar oculto'),('${R(102)}'::uuid,'${uid(104)}'::uuid,'${ANA}'::uuid,'Ana Prueba',2,'En uno cerrado'),('${R(103)}'::uuid,'${uid(105)}'::uuid,'${ANA}'::uuid,'Ana Prueba',2,'En la farmacia'),('${R(104)}'::uuid,'${uid(106)}'::uuid,'${ANA}'::uuid,'Ana Prueba',2,'En el súper')) x;
insert into dir_reviews(id,place_id,guest_contact_id,guest_visitor_hash,author_name_snapshot,rating,comment) values('${R(105)}','${PLACE}','${uid(301)}','${HASH}','Visita sin cuenta',5,'Desde el teléfono');
insert into dir_review_helpful_votes(review_id,voter_id,active) select id,'${EVA}',true from dir_reviews where rating>3 and place_id='${PLACE}';insert into dir_review_helpful_votes(review_id,voter_id,active) values('${R(3)}','${ANA}',true),('${R(4)}','${ANA}',false);
insert into review_reactions(review_kind,review_id,user_id,reaction) values('place','${R(100)}','${EVA}','uy'),('place','${R(100)}','${EVA}','gracias'),('place','${R(100)}','${MARTA}','gracias'),('place','${R(5)}','${ANA}','me_encanta'),('pro','${R(5)}','${EVA}','uy');
select dir_review_reply_write('${LUIS}',null,'{"actionId":"${uid(401)}","reviewId":"${R(100)}","reply":"Gracias por venir","replyRevision":0}');select dir_review_reply_write('${LUIS}',null,'{"actionId":"${uid(402)}","reviewId":"${R(100)}","reply":"Gracias por su visita","replyRevision":1}');
select dir_review_reply_write('${LUIS}',null,'{"actionId":"${uid(403)}","reviewId":"${R(7)}","reply":"Respuesta que se oculta","replyRevision":0}');
select dir_admin_review_moderate('${ADMIN}','{"actionId":"${uid(404)}","reviewId":"${R(7)}","target":"reply","decision":"hide","reason":"No cumple las pautas","expectedStatus":"published"}');
select dir_admin_review_moderate('${ADMIN}','{"actionId":"${uid(405)}","reviewId":"${R(8)}","target":"review","decision":"hide","reason":"Datos personales","expectedStatus":"published"}');`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const KEYS = ["REVIEWS_D1_SYNC", "REVIEWS_D1_READ"];
beforeEach(async () => {
  KEYS.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null, __page: null, __jar: jar() });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const minute = () => app.syncArea(globalThis.__d1, rpc, "resenas", HOST);
async function fill() {
  for (let i = 0; i < 5 && state("complete") !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, "resenas", HOST, () => t)).reason, undefined); }
  setState("fresh_at", Date.now()); asked.length = 0;
}
const on = async () => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const mine = (l) => l.filter((x) => !x.startsWith("area_sync"));
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));
/** The same question to the database and to the copy; the copy must not ask the database. */
const same = async (name, args) => {
  const want = await client().rpc(name, args); assert.equal(want.error, null, want.error?.message); asked.length = 0;
  const got = await app.readReviews(client()).rpc(name, args);
  assert.deepEqual(asked, [], `${name} ${JSON.stringify(args)} asked the database`); assert.deepEqual(plain(got.data), plain(want.data), JSON.stringify(args));
  return plain(got.data);
};
const params = (slug) => ({ params: Promise.resolve({ slug }) });
const post = (body) => new Request("https://site.test/x", { method: "POST", body: JSON.stringify(body) });
const as = (id) => { globalThis.__user = id ? { id, user_metadata: {} } : null; };

test("the three lists of tables and columns are the same, and nothing private of a guest or a place is among them", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='resenas'")).rows;
  assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows)
      assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : ["integer", "bigint", "numeric"].includes(d) ? "num" : d === "text" ? "text" : "id", `${tbl}.${c}`);
  }
  await fill();
  const all = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all()));
  for (const secret of [HASH, uid(301), "dueno@correo.test", "2222-3333"]) assert.ok(!all.includes(secret), secret);
});

test("the first load copies every row with the same content, and counts both sides", async () => {
  await fill();
  const sort = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
  for (const t of TABLES) {
    const want = (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j);
    assert.ok(want.length > 1, t); assert.deepEqual(sort(rowsOf(t)), sort(want), t);
    const c = JSON.parse(state(`compared_${t}`)); assert.deepEqual([c.source, c.copy], [want.length, want.length], t);
  }
});

test("only a change in what is copied is noted; a change made with SQL arrives in the next minute", async () => {
  await fill();
  await admin("update dir_places set phone='8888-9999',updated_at=now()");
  assert.equal(Number((await one("select count(*) n from area_sync_log")).n), 0);
  await admin(`update dir_places set name='Otro nombre' where slug='soda-dos';update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='staff' where id='${uid(201)}'`);
  assert.equal(Number((await one("select count(*) n from area_sync_log")).n), 2);
  await minute();
  assert.equal(rowsOf("dir_places").find((p) => p.slug === "soda-dos").name, "Otro nombre"); assert.equal(rowsOf("dir_place_managers").find((m) => m.id === uid(201)).status, "revoked");
});

test("the copy answers as the functions of the database: every order, page and person", async () => {
  await on();
  for (const actor of [null, ANA, LUIS, MARTA, EVA]) for (const p_sort of ["recientes", "mejor", "peor", "utiles"]) for (const p_after of [null, { offset: 0 }, { offset: 20 }, { offset: 40 }, { offset: 500 }])
    await same("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort, p_after, p_actor: actor });
  let after = null, pages = 0; do { const r = await same("dir_place_reviews_public", { p_slug: "soda-uno", p_after: after }); after = r.nextCursor; pages++; } while (after); assert.equal(pages, 3);
  for (const slug of ["soda-dos", "cerrado"]) { await same("dir_place_reviews_sorted", { p_slug: slug, p_sort: "recientes", p_after: null, p_actor: ANA }); await same("dir_place_reviews_public", { p_slug: slug, p_after: null }); }
  for (const p_actor of [ANA, LUIS, EVA]) for (const p_slug of ["soda-uno", "soda-dos", "oculto"]) await same("dir_review_mine", { p_actor, p_slug });
  for (const p_actor of [ANA, LUIS, MARTA, EVA]) for (const p_slug of ["soda-uno", "soda-dos", "oculto"]) await same("dir_review_reply_targets", { p_actor, p_slug });
  const ids = [R(100), R(5), R(8), R(9), uid(999)];
  for (const p_actor of [null, ANA, EVA, MARTA]) await same("review_reaction_counts", { p_kind: "place", p_ids: ids, p_actor });
  const stars = (await one(`select array[count(*) filter(where rating<1.5),count(*) filter(where rating>=1.5 and rating<2.5),count(*) filter(where rating>=2.5 and rating<3.5),count(*) filter(where rating>=3.5 and rating<4.5),count(*) filter(where rating>=4.5)]::int[] s from dir_reviews where place_id='${PLACE}' and moderation_status='published'`)).s;
  assert.deepEqual(await app.reviewStarsFromCopy(PLACE), stars);
});

test("a place that is not public, and what the copy does not know, goes to the database", async () => {
  await on();
  const ask = async (name, args) => { asked.length = 0; const r = await app.readReviews(client()).rpc(name, args); assert.deepEqual(asked, [name]); return r; };
  for (const slug of ["oculto", "farmacia", "super", "borrador", "no-existe", "NO VALE"]) {
    assert.equal((await ask("dir_place_reviews_sorted", { p_slug: slug, p_sort: "recientes", p_after: null, p_actor: ANA })).data, null, slug);
    assert.equal((await ask("dir_place_reviews_public", { p_slug: slug, p_after: null })).data, null, slug);
    assert.equal((await app.list.GET(new Request("https://site.test/x?orden=recientes"), params(slug))).status, 404);
  }
  assert.equal((await ask("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort: "otro", p_after: null, p_actor: null })).error.code, "22023");
  assert.equal((await ask("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort: "mejor", p_after: { offset: -1 }, p_actor: null })).error.code, "22023");
  assert.equal((await ask("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort: "mejor", p_after: null, p_actor: "' or 1=1" })).error.code, "22P02");
  await ask("review_reaction_counts", { p_kind: "pro", p_ids: [R(5)], p_actor: null }); await ask("dir_review_submit", { p_actor: null, p_input: {} });
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readReviews(db), db); assert.equal(app.readArea("resenas", db), db);
  process.env.REVIEWS_D1_READ = "1"; assert.equal(app.readReviews(db), db, "reading needs the copy to be kept too"); delete process.env.REVIEWS_D1_READ;
  as(EVA); await app.vote.POST(post({ reviewId: R(1), helpful: true }), params("soda-uno")); assert.deepEqual(asked, ["profiles", "dir_review_helpful_vote"]);
  asked.length = 0; await app.list.GET(new Request("https://site.test/x?orden=utiles"), params("soda-uno")); assert.deepEqual(asked, ["dir_place_reviews_sorted"]);
  asked.length = 0; globalThis.__admin = { id: ADMIN }; await app.staff.POST(post({ kind: "review", actionId: uid(500), reviewId: R(1), target: "review", decision: "hide", reason: "No cumple", expectedStatus: "published" })); assert.deepEqual(asked, ["dir_admin_review_moderate"]);
  assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing: the database answers", async () => {
  await on(); const read = async () => { asked.length = 0; const r = await app.readReviews(client()).rpc("dir_place_reviews_public", { p_slug: "soda-uno", p_after: null }); assert.equal(r.data.items.length, 20); return asked.length === 0; };
  assert.equal(await read(), true);
  for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "9"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k); setState(k, bad); assert.equal(await read(), false, k); setState(k, good); assert.equal(await read(), true); }
  const real = globalThis.__d1; let tries = 0; globalThis.__d1 = { prepare: real.prepare, batch: async () => { tries++; throw new Error("down"); } };
  assert.equal(await read(), false); assert.equal(await read(), false); assert.equal(tries, 1, "rests after a failure");
  globalThis.__d1 = undefined; assert.equal(await read(), false);
});

// ── Writing: the database first, then the copy, before the answer ──
const view = async (actor, sort = "recientes") => { asked.length = 0; const r = await same("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort: sort, p_after: null, p_actor: actor }); return r; };
const find = async (id, actor) => { for (const offset of [0, 20, 40]) { const hit = (await same("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort: "recientes", p_after: { offset }, p_actor: actor })).items.find((x) => x.id === id); if (hit) return hit; } return null; };
test("whoever writes sees it at once: review, edit, guest, vote, reaction, reply and moderation", async () => {
  await on(); as(EVA);
  const before = (await view(EVA)).summary.count, send = (rating, comment) => app.list.POST(post({ actionId: crypto.randomUUID(), rating, comment }), params("soda-uno"));
  assert.equal((await send(1, "Muy lento todo")).status, 200);
  let v = await view(EVA); assert.deepEqual([v.items[0].comment, v.items[0].mine, v.summary.count], ["Muy lento todo", true, before + 1]);
  assert.equal((await send(3, "Mejoró bastante")).status, 200);
  v = await view(EVA); assert.deepEqual([v.items[0].comment, v.items[0].edited, v.items[0].rating, v.summary.count], ["Mejoró bastante", true, 3, before + 1]);
  await app.vote.POST(post({ reviewId: R(1), helpful: true }), params("soda-uno")); assert.deepEqual([(await find(R(1), EVA)).helpful, (await find(R(1), EVA)).votedByMe], [1, true]);
  await app.vote.POST(post({ reviewId: R(1), helpful: false }), params("soda-uno")); assert.deepEqual([(await find(R(1), EVA)).helpful, (await find(R(1), EVA)).votedByMe], [0, false]);
  const reactions = async () => (await same("review_reaction_counts", { p_kind: "place", p_ids: [R(1)], p_actor: EVA }))[R(1)];
  await app.react.POST(post({ kind: "place", reviewId: R(1), reaction: "gracias", on: true })); assert.deepEqual(await reactions(), { gracias: 1, me_encanta: 0, uy: 0, mine: ["gracias"] });
  await app.react.POST(post({ kind: "place", reviewId: R(1), reaction: "gracias", on: false })); assert.deepEqual((await reactions()).mine, []);
  as(null); globalThis.__jar = jar(); assert.equal((await app.contact.POST(post({ channel: "whatsapp" }), params("soda-uno"))).status, 200); const cookies = globalThis.__jar.getAll().length;
  const guest = await app.list.POST(post({ actionId: crypto.randomUUID(), rating: 5, comment: "Sin cuenta, muy bien", authorName: "Visita Dos" }), params("soda-uno")); assert.equal(guest.status, 200);
  const seen = await find((await guest.json()).reviewId, null); assert.deepEqual([seen.guest, seen.name, seen.mine], [true, "Visita Dos", false]);
  as(LUIS);
  assert.equal((await app.reply.POST(post({ actionId: uid(501), reviewId: R(1), reply: "Con gusto", replyRevision: 0 }))).status, 200); assert.equal((await find(R(1), LUIS)).ownerReply.text, "Con gusto");
  assert.equal((await app.proReply.POST(post({ actionId: uid(502), reviewId: R(1), reply: "Con mucho gusto", replyRevision: 1 }))).status, 200);
  const r = (await find(R(1), null)).ownerReply; assert.deepEqual([r.text, r.edited, typeof r.editedAt], ["Con mucho gusto", true, "string"]);
  globalThis.__admin = { id: ADMIN };
  assert.equal((await app.staff.POST(post({ kind: "review", actionId: uid(503), reviewId: R(1), target: "review", decision: "hide", reason: "Datos personales", expectedStatus: "published" }))).status, 200);
  assert.equal(await find(R(1), null), null); assert.equal((await view(null)).summary.count, before + 1);
  assert.equal(state("hold"), "0"); assert.equal(globalThis.__jar.getAll().length, cookies);
});

test("the copy is held back before the write; if copying fails the database answers until the next minute", async () => {
  await on(); let during;
  await app.writeArea("resenas", async () => { during = state("hold"); }); assert.notEqual(during, "0", "a Worker that stops here leaves it held back"); assert.equal(state("hold"), "0");
  await assert.rejects(app.writeArea("resenas", async () => { await admin(`update dir_reviews set comment='Se guardó' where id='${R(2)}'`); throw new Error("timeout"); }), /timeout/);
  assert.equal(rowsOf("dir_reviews").find((r) => r.id === R(2)).comment, "Se guardó", "an error may have been saved");
  const db = globalThis.__db; globalThis.__db = { from: db.from, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  as(EVA); await app.vote.POST(post({ reviewId: R(1), helpful: true }), params("soda-uno")); globalThis.__db = db;
  const read = async () => { asked.length = 0; const r = await app.list.GET(new Request("https://site.test/x?orden=utiles"), params("soda-uno")); assert.equal(r.status, 200); return [...asked]; };
  assert.deepEqual(await read(), ["dir_place_reviews_sorted"]);
  setState("hold", Number(state("hold")) - 1000); await minute(); assert.deepEqual(await read(), []); assert.equal((await find(R(1), EVA)).votedByMe, true);
});

test("when the copy neither takes the change nor can be held back, whoever wrote reads from the database", async () => {
  await on(); const real = globalThis.__d1;
  globalThis.__d1 = { ...real, prepare: (t) => (/^\s*select/i.test(t) ? real.prepare(t) : (() => { const no = { bind: () => no, run: async () => { throw new Error("read only"); }, now: () => { throw new Error("read only"); } }; return no; })()) };
  as(EVA); assert.equal((await app.vote.POST(post({ reviewId: R(1), helpful: true }), params("soda-uno"))).status, 200);
  const read = async () => { asked.length = 0; await app.readReviews(client()).rpc("dir_place_reviews_public", { p_slug: "soda-uno", p_after: null }); return asked.length; };
  assert.equal(globalThis.__jar.has("ccr_escritura"), true); assert.equal(await read(), 1);
  globalThis.__jar = jar(); assert.equal(await read(), 0, "only that person");
});

// ── Permissions: the copy has none of its own ──
test("another account, an inactive manager and nobody cannot read what is private", async () => {
  await on(); const reader = app.readReviews(client());
  for (const p_actor of [ANA, MARTA, EVA]) assert.equal((await reader.rpc("dir_review_reply_targets", { p_actor, p_slug: "soda-uno" })).data, null, p_actor);
  assert.equal((await reader.rpc("dir_review_reply_targets", { p_actor: LUIS, p_slug: "soda-dos" })).data, null, "a manager of another place");
  const hers = (await reader.rpc("dir_review_mine", { p_actor: ANA, p_slug: "soda-uno" })).data; assert.equal(hers.reviewId, R(100));
  for (const p_actor of [LUIS, MARTA, EVA]) assert.equal((await reader.rpc("dir_review_mine", { p_actor, p_slug: "soda-uno" })).data, null);
  assert.deepEqual(asked, [], "all of it was answered by the copy");
  assert.deepEqual((await app.reviewsByFromCopy(EVA, 50)), []); assert.equal((await app.reviewsByFromCopy(ANA, 50)).length, 5);
  // The person comes from the session: what the browser says does not count.
  as(EVA); const got = await (await app.list.GET(new Request(`https://site.test/x?orden=recientes&p_actor=${ANA}&actor=${ANA}`), params("soda-uno"))).json(); assert.ok(got.items.every((i) => !i.mine));
  as(null); const open = await (await app.list.GET(new Request("https://site.test/x?orden=utiles"), params("soda-uno"))).json(); assert.ok(open.canVote === false && open.items.every((i) => !i.mine && !i.votedByMe));
  // No public answer carries an account, a hidden review or a hidden reply.
  const text = JSON.stringify([got, open, (await reader.rpc("dir_place_reviews_public", { p_slug: "soda-uno", p_after: null })).data, (await reader.rpc("review_reaction_counts", { p_kind: "place", p_ids: [R(100), R(8)], p_actor: EVA })).data]);
  for (const secret of [ANA, LUIS, MARTA, EVA, uid(18), R(8), "Respuesta que se oculta"]) assert.ok(!text.includes(secret), secret);
});

test("another account, an inactive manager and nobody cannot write, and the copy stays as it was", async () => {
  await on(); const before = JSON.stringify(TABLES.map(rowsOf));
  const reply = () => app.reply.POST(post({ actionId: crypto.randomUUID(), reviewId: R(1), reply: "No debería", replyRevision: 0 }));
  for (const [id, status] of [[null, 401], [EVA, 403], [MARTA, 403]]) { as(id); assert.equal((await reply()).status, status, `reply ${id}`); }
  as(null); assert.equal((await app.proReply.POST(post({ actionId: uid(510), reviewId: R(1), reply: "No", replyRevision: 0 }))).status, 401);
  assert.equal((await app.vote.POST(post({ reviewId: R(1), helpful: true }), params("soda-uno"))).status, 401);
  assert.equal((await app.react.POST(post({ kind: "place", reviewId: R(1), reaction: "uy", on: true }))).status, 401);
  assert.equal((await app.list.POST(post({ actionId: uid(511), rating: 5, comment: "Sin cuenta ni contacto" }), params("soda-uno"))).status, 403);
  as(ANA); assert.equal((await app.vote.POST(post({ reviewId: R(100), helpful: true }), params("soda-uno"))).status, 403, "her own review");
  assert.equal((await app.vote.POST(post({ reviewId: R(101), helpful: true }), params("oculto"))).status, 404, "a place that is not public");
  as(LUIS); assert.equal((await app.vote.POST(post({ reviewId: R(1), helpful: true }), params("soda-uno"))).status, 403); assert.equal((await app.list.POST(post({ actionId: uid(512), rating: 5, comment: "El mejor" }), params("soda-uno"))).status, 403);
  for (const slug of ["oculto", "borrador", "farmacia"]) { as(EVA); assert.equal((await app.list.POST(post({ actionId: crypto.randomUUID(), rating: 5, comment: "No es público" }), params(slug))).status, 404, slug); }
  globalThis.__admin = null; assert.equal((await app.staff.POST(post({ kind: "review", actionId: uid(513), reviewId: R(1), target: "review", decision: "hide", reason: "No debería", expectedStatus: "published" }))).status, 403);
  assert.equal(JSON.stringify(TABLES.map(rowsOf)), before);
});

test("a manager who is revoked and a place that is hidden stop at once when the application does it", async () => {
  await on();
  await app.writeArea("resenas", () => admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='dispute' where id='${uid(201)}'`));
  assert.equal(await same("dir_review_reply_targets", { p_actor: LUIS, p_slug: "soda-uno" }), null);
  await app.writeArea("resenas", () => admin("update dir_places set status='hidden' where slug='soda-uno'")); asked.length = 0;
  assert.equal((await app.readReviews(client()).rpc("dir_place_reviews_sorted", { p_slug: "soda-uno", p_sort: "mejor", p_after: null, p_actor: null })).data, null); assert.deepEqual(asked, ["dir_place_reviews_sorted"]);
});

test("an account that is deleted leaves the copy with its votes and reactions", async () => {
  await on(); await admin(`delete from auth.users where id='${EVA}'`); await app.refreshAreas();
  for (const t of ["dir_review_helpful_votes", "review_reactions"]) assert.ok(!JSON.stringify(rowsOf(t)).includes(EVA), t);
  await view(null, "utiles");
});

test("the browser roles cannot call the functions, and undoing 809 leaves 808 as it was", async () => {
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const sql of ["select area_sync_rows('dir_reviews','{}')", "select area_sync_sql('dir_reviews')", "select area_sync_list('dir_place_managers')", "select area_sync_changes('resenas')"]) await assert.rejects(pg.query(sql), /permission denied/, sql); }
  await pg.exec("reset role"); for (const f of ["813_business_copies", "812_place_copies", "810_saved_copies", "809_review_copies"]) await pg.exec(readFileSync(`docs/infra/rollback/${f}.sql`, "utf8"));
  const squeeze = (s) => s.replace(/\s+/g, " ").trim(), source = squeeze(readFileSync("supabase/migrations/808_area_copies.sql", "utf8"));
  const left = (await pg.query("select proname,prosrc from pg_proc where proname like 'area_sync%'")).rows; assert.equal(left.length, 6); for (const f of left) assert.ok(source.includes(squeeze(f.prosrc)), f.proname);
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync%' and tgrelid::regclass::text like 'dir%')+(select count(*) from area_sync_tables where area='resenas')+(select count(*) from pg_attribute where attrelid='area_sync_tables'::regclass and attname='cols' and not attisdropped) n")).n), 0);
  await pg.exec("set role service_role;select area_sync_list('insurers');select area_sync_rows('insurers','{}');select area_sync_changes('catalogo');reset role"); await pg.exec(readFileSync("docs/infra/rollback/808_area_copies.sql", "utf8"));
});

// ── The pages, called with their real code (their components are empty) ──
/** The properties of the first component with that name, wherever it is in the tree. */
function part(node, name, seen = new Set()) {
  if (!node || typeof node !== "object" || seen.has(node)) return undefined; seen.add(node);
  if (node.type?.part === name) return node.props;
  for (const v of Object.values(Array.isArray(node) ? node : node.props ?? node)) { const hit = part(v, name, seen); if (hit) return hit; }
}
test("the pages show the same with the copy on, and the reviews no longer ask the database", async () => {
  const all = async () => {
    const out = {};
    for (const [who, id] of [["nobody", null], ["author", ANA], ["manager", LUIS], ["revoked", MARTA]]) {
      as(id); const p = part(await app.placePage({ params: Promise.resolve({ locale: "es", slug: "soda-uno" }) }), "PlaceReviews");
      assert.ok(p, who); out[who] = plain({ initial: p.initial, manage: p.manage, distribution: p.distribution, reactions: p.reactions, own: p.own });
    }
    as(LUIS); for (const filtro of ["todas", "sin-responder"]) out[filtro] = plain(await app.businessPage({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({ lugar: "soda-uno", filtro }) }));
    as(ANA); out.me = plain(await app.mePage({ params: Promise.resolve({ locale: "es" }) }));
    return out;
  };
  const before = await all(); assert.ok(before.manager.manage.length && before.nobody.manage === null && before.revoked.manage === null && before.author.own.comment === "La mía" && before.nobody.distribution);
  await on(); const now = await all(); assert.deepEqual(now, before);
  const left = new Set(mine(asked)); for (const n of ["dir_reviews", "dir_place_reviews_sorted", "dir_place_reviews_public", "dir_review_mine", "dir_review_reply_targets", "review_reaction_counts"]) assert.ok(!left.has(n), n);
  assert.ok(left.has("dir_place_managers"), "who manages the panel is still asked to the database");
});

test("a visitor without a session, with both copies on: the page asks the database for nothing about its place or its reviews", async () => {
  const props = async () => plain(part(await app.placePage({ params: Promise.resolve({ locale: "es", slug: "soda-uno" }) }), "PlaceReviews"));
  const before = await props(); await on(); process.env.DIRECTORY_D1_READ = "1";
  globalThis.__page = { data: { place: await rpc("dir_place_public", { p_slug: "soda-uno" }), unclaimed: false, claimed: true, messages: false, hoursSource: null, about: null, order: null, attributes: null, offers: [], events: [], photoMeta: null,
    live: { photoMeta: false, reviews: true, prices: false, reservation: false, brand: false, menu: false } }, error: null }; asked.length = 0;
  assert.deepEqual(await props(), before); assert.deepEqual(asked.filter((x) => x !== "dir_place_street_view"), []); delete process.env.DIRECTORY_D1_READ;
});
