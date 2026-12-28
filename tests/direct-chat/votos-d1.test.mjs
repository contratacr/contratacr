// Run: node --test tests/direct-chat/votos-d1.test.mjs
// The votes and reactions on the reviews of professionals from their private copy (docs/infra/votos-d1.md): the SQL of migrations 604
// and 720 with 808 to 813 and 833 as they would be applied, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the two
// routes with the switches off and on. Never a hosted database.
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
const [ANA, LUIS, EVA, OWNER] = [1, 2, 3, 4].map(uid), PRO = uid(50), PRO2 = uid(51), EMPTY = uid(52), R = (n) => uid(100 + n);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true" });
console.error = console.warn = () => {};
const USER = "globalThis.__user";
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`, "@/lib/session/gateway": `export const livePerson=async()=>null,liveSession=async()=>null,liveSessionOf=async()=>null;export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`,
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": "export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();",
  "next/headers": "export const cookies=async()=>globalThis.__jar;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "votos-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';export {readReviews} from './src/lib/directory/d1/reviews';
 export * as votes from './src/app/api/reviews/votos/route';export * as react from './src/app/api/review-reactions/route';`;
let app = await bundle(SOURCE);
const VIEWS = ["pro_review_states", "pro_review_votes"], AREAS = ["resenas", "votos"];
const read = (f) => readFileSync(f, "utf8"), migration = (n) => read(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`);
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const SQL833 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/833_professional_review_vote_copies.sql`).find((f) => existsSync(f));

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,is_disabled boolean not null default false);create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid references professionals(id) on delete cascade,client_id uuid references profiles(id) on delete set null,moderation_status text,comment text);`);
  await pg.exec(part(migration("261"), /create table public\.moderation_holds \([\s\S]*?\n\);/));
  await pg.exec("create function content_is_held(p_kind text,p_id uuid) returns boolean language sql stable as $$ select exists(select 1 from moderation_holds where target_type=p_kind and target_id=p_id and active) $$;");
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(migration(n));
  const other = migration("808");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews,moderation_holds to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`);
  await pg.exec(other); for (const n of ["809", "810", "812", "813"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  const before = await pg.dumpDataDir("none"); await pg.exec(read(SQL833));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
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

function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0021_professional_review_votes"]) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const setState = (area, k, v) => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);
const canonical = (r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]));
const copy = (t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => canonical(app.decodeRow(t, r))).sort();
const sameRows = async () => { for (const t of VIEWS) assert.deepEqual(copy(t), (await pg.query(`select to_jsonb(t) j from public.${t} t`)).rows.map((r) => canonical(r.j)).sort(), t); };

const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,20) n;insert into profiles select id from auth.users;
insert into professionals values('${PRO}','${OWNER}'),('${PRO2}','${uid(5)}'),('${EMPTY}','${uid(6)}');
insert into reviews values('${R(1)}','${PRO}','${ANA}','published','Una'),('${R(2)}','${PRO}','${LUIS}','published','Dos'),('${R(3)}','${PRO}',null,'published','Sin cuenta'),('${R(4)}','${PRO}','${ANA}','hidden','Oculta'),('${R(5)}','${PRO}','${EVA}','published','Retenida'),('${R(6)}','${PRO2}','${ANA}','published','De otro');
insert into moderation_holds(target_type,target_id,previous_state,reason) values('review','${R(5)}','{}','Revisión'),('job','${R(1)}','{}','Otra cosa');
insert into review_helpful_votes(review_id,voter_id,active) values('${R(1)}','${LUIS}',true),('${R(1)}','${EVA}',true),('${R(2)}','${ANA}',true),('${R(2)}','${EVA}',false),('${R(4)}','${LUIS}',true),('${R(5)}','${LUIS}',true),('${R(6)}','${EVA}',true);
insert into review_reactions(review_kind,review_id,user_id,reaction) values('pro','${R(1)}','${EVA}','uy'),('pro','${R(1)}','${EVA}','gracias'),('pro','${R(1)}','${LUIS}','gracias'),('pro','${R(4)}','${LUIS}','uy'),('pro','${R(5)}','${LUIS}','uy'),('place','${R(2)}','${LUIS}','uy');`;
const KEYS = ["REVIEWS_D1_SYNC", "REVIEW_VOTES_D1_SYNC", "REVIEW_VOTES_D1_READ"];
const start = async (dir) => {
  KEYS.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; const jar = new Map(); Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __jar: { set: (k, v) => jar.set(k, v), has: (k) => jar.has(k) } });
  app = await bundle(SOURCE);
};
beforeEach(() => start(base.after));
after(() => pg?.close());
async function fill() {
  for (const area of AREAS) { for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; } setState(area, "fresh_at", Date.now()); }
  asked.length = 0;
}
const on = async () => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const minute = () => app.syncArea(globalThis.__d1, rpc, "votos", HOST);
const mine = () => asked.filter((x) => !x.startsWith("area_sync"));
const as = (who) => { globalThis.__user = who && { id: who }; };
const tidy = (r) => { for (const k of ["voted", "own"]) r[k]?.sort(); return r; };
const votes = async (who, pro = PRO) => { as(who); const r = await app.votes.GET(new Request(`https://site.test/x?professionalId=${pro}`)); return tidy({ status: r.status, ...(await r.json()) }); };
const reactions = async (who, ids = [1, 2, 3, 4, 5, 6, 99].map(R)) => { as(who); const r = await app.react.GET(new Request(`https://site.test/x?kind=pro&ids=${ids}`)); return { status: r.status, ...(await r.json()) }; };
const post = async (route, who, body) => { as(who); return (await route.POST(new Request("https://site.test/x", { method: "POST", body: JSON.stringify(body) }))).status; };
const PEOPLE = [null, ANA, LUIS, EVA, OWNER];
const everything = async () => { const out = []; for (const who of PEOPLE) out.push(await votes(who), await votes(who, PRO2), await reactions(who)); return out; };

test("the lists of columns are the same: application, D1 and the views, and no text of a review is among them", async () => {
  assert.deepEqual(app.AREAS.votos.tables, VIEWS);
  for (const v of VIEWS) {
    const columns = (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1", [v])).rows;
    assert.deepEqual(columns.map((r) => r.c).sort(), Object.keys(app.TABLES[v]).sort());
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${v}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(app.TABLES[v]).sort());
    for (const { c, d } of columns) assert.equal(app.TABLES[v][c], d === "boolean" ? "bool" : "id", c);
  }
});

test("votes and reactions are the same from the copy as from the database, for a visitor, an author, a voter and the professional", async () => {
  const before = await everything();
  assert.deepEqual(before[3].counts, { [R(1)]: 2, [R(2)]: 1 }); assert.deepEqual([before[3].voted, before[3].own], [[R(2)], [R(1), R(4)]]); assert.equal(before[12].self, true);
  await on();
  assert.deepEqual(await everything(), before); assert.deepEqual(mine(), []); await sameRows();
  assert.ok(!JSON.stringify(await votes(null)).includes(LUIS), "never who voted");
  // A profile without reviews: the database says whether it exists.
  assert.equal((await votes(ANA, EMPTY)).canVote, true); assert.equal((await votes(ANA, uid(999))).status, 404); assert.deepEqual(mine(), ["review_helpful_state", "review_helpful_state"]);
});

test("a vote and a reaction are in the copy when the answer leaves, and what is not allowed changes nothing", async () => {
  await on();
  assert.equal(await post(app.votes, ANA, { reviewId: R(3), helpful: true }), 200); assert.equal(await post(app.votes, EVA, { reviewId: R(1), helpful: false }), 200);
  assert.equal(await post(app.react, ANA, { kind: "pro", reviewId: R(2), reaction: "me_encanta", on: true }), 200); await sameRows();
  asked.length = 0;
  const now = await votes(ANA); assert.deepEqual(now.counts, { [R(1)]: 1, [R(2)]: 1, [R(3)]: 1 }); assert.deepEqual(now.voted, [R(2), R(3)]);
  assert.deepEqual((await reactions(ANA)).reactions[R(2)], { gracias: 0, me_encanta: 1, uy: 0, mine: ["me_encanta"] }); assert.deepEqual(mine(), []);
  for (const [who, id] of [[ANA, R(1)], [OWNER, R(1)], [LUIS, R(4)], [ANA, R(5)], [null, R(2)]]) assert.ok((await post(app.votes, who, { reviewId: id, helpful: true })) >= 400);
  assert.deepEqual((await votes(ANA)).counts, now.counts);
});

test("a review that is hidden, held, released or deleted, a profile that changes hands and a deleted account arrive by themselves", async () => {
  await on();
  const check = async (sql) => { await admin(sql); await minute(); await sameRows(); delete process.env.REVIEW_VOTES_D1_READ; const want = await everything(); process.env.REVIEW_VOTES_D1_READ = "1"; asked.length = 0; assert.deepEqual(await everything(), want, sql); assert.deepEqual(mine(), []); };
  await check(`update reviews set moderation_status='hidden' where id='${R(2)}'`);
  await check(`insert into moderation_holds(target_type,target_id,previous_state,reason) values('review','${R(1)}','{}','Revisión')`);
  await check(`update moderation_holds set active=false where target_id='${R(5)}'`);
  await check(`delete from moderation_holds where target_id='${R(1)}'`);
  await check(`update professionals set profile_id='${EVA}' where id='${PRO}'`);
  await check(`delete from reviews where id='${R(3)}'`);
  await admin(`delete from auth.users where id='${LUIS}'`); await app.refreshAreas(); await sameRows();
  assert.ok(!JSON.stringify([...VIEWS, "review_reactions"].map(copy)).includes(LUIS));
});

test("only a change that matters is noted", async () => {
  await on(); const notes = async () => Number((await one("select count(*) n from area_sync_log where area='votos'")).n), before = await notes();
  await admin("update reviews set comment='Otro texto';update review_helpful_votes set updated_at=now();update moderation_holds set reason='Otro' where target_type='job'"); assert.equal(await notes(), before);
});

test("off, the copy is not asked; and when it or that of the reactions is old, or 833 is missing, the database answers the same", async () => {
  const before = await everything(); assert.equal(globalThis.__d1.uses, 0);
  await on(); for (const area of AREAS) { setState(area, "fresh_at", 1); asked.length = 0; assert.deepEqual(await everything(), before); assert.ok(mine().length); setState(area, "fresh_at", Date.now()); }
  await start(base.before); KEYS.forEach((k) => { process.env[k] = "1"; });
  assert.deepEqual(await everything(), before); assert.equal(await post(app.votes, ANA, { reviewId: R(3), helpful: true }), 200); assert.equal((await votes(ANA)).counts[R(3)], 1);
});

test("the browser roles cannot read the views, undoing 833 leaves voting working, and the switches travel in the deploy", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) for (const v of VIEWS) assert.equal((await one(`select has_table_privilege('${role}','${v}','select') p`)).p, false);
  await pg.exec(read("docs/infra/rollback/833_professional_review_vote_copies.sql"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync_review_%' and tgrelid in('reviews'::regclass,'review_helpful_votes'::regclass,'moderation_holds'::regclass,'professionals'::regclass))+(select count(*) from area_sync_tables where area='votos')+(select count(*) from pg_views where viewname like 'pro_review_%') n")).n), 0);
  await pg.exec("set role service_role"); assert.equal(await post(app.votes, ANA, { reviewId: R(3), helpful: true }), 200);
  for (const k of KEYS.slice(1)) assert.ok(read(".github/workflows/cloudflare-compatibility.yml").includes(`${k}: \${{ vars.${k} }}`)); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"REVIEW_VOTES"/);
});
