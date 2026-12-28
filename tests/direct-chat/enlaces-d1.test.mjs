// Run: node --test tests/direct-chat/enlaces-d1.test.mjs
// The earlier addresses of the professionals and the profiles that are now a business, from their copy (docs/infra/enlaces-d1.md): the real SQL of
// 256 and 670 with 808 to 812 and 835 as they would be applied, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the real
// readers with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "x", NEXT_PUBLIC_DIR_ENABLED: "true", DIR_ENABLED: "true" });
console.error = console.warn = () => {};
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});", "next/headers": "export const cookies=async()=>{throw new Error('a shared answer looked at who asks');};",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createPublicClient=async()=>globalThis.__visitor;export const createClient=async()=>({auth:{getSession:async()=>({data:{session:null}})}});",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>null;export const knownPerson=safeGetUser;", "@/lib/edge-cache/clean-cache": "export const cleanCache=(f)=>f;", "@/lib/contact/no-response-server": "export const responseStanding=async()=>new Map();",
  "next/cache": "export const revalidateTag=()=>{},unstable_cache=(f)=>f;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * from './src/lib/professionals/enlaces-copia';export * from './src/lib/directory/legacy-links-server';
 export {fichaEnCache,getProfessionalBySlug} from './src/lib/queries/professionals';export {invalidateProfessionalCache} from './src/lib/cache/professional-revision';`;
const bundled = await build({ stdin: { contents: SOURCE, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire as __cr}from"node:module";const require=__cr(${JSON.stringify(import.meta.url)});` } });
const folder = mkdtempSync(join(tmpdir(), "enlaces-d1-")); let copies = 0;
const load = () => { const file = join(folder, `app${copies++}.mjs`); writeFileSync(file, bundled.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`)); return import(file); };
let app = await load();
const read = (f) => readFileSync(f, "utf8"), migration = (n) => read(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`);
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const SQL835 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/835_public_link_copies.sql`).find((f) => existsSync(f)), VIEWS = app.AREAS.enlaces.tables;

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create table profiles(id uuid primary key,is_disabled boolean default false);grant select on profiles to anon;create table professionals(id uuid primary key,profile_id uuid,slug text unique,business_name text,is_banned boolean default false,category_id text,whatsapp text);
   alter table professionals enable row level security;create policy visible on professionals for select using(not coalesce(is_banned,false));grant select on professionals to anon;`);
  await pg.exec("insert into professionals(id,slug) values('" + uid(1) + "','ana-mora-ab12cd34'),('" + uid(2) + "','juan-perez-aaaa1111'),('" + uid(3) + "','juan-perez-bbbb2222'),('" + uid(4) + "','eva-solis-cccc3333'),('" + uid(5) + "','luis-rojas-dddd4444'),('" + uid(6) + "','rita-vega-eeee5555')");
  await pg.exec(migration("256"));
  for (const a of ["catalogo", "eventos", "correo", "auditoria", "resenas", "envios", "costos"]) for (const t of tablasDe(app.AREAS, a)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}${t === "dir_places" && c === "id" ? " primary key" : ""}`)})`);
  await pg.exec(part(migration("670"), /create table if not exists public\.dir_place_legacy_links\([\s\S]*?grant select,insert,update on public\.dir_place_legacy_links to service_role;/));
  await pg.exec("grant all on all tables in schema public to service_role"); for (const n of ["808", "809"]) await pg.exec(migration(n));
  // The columns of a business that 810 and 812 add to its copy.
  await pg.exec("update area_sync_tables set cols=cols||'{locality,admin_area_1,admin_area_2,claim_status,currency,lat,lng}'::text[] where tbl='dir_places'");
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  const before = await pg.dumpDataDir("none"); await pg.exec(read(SQL835));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
const EMPTY = new Set(["reviews", "professional_follows", "professional_cv_files"]);
function client(role) {
  const from = (table) => {
    const where = [], args = []; let single = false, max = "";
    const add = (c, op, v) => { args.push(v); where.push(`t.${c} ${op} $${args.length}`); return q; };
    const q = { select: () => q, eq: (c, v) => add(c, "=", v), ilike: (c, v) => add(c, "ilike", v), in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; }, limit(n) { max = ` limit ${n}`; return q; }, maybeSingle() { single = true; return q; },
      async run() {
        asked.push(table); if (EMPTY.has(table)) return { data: single ? null : [], count: 0, error: null };
        try {
          const rows = await pg.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query(`select to_jsonb(t)${table === "professionals" ? "||jsonb_build_object('profiles',(select jsonb_build_object('is_disabled',p.is_disabled) from profiles p where p.id=t.profile_id))" : ""} j from ${table} t${where.length ? ` where ${where.join(" and ")}` : ""}${max}`, args)).rows; });
          return { data: single ? rows[0]?.j ?? null : rows.map((r) => r.j), error: null };
        } catch (e) { return { data: null, error: { message: e.message } }; }
      }, then: (ok, no) => q.run().then(ok, no) };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name); const keys = Object.keys(a);
    try { return { data: (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => a[k])))[0].j, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
function d1(files = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0023_public_links"]) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  const db = { sql, reads: 0, asks: [] }, prepare = (text, values = []) => ({ bind: (...v) => prepare(text, v), now: () => { if (/profile_rows|address_rows/.test(text) && /^select/.test(text)) db.asks.push(text); return /^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }; }, all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }) });
  return Object.assign(db, { prepare: (t) => prepare(t), batch: async (list) => { db.reads++; sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } });
}
const link = (pro, place, status, slug) => `insert into dir_place_legacy_links(professional_id,place_id,category_id,match_method,status,legacy_slug,legacy_snapshot,created_by) values('${uid(pro)}','${uid(place)}','salon','phone','${status}','${slug}','{"whatsapp":"88887777"}','${uid(900)}');`;
const start = async (dir = base.after, files) => {
  for (const a of ["enlaces", "resenas"]) { delete process.env[app.AREAS[a].sync]; delete process.env[app.AREAS[a].read]; }
  await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); asked = [];
  await pg.exec(`update professionals set business_name='Taller Ana' where id='${uid(1)}';update professionals set is_banned=true where id='${uid(4)}';update professionals set category_id='salon',whatsapp='88887777';
   insert into dir_places(id,slug,name,status) values('${uid(71)}','salon-luis','Salón Luis','published'),('${uid(72)}','salon-rita','Salón Rita','draft');
   ${link(5, 71, "confirmed", "luis-rojas-dddd4444")}${link(6, 72, "confirmed", "rita-vega-eeee5555")}${link(2, 71, "suggested", "juan-perez-aaaa1111")}`);
  Object.assign(globalThis, { __d1: d1(files), __db: client("service_role"), __visitor: client("anon") }); app = await load();
};
beforeEach(() => start());
after(() => pg?.close());
const canonical = (v) => JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))), copy = (t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => canonical(app.decodeRow(t, r))).sort();
const same = async (message) => { for (const v of VIEWS) assert.deepEqual(copy(v), (await many(`select to_jsonb(t) j from ${v} t`)).map((r) => canonical(r.j)).sort(), `${v} ${message ?? ""}`); };
const on = async () => {
  for (const a of ["resenas", "enlaces"]) { process.env[app.AREAS[a].sync] = "1"; for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; } }
  process.env.LINKS_D1_READ = "1"; globalThis.__d1.sql.prepare("update copy_state set v=? where k='fresh_at'").run(String(Date.now())); asked.length = 0;
};
const minute = async () => { for (const a of ["resenas", "enlaces"]) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST)).reason, undefined); };
const ADDRESSES = ["taller-ana-0000000000", "ana-mora-ab12cd34", "ana-mora", "Ana-Mora", "juan-perez", "juan-perez-aaaa1111", "eva-solis", "eva-solis-cccc3333", "otro-nombre-dddd4444", "mal-escrito-ab12cd34", "nadie", "nadie-zzzz9999", "luis_rojas", "juan-%", "", "a--", "wp-login.php", "taller-ana"];
const who = async (slug) => (await app.fichaEnCache(slug))?.id ?? null;

test("the page of a closed account is not found, as that of a suspended one, by any of its addresses; open again, it is back; not one question more", async () => {
  await pg.exec(`insert into profiles(id) values('${uid(1)}');update professionals set profile_id=id where id='${uid(1)}'`);
  const seen = async () => { asked.length = 0; const rows = []; for (const slug of ["ana-mora-ab12cd34", "ana-mora"]) rows.push((await app.fichaEnCache(slug))?.id ?? null, (await app.getProfessionalBySlug(slug))?.id ?? null); return [rows, asked.length]; };
  const [open, questions] = await seen(); assert.deepEqual(open, Array(4).fill(uid(1)));
  for (const shut of ["update profiles set is_disabled=true", `update professionals set is_banned=true where id='${uid(1)}'`]) { await pg.exec(shut); const [rows, now] = await seen(); assert.deepEqual(rows, Array(4).fill(null)); if (shut.includes("profiles")) assert.ok(now <= questions); await pg.exec(`update profiles set is_disabled=false;update professionals set is_banned=false where id='${uid(1)}'`); assert.deepEqual((await seen())[0], open); }
});

test("the three lists of columns are the same, and the views carry nothing else of a link", async () => {
  for (const v of VIEWS) {
    const spec = Object.keys(app.TABLES[v]).sort(); assert.deepEqual((await many("select column_name c from information_schema.columns where table_name=$1", [v])).map((r) => r.c).sort(), spec);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${v}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), spec);
  }
  await on(); await same(); const all = VIEWS.flatMap(copy).join(); assert.ok(!all.includes("88887777") && !all.includes(uid(900)) && !all.includes(uid(4)), "no phone, no decision, no suspended profile");
});

test("every address opens the same profile with the copy as without it, and one that is nobody's is asked for only once", async () => {
  const all = async () => { const out = {}; for (const a of ADDRESSES) out[a] = await who(a); return out; }, before = await all();
  assert.deepEqual([before["ana-mora-ab12cd34"], before["ana-mora"], before["juan-perez"], before["eva-solis"], before["otro-nombre-dddd4444"], before.nadie], [uid(1), uid(1), null, null, uid(5), null]);
  asked.length = 0; await who("nadie-zzzz9999"); assert.deepEqual(asked, ["professionals", "professional_slug_aliases", "professionals", "professionals"]);
  await on(); assert.deepEqual(await all(), before);
  asked.length = 0; for (const a of ADDRESSES) if (/^[A-Za-z0-9-]+$/.test(a)) await who(a); assert.ok(!asked.includes("professional_slug_aliases"));
  asked.length = 0; await who("nadie-zzzz9999"); assert.deepEqual(asked, ["professionals"]);
  asked.length = 0; await who("ana-mora-ab12cd34"); assert.ok(!asked.includes("professional_slug_aliases"));
});

test("which profiles are a business, and which one, are the same from the copy, without a query", async () => {
  const all = async () => [[...await app.confirmedLegacyLinks([1, 2, 5, 6].map(uid))].sort(), await app.movedLegacyProfile("luis-rojas-dddd4444"), await app.movedLegacyProfile("rita-vega-eeee5555"), await app.movedLegacyProfile("juan-perez-aaaa1111"), await app.movedLegacyProfile("nadie")];
  const before = await all(); assert.deepEqual(before, [[uid(5), uid(6)], "salon-luis", null, null, null]);
  await on(); assert.deepEqual(await all(), before); assert.deepEqual(asked, []);
});

test("each question goes by its index", async () => {
  await on(); globalThis.__d1.asks.length = 0; await who("nadie-zzzz9999"); await app.confirmedLegacyLinks([uid(5)]); await app.movedLegacyProfile("nadie"); const { asks, sql } = globalThis.__d1; assert.equal(asks.length, 3);
  for (const a of asks) { const plan = sql.prepare(`explain query plan ${a}`).all().map((r) => r.detail).join("|"); assert.ok(!/SCAN (profile_|moved_|m\b|p\b)/.test(plan), plan); }
});

test("a new name, a suspension, a link that is confirmed or undone and a deleted profile reach the copy", async () => {
  await on(); await pg.exec(`update professionals set business_name='Taller Nuevo' where id='${uid(1)}'`); await app.invalidateProfessionalCache(); await same("renamed");
  assert.equal(await who("taller-ana-0000000000"), uid(1)); assert.equal(await who("ana-mora"), uid(1));
  await pg.exec(`update professionals set is_banned=true where id='${uid(1)}';update professionals set is_banned=false where id='${uid(4)}'`); await minute(); await same("suspended"); assert.equal(await who("ana-mora"), null); assert.equal(await who("eva-solis"), uid(4));
  await pg.exec(`update dir_place_legacy_links set status='rolled_back' where professional_id='${uid(5)}';update dir_place_legacy_links set status='confirmed' where professional_id='${uid(2)}'`); await minute(); await same("links");
  assert.equal(await app.movedLegacyProfile("luis-rojas-dddd4444"), null); assert.equal(await app.movedLegacyProfile("juan-perez-aaaa1111"), "salon-luis");
  await pg.exec(`delete from professionals where id in('${uid(2)}','${uid(4)}')`); await minute(); await same("deleted"); assert.equal(await who("eva-solis"), null); assert.equal(await who("juan-perez"), uid(3));
});

test("off, D1 is not touched; old, incomplete or without 835 or 0023, the database answers the same", async () => {
  const all = async () => { const out = []; for (const a of ADDRESSES) out.push(await who(a)); return [...out, await app.movedLegacyProfile("luis-rojas-dddd4444"), [...await app.confirmedLegacyLinks([uid(5)])]]; }, before = await all();
  assert.equal(globalThis.__d1.reads, 0);
  await on(); globalThis.__d1.sql.exec("update copy_state set v='1' where k='fresh_at'"); assert.deepEqual(await all(), before);
  for (const [dir, files] of [[base.after, ["0001_areas", "0002_reviews", "0003_saved", "0004_place"]], [base.before, undefined]]) {
    await start(dir, files); for (const k of ["REVIEWS_D1_SYNC", "LINKS_D1_SYNC", "LINKS_D1_READ"]) process.env[k] = "1";
    assert.deepEqual(await all(), before); await app.invalidateProfessionalCache();
  }
});

test("only what is copied is noted; the browser cannot read the views; undoing 835 leaves everything as it was", async () => {
  const notes = async () => Number((await many("select count(*) n from area_sync_log where area='enlaces'"))[0].n);
  await on(); const n = await notes(); await pg.exec("update professionals set whatsapp='1';update dir_place_legacy_links set copied='{}',decided_at=now(),decided_by=created_by"); assert.equal(await notes(), n);
  for (const role of ["anon", "authenticated"]) for (const v of VIEWS) assert.equal((await many(`select has_table_privilege('${role}','${v}','select') p`))[0].p, false);
  await pg.exec(read("docs/infra/rollback/835_public_link_copies.sql"));
  assert.equal(Number((await many("select (select count(*) from pg_trigger where tgname like 'area_sync_link%')+(select count(*) from area_sync_tables where area='enlaces')+(select count(*) from area_sync_state where area='enlaces')+(select count(*) from pg_views where viewname=any($1))+(select count(*) from pg_proc where proname='area_sync_note_addresses') n", [VIEWS]))[0].n), 0);
  process.env.LINKS_D1_READ = "0"; assert.equal(await who("ana-mora"), uid(1));
});

test("the switches travel in the deploy, and whoever saves a name copies the new address", () => {
  const workflow = read(".github/workflows/cloudflare-compatibility.yml"); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"LINKS"/);
  for (const k of ["SYNC", "READ"]) assert.ok(workflow.includes(`LINKS_D1_${k}: \${{ vars.LINKS_D1_${k} }}`));
  for (const [f, n] of [["app/api/me/professional", 1], ["app/api/register/professional", 2]]) assert.equal(read(`src/${f}/route.ts`).split('refreshAreas("enlaces", "barra"').length - 1, n, f);
  assert.ok(app.AREA_NAMES.length <= 60, "area_sync_pending (813, 848) refuses more than sixty areas");
});
