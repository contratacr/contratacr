// Run: node --test tests/direct-chat/listas-primero-d1.test.mjs
// D1 saves a change of a list of businesses first and Supabase receives it after (docs/infra/guardados-d1.md, section 7): the real route and the shared
// page's reader over 286, 808 to 814, 811, 837 and 839 on an in-memory Postgres and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { SQL926, aplicar0071, enLaFuente } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, person, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, EVA, ADMIN] = [1, 2, 3, 7].map(uid), L = (n) => uid(500 + n), P = (n) => uid(100 + n), TOKEN = "a1".repeat(16);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true" });
console.error = console.warn = console.log = () => {};
const VIEWS = ["dir_saved_lists", "dir_saved_list_items"], WRITE = "SAVED_D1_WRITE", SWITCHES = ["REVIEWS_D1_SYNC", "SAVED_D1_SYNC", "SAVED_D1_READ", WRITE];
const bundle = bundler({
  "@/lib/pro/route-common": "export const proSameOrigin=()=>!globalThis.__foreign;export const proBoundedJson=(r)=>r.json();", "next/headers": "export const cookies=async()=>({set(){},has:()=>false});",
  "@/lib/directory/list-suggestions": "export const listSuggestions=async()=>[];",
  "@/lib/push/notify": "export const sendNotificationPush=async()=>{};", "@/lib/realtime/emitir": "export const avisarCopiado=()=>{};", "@/lib/after-response": "export const despuesDeResponder=()=>{};",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {refreshAreas,writeArea} from './src/lib/data-d1';
 export * as route from './src/app/api/listas/route';export {readSaved} from './src/lib/directory/d1/saved';export {listAct} from './src/lib/directory/d1/saved-lists-first';export {olvidarListas} from './src/lib/account-deletion/olvidar';
 export {contarVotosRechazados} from './src/lib/reviews/votos-rechazados';export {localizedNotificationCopy} from "./src/lib/localized-notification";`;

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, { TABLES, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text);create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text constraint notifications_type_check check(type is null or type<>''),title text,message text,data jsonb,read boolean default false,created_at timestamptz default now());grant all on notifications to service_role;`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(migration(n));
  const other = migration("808");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}));grant select,insert,update,delete on ${t} to service_role`);
  await pg.exec("grant select on profiles,professionals to service_role");
  await pg.exec(other); for (const n of ["809", "810", "811", "812", "813"]) await pg.exec(migration(n));
  await pg.exec(part(migration("837"), /create function public\.area_apply[\s\S]*?\nend \$\$;/));
  await pg.exec("revoke all on function area_apply(text[],jsonb,timestamptz) from public;grant execute on function area_apply(text[],jsonb,timestamptz) to service_role");
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("839")); await pg.exec(SQL926);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("guardados");
let app;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows;
const admin = async (sql) => { await s.pg.exec(`reset role;${sql};set role service_role`); };
const rpc = async (name, a) => { const r = await client(s, "admin").rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const place = (n, slug, status = "published") => `insert into dir_places(id,slug,name,vertical_id,status) values('${P(n)}','${slug}','Lugar ${n}','restaurant','${status}');`;
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,9) n;insert into profiles(id) select id from auth.users;update profiles set role='admin' where id='${ADMIN}';
${place(1, "soda-uno")}${place(2, "soda-dos")}${place(3, "oculto", "hidden")}${place(4, "soda-cuatro")}
insert into dir_saved_lists(id,owner_id,name,share_token,created_at) values('${L(1)}','${ANA}','Mis sodas',null,now()-interval '3 days'),('${L(2)}','${ANA}','Compartida','${TOKEN}',now()-interval '2 days'),('${L(3)}','${LUIS}','De Luis',null,now()-interval '2 days');
insert into dir_saved_list_items(list_id,place_id,added_at) values('${L(1)}','${P(1)}',now()-interval '1 day'),('${L(2)}','${P(1)}',now()-interval '1 day'),('${L(3)}','${P(1)}',now()-interval '1 day');`;
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0019_favorites", "0024_favorites_first", "0027_saved_lists_first"], TOLD = [...FILES, "0045_refused_votes"];
const start = async (dir = base.after, files = FILES) => {
  SWITCHES.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); acts = 0;
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(SEED); await s.pg.exec("set role service_role");
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin", "profiles"), __who: null, __session: sessionOf(client(s, "session", "profiles")), __ctx: undefined, __foreign: false });
  aplicar0071(globalThis.__d1.sql); app = await bundle(SOURCE);
};
let acts = 0;
beforeEach(() => start());
after(() => s.pg?.close());
const drain = () => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env);
const fresh = () => ["guardados", "resenas"].forEach((a) => set("fresh_at", Date.now(), a));
const minute = async () => { await drain(); for (const a of ["resenas", "guardados"]) await app.syncArea(globalThis.__d1, rpc, a, HOST); fresh(); };
async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (const a of ["resenas", "guardados"]) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  fresh(); await drain(); if (write) assert.equal(state("leads"), "1"); else assert.notEqual(state("leads"), "1"); s.asked.length = 0;
}
const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r)));
const same = async (message) => { for (const t of VIEWS) assert.deepEqual(copy(t), sorted((await many(`select to_jsonb(t) j from public.${t} t`)).map((r) => { const j = { ...r.j }; for (const k of Object.keys(j)) if (!Object.hasOwn(app.TABLES[t], k)) delete j[k]; return j; })), message ?? t); assert.deepEqual(pending(), [], message); };
const action = () => uid(9000 + ++acts);
const post = async (who, body) => { person(who); const r = await app.route.POST(new Request("https://site.test/api/listas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ actionId: action(), ...body }) })); return { status: r.status, ...(await r.json()) }; };
const lists = async (who, slug = "") => { person(who); const r = await app.route.GET(new Request(`https://site.test/api/listas${slug && `?slug=${slug}`}`)); return r.status === 200 ? (await r.json()).items : r.status; };
const link = async (token) => (await app.readSaved(globalThis.__db).rpc("dir_saved_list_public", { p_token: token })).data;
const create = (who, n, name = `Lista ${n}`, more = {}) => post(who, { action: "create", listId: L(n), name, ...more });
const change = (who, n, revision, act, more = {}) => post(who, { action: act, listId: L(n), revision, ...more });
const add = (who, n, revision, slug = "soda-dos") => change(who, n, revision, "add", { slug }), remove = (who, n, revision, slug = "soda-dos") => change(who, n, revision, "remove", { slug });
const row = async (n) => (await many("select name,status,share_token,revision,owner_id from dir_saved_lists where id=$1", [L(n)]))[0];
const inside = async (n) => (await many("select p.slug from dir_saved_list_items i join dir_places p on p.id=i.place_id where list_id=$1 and removed_at is null order by 1", [L(n)])).map((r) => r.slug);
const lose = () => { s.slow = { before: async () => { throw new Error("down"); } }; };
const first = () => s.asked.includes("area_apply") && !s.asked.includes("dir_saved_list_mutate");

test("the same answers and rows off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const out = [], run = async (p) => { const r = await p; if (r.shareToken) r.shareToken = "token"; out.push(r); return r; }, again = { actionId: uid(8000) };
    await run(create(ANA, 10, "  Para   ir \"ñ\" 🙂 ")); await run(create(ANA, 11, "Otra", again)); await run(create(ANA, 11, "Otra", again)); await run(create(ANA, 12, "Distinta", again)); await run(create(LUIS, 10)); await run(create(ANA, 13, "Con\ttabulador"));
    await run(add(ANA, 10, 1)); await run(add(ANA, 10, 1, "soda-uno")); await run(add(ANA, 10, 2)); await run(add(ANA, 10, 2, "oculto")); await run(add(ANA, 10, 2, "no-existe")); await run(add(ANA, 10, 2, "soda-uno"));
    await run(remove(ANA, 10, 3)); await run(remove(ANA, 10, 4)); await run(add(ANA, 10, 4)); await run(add(LUIS, 10, 5, "soda-cuatro")); await run(remove(LUIS, 1, 1, "soda-uno"));
    await run(change(ANA, 10, 5, "rename", { name: "Nueva" })); await run(change(ANA, 10, 6, "rename", { name: "Nueva" })); await run(change(ANA, 10, 6, "rename", { name: "https://x.test" }));
    await run(change(ANA, 10, 6, "share_on")); await run(change(ANA, 10, 7, "share_on")); await run(add(ANA, 10, 7, "soda-cuatro")); await run(change(ANA, 10, 8, "share_off")); await run(change(ANA, 10, 9, "share_off"));
    await run(change(ANA, 11, 1, "delete")); await run(change(ANA, 11, 2, "delete")); await run(add(ANA, 11, 2)); await run(change(ANA, 99, 1, "delete")); await run(create(null, 14)); await run(post(ANA, { action: "nada" }));
    const seen = (await lists(ANA, "soda-dos")).map((l) => ({ ...l, createdAt: null, places: l.places.map((p) => p.slug), shareToken: !!l.shareToken }));
    all[mode] = [out, seen, sorted(await many("select id,owner_id,name,status,revision,share_token is null private from dir_saved_lists")), sorted(await many("select list_id,place_id,removed_at is null inside from dir_saved_list_items")), sorted(await many("select list_id,actor_id,action,place_id from dir_saved_list_changes"))];
    if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
  assert.deepEqual(all.off[0].map((r) => r.status === "active" || r.status === "deleted" ? 200 : r.status), [200, 200, 200, 400, 400, 200, 200, 409, 409, 404, 404, 200, 200, 404, 200, 404, 404, 200, 400, 400, 200, 400, 200, 200, 400, 200, 404, 404, 404, 401, 400]);
});

test("D1 first: one call takes it to Supabase; what is not clearly allowed, and everything of a shared list, is decided there", async () => {
  await on(); await create(ANA, 10); assert.ok(first()); await same(); s.asked.length = 0; await add(ANA, 10, 1); assert.ok(first()); await same(); assert.deepEqual(await inside(10), ["soda-dos"]);
  assert.equal(Number((await many("select count(*) n from area_sync_log"))[0].n), 0);
  for (const f of [() => add(ANA, 10, 1, "soda-uno"), () => add(ANA, 10, 2, "oculto"), () => add(LUIS, 10, 2, "soda-uno"), () => change(ANA, 10, 2, "share_on"), () => remove(ANA, 2, 1, "soda-uno"), () => change(ANA, 2, 2, "delete")]) { s.asked.length = 0; await f(); assert.ok(s.asked.includes("dir_saved_list_mutate")); await same(); }
});

test("a link dies with the answer: also with a change waiting in the queue, and when nothing could be sent it is said", async () => {
  await on(); assert.equal((await link(TOKEN)).places.length, 1);
  assert.equal((await change(ANA, 2, 1, "share_off")).status, "active"); assert.equal(await link(TOKEN), null); await same();
  const { shareToken } = await change(ANA, 2, 2, "share_on"); assert.equal((await link(shareToken)).name, "Compartida"); assert.notEqual(shareToken, TOKEN);
  // Another list of hers waits: sharing goes on only when it has arrived.
  lose(); await create(ANA, 10); assert.equal((await change(ANA, 2, 3, "share_off")).status, 503); assert.ok(await link(shareToken)); age(); assert.equal((await change(ANA, 2, 3, "delete")).status, "deleted"); assert.equal(await link(shareToken), null);
  for (const area of ["guardados", "resenas"]) set("fresh_at", 0, area); assert.equal(await link(shareToken), null, "nor does the database know it"); fresh(); await same();
  // The answer of an action never carries a link, and a stranger with the link sees neither whose it is nor its identifier.
  const t = (await change(ANA, 1, 1, "share_on")).shareToken, seen = JSON.stringify(await link(t)); for (const secret of [ANA, L(1), t]) assert.ok(!seen.includes(secret));
});

test("another account cannot read, create over, change or delete; without a session, closed, deleted or without the second factor nothing is saved", async () => {
  await on(); const before = VIEWS.map(copy);
  assert.deepEqual((await lists(LUIS)).map((l) => l.listId), [L(3)]); assert.equal(await lists(null), 401);
  for (const [who, status] of [[null, 401], [ADMIN, 403], [{ id: ANA, totp: true }, 403], [uid(900), 401]]) for (const f of [() => create(who, 20), () => add(who, 1, 1), () => remove(who, 1, 1, "soda-uno"), () => change(who, 1, 1, "rename", { name: "x" }), () => change(who, 1, 1, "delete"), () => change(who, 1, 1, "share_on")]) assert.equal((await f()).status, status);
  for (const f of [() => create(EVA, 1), () => add(EVA, 1, 1), () => remove(EVA, 1, 1, "soda-uno"), () => change(EVA, 1, 1, "rename", { name: "x" }), () => change(EVA, 1, 1, "delete"), () => change(EVA, 1, 1, "share_on"), () => create(EVA, 20, "x", { owner_id: ANA }), () => create(EVA, 20, "x", { p_actor: ANA })]) assert.ok([400, 404].includes((await f()).status));
  globalThis.__foreign = true; assert.equal((await create(ANA, 20)).status, 403); globalThis.__foreign = false;
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.equal((await create(ANA, 20)).status, 401);
  assert.deepEqual(VIEWS.map(copy), before); assert.deepEqual(pending(), []); assert.equal(Number((await many("select count(*) n from dir_saved_lists"))[0].n), 3);
  // In Supabase too: a note never changes whose a list is.
  await assert.rejects(app.first.saveInD1(globalThis.__d1, "guardados", HOST, EVA, { table: "dir_listings", put: [{}] }));
  const r = await rpc("area_apply", { p_tables: VIEWS, p_writes: [{ k: "x", t: VIEWS[0], key: [L(1)], row: { owner_id: EVA, name: "De Eva", status: "deleted", revision: 9, created_at: "2026-01-01" } }], p_until: new Date(Date.now() + 9e3).toISOString() });
  assert.equal(r.results[0].ok, false); assert.deepEqual([(await row(1)).name, (await row(1)).status], ["Mis sodas", "active"]);
});

test("two taps at once: one is done, the other is told to reload; the same action asked twice is done once", async () => {
  await on(); person(ANA); const both = await Promise.all([add(ANA, 1, 1), add(ANA, 1, 1), add(ANA, 1, 1, "soda-cuatro")]); assert.deepEqual(both.map((r) => r.status).sort(), [409, 409, "active"]);
  for (let i = 0; i < 3 && pending().length; i++) { age(); await drain(); } await same(); assert.equal((await inside(1)).length, 2);
  const same2 = { actionId: uid(8001) }, twins = await Promise.all([create(ANA, 21, "Una", same2), create(ANA, 21, "Una", same2)]); assert.deepEqual(twins.map((r) => [r.listId, r.revision]), [[L(21), 1], [L(21), 1]]); age(); await drain(); await same();
  // The limit of lists holds with many at once.
  await admin(`insert into dir_saved_lists(id,owner_id,name,created_at) select gen_random_uuid(),'${LUIS}','x',now()-interval '2 days' from generate_series(1,47)`); await minute();
  const many2 = await Promise.all([30, 31, 32, 33].map((n) => create(LUIS, n))); assert.equal(many2.filter((r) => r.status === "active").length, 2); for (let i = 0; i < 3 && pending().length; i++) { age(); await drain(); } await same();
  assert.equal(Number((await many(`select count(*) n from dir_saved_lists where owner_id='${LUIS}' and status='active'`))[0].n), 50);
});

test("out of order: the last change stays, and a business waits for its list", async () => {
  await on(); s.slow = { before: async () => { await remove(ANA, 1, 2); } }; await add(ANA, 1, 1); age(); await drain(); await same(); assert.deepEqual(await inside(1), ["soda-uno"]); assert.equal((await row(1)).revision, 3);
  s.slow = { after: async () => { await change(ANA, 1, 4, "rename", { name: "Tercera" }); } }; await change(ANA, 1, 3, "rename", { name: "Segunda" }); age(); await drain(); await same(); assert.equal((await row(1)).name, "Tercera");
  // Late or old: refused, or changes nothing.
  const write = (table, key, r, until = Date.now() + 9e3) => rpc("area_apply", { p_tables: VIEWS, p_writes: [{ k: "x", t: table, key, row: r }], p_until: new Date(until).toISOString() });
  await assert.rejects(write(VIEWS[0], [L(1)], { owner_id: ANA, name: "Vieja", status: "active", revision: 99 }, Date.now() - 1), /too late/);
  await write(VIEWS[0], [L(1)], { owner_id: ANA, name: "Vieja", status: "active", revision: 2 }); assert.equal((await row(1)).name, "Tercera");
  await assert.rejects(write(VIEWS[1], [L(77), P(1)], { added_at: "2026-01-01" }), /not arrived/);
  // More notes than one delivery takes: the new list always goes before what is in it.
  await admin(Array.from({ length: 30 }, (_, i) => place(200 + i, `lugar-${i}`)).join("")); await minute(); s.down = true; person(ANA);
  const db = globalThis.__d1, act = (b) => app.first.actInD1(db, "guardados", HOST, ANA, app.listAct({ actionId: action(), ...b }));
  assert.ok(await act({ action: "create", listId: L(40), name: "Grande" })); for (let i = 0; i < 30; i++) assert.ok(await act({ action: "add", listId: L(40), revision: i + 1, slug: `lugar-${i}` }));
  s.down = false; assert.equal(pending().length, 31); await drain(); await same(); assert.equal((await inside(40)).length, 30); assert.equal((await row(40)).revision, 31);
});

test("Supabase failing while it is sent: kept, shown and sent once; without D1 nothing is said to be saved", async () => {
  await on(); lose(); assert.equal((await create(ANA, 10)).revision, 1); assert.equal((await add(ANA, 10, 1)).revision, 2); assert.equal(await row(10), undefined);
  assert.ok((await lists(ANA, "soda-dos")).find((l) => l.listId === L(10)).hasPlace); await minute(); assert.ok((await lists(ANA)).some((l) => l.listId === L(10)), "the copy does not take it away");
  age(); await drain(); await same(); assert.deepEqual(await inside(10), ["soda-dos"]); assert.deepEqual((await many("select action from dir_saved_list_changes where list_id=$1 order by id", [L(10)])).map((r) => r.action), ["create", "add"]);
  s.slow = { after: async () => { throw new Error("lost"); } }; await remove(ANA, 10, 2); age(); await drain(); await same(); assert.equal(Number((await many("select count(*) n from dir_saved_list_changes where list_id=$1", [L(10)]))[0].n), 3, "sent twice, written once");
  const before = VIEWS.map(copy); s.down = true; assert.ok((await create(ANA, 11)).status >= 500); s.down = false; assert.deepEqual(VIEWS.map(copy), before);
  for (const value of ["1", "0"]) { process.env[WRITE] = value; globalThis.__d1.down = true; s.asked.length = 0; for (const f of [() => create(ANA, 11), () => add(ANA, 1, 1), () => change(ANA, 1, 1, "share_on")]) assert.equal((await f()).status, 503); assert.ok(!s.asked.includes("dir_saved_list_mutate")); globalThis.__d1.down = false; }
  process.env[WRITE] = "1"; await same();
});

test("an account that is deleted: its lists leave D1 and the queue, none comes back, and what Supabase refuses takes its businesses along", async () => {
  await on(); lose(); await create(LUIS, 10); await add(LUIS, 10, 1); lose(); await add(ANA, 1, 1); assert.equal(pending().length, 4); age(20_000);
  const again = await app.olvidarListas(LUIS); assert.deepEqual([...new Set(pending().map((p) => p.owner))], [ANA]); assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes(L(3)) || r.includes(L(10))));
  const act = (b) => app.first.actInD1(globalThis.__d1, "guardados", HOST, LUIS, app.listAct({ actionId: action(), ...b })); await act({ action: "create", listId: L(12), name: "Tarde" });
  await admin(`delete from auth.users where id='${LUIS}'`); await again(); await app.refreshAreas(); assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes(L(12))));
  // One that was still saved after all of it.
  fresh(); assert.ok(await act({ action: "create", listId: L(13), name: "Más tarde" })); assert.ok(await act({ action: "add", listId: L(13), revision: 1, slug: "soda-dos" }));
  age(); await drain(); age(); await drain(); await minute();
  assert.deepEqual(copy(VIEWS[0]).length, 3); assert.deepEqual(pending(), []); assert.ok(!copy(VIEWS[1]).some((r) => r.includes(L(13)) || r.includes(L(3)))); assert.equal(await row(13), undefined); assert.deepEqual([(await row(3)).status, (await row(3)).name], ["deleted", "-"]); assert.equal((await many(`select 1 from dir_saved_lists where owner_id='${LUIS}' and status='active'`)).length, 0);
  assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarListas\(request\.user_id\)/);
  // What was done is forgotten after a day.
  const kept = () => globalThis.__d1.sql.prepare("select count(*) n from first_actions").get().n; assert.ok(kept() > 0); globalThis.__d1.sql.exec("update first_actions set at=at-90000000"); await drain(); assert.equal(kept(), 0);
});

test("what Supabase refuses later is told to whoever did it, once, and asking the same action again does not answer that it was saved", async () => {
  const owed = () => globalThis.__d1.sql.prepare("select owner,kind,review_id from refused_votes").all().map((r) => ({ ...r })), notices = () => many("select user_id,title,message,data from notifications order by created_at");
  const tell = () => { globalThis.__d1.sql.exec("update refused_votes set next=0"); return app.contarVotosRechazados(globalThis.__db); }, arrive = async () => { age(); await drain(); };
  // Supabase takes the list and not the business, which was removed meanwhile; then neither.
  const gone = (name) => admin(`create or replace function refuse_test() returns trigger language plpgsql as 'begin raise exception ''Refused'' using errcode=''23514'';end';create trigger refuse_test before insert or update on ${name} for each row execute function refuse_test()`), back = (name) => admin(`drop trigger refuse_test on ${name}`);
  for (const files of [TOLD, FILES]) {
    await start(base.after, files); await on(); const again = { actionId: uid(8100) }, other = { actionId: uid(8101) }, before = { actionId: uid(8102) };
    assert.equal((await change(ANA, 1, 1, "add", { slug: "soda-cuatro", ...before })).revision, 2); await arrive();
    lose(); assert.equal((await change(ANA, 1, 2, "add", { slug: "soda-dos", ...again })).revision, 3); await gone("dir_saved_list_items"); await arrive(); await same(); assert.deepEqual(await inside(1), ["soda-cuatro", "soda-uno"]);
    assert.equal((await change(ANA, 1, 2, "add", { slug: "soda-dos", ...again })).status, 409, "it is not there"); assert.equal((await change(ANA, 1, 1, "add", { slug: "soda-cuatro", ...before })).revision, 2, "the one that arrived still is"); await back("dir_saved_list_items");
    lose(); assert.equal((await create(ANA, 60, "Perdida", other)).status, "active"); lose(); await add(ANA, 60, 1); await gone("dir_saved_lists"); await arrive(); await arrive(); assert.equal(await row(60), undefined); await same();
    if (files === FILES) { await back("dir_saved_lists"); assert.equal((await create(ANA, 60, "Perdida", other)).status, "active"); await arrive(); await same(); assert.equal((await row(60)).name, "Perdida", "it is really done now"); continue; }
    assert.deepEqual(owed(), [1, 60].map((n) => ({ owner: ANA, kind: "list", review_id: L(n) })));
    assert.deepEqual((await Promise.all([tell(), tell()])).reduce((a, b) => a + b), 2); assert.equal(await tell(), 0); assert.deepEqual(owed(), []); const told = await notices(); assert.deepEqual(told.map((n) => [n.user_id, n.title, n.data.link]), [1, 2].map(() => [ANA, "Su lista no se guardó", "/listas"]));
    assert.deepEqual(told.map((n) => n.message).sort(), ['No pudimos guardar el último cambio de su lista "Mis sodas". Abra sus listas e inténtelo de nuevo.', "No pudimos guardar el último cambio de su lista. Abra sus listas e inténtelo de nuevo."]); assert.equal(app.localizedNotificationCopy(told[0], "en").title, "Your list was not saved");
    // Done again, and it arrived: nothing to tell. And whoever leaves takes the note along.
    await back("dir_saved_lists"); lose(); await create(ANA, 61); await gone("dir_saved_lists"); await arrive(); await back("dir_saved_lists"); await create(ANA, 61); await arrive(); assert.equal(await tell(), 0); assert.deepEqual(owed(), []); assert.equal((await notices()).length, 2);
    lose(); await create(LUIS, 62); await gone("dir_saved_lists"); await arrive(); assert.equal(owed().length, 1); await app.olvidarListas(LUIS); assert.deepEqual(owed(), []); await back("dir_saved_lists");
  }
});

test("the limits are those of the database", async () => {
  await on(); const now = Date.now(); globalThis.__d1.sql.exec(`insert into first_actions(area,owner,id,n,input,at) with recursive c(i) as(select 1 union all select i+1 from c where i<299) select 'guardados','${ANA}','a'||i,'n','{}',${now} from c`);
  s.asked.length = 0; await add(ANA, 1, 1); assert.ok(first()); s.asked.length = 0; await remove(ANA, 1, 2); assert.ok(s.asked.includes("dir_saved_list_mutate"), "the 301st is asked to the database"); await same();
  await admin(`insert into dir_places(id,slug,name,vertical_id,status) select gen_random_uuid(),'muchos-'||n,'Lugar','restaurant','published' from generate_series(1,500) n;insert into dir_saved_list_items(list_id,place_id) select '${L(3)}',id from dir_places where slug like 'muchos-%' limit 499`); for (let i = 0; i < 8; i++) await minute();
  assert.equal((await add(LUIS, 3, 1)).status, 429); assert.equal((await inside(3)).length, 500); await same();
});

test("switched off and on with changes on their way, and D1 only starts with everything in place", async () => {
  await on(); lose(); await create(ANA, 10); process.env[WRITE] = "0"; assert.equal((await add(ANA, 10, 1)).status, 503, "it waits for its turn"); assert.ok((await lists(ANA)).some((l) => l.listId === L(10)));
  age(20_000); assert.equal((await add(ANA, 10, 1)).revision, 2); assert.ok(s.asked.includes("dir_saved_list_mutate")); await drain(); assert.equal(state("leads"), "0"); await minute(); await same(); assert.deepEqual(await inside(10), ["soda-dos"]);
  process.env[WRITE] = "1"; fresh(); await drain(); assert.equal(state("leads"), "1"); lose(); await change(ANA, 10, 2, "rename", { name: "En vuelo" }); set("schema", "apagada"); age(); assert.equal((await change(ANA, 10, 3, "delete")).status, "deleted"); await drain(); assert.equal(state("leads"), "0"); set("schema", "1"); await minute(); await same(); assert.deepEqual([(await row(10)).name, (await row(10)).status], ["En vuelo", "deleted"]);
  // With every switch off the queue still goes.
  await drain(); assert.equal(state("leads"), "1"); lose(); await add(ANA, 1, 1); SWITCHES.forEach((k) => delete process.env[k]); age(); await drain(); assert.deepEqual(pending(), []); assert.deepEqual(await inside(1), ["soda-dos", "soda-uno"]); assert.equal(state("leads"), "0");
  // The places copied too late, or a write of a seller halfway: Supabase decides.
  await start(); await on(); set("fresh_at", Date.now() - 11 * 60_000, "resenas"); await add(ANA, 1, 1); assert.ok(s.asked.includes("dir_saved_list_mutate")); fresh(); set("hold", Date.now()); s.asked.length = 0; await remove(ANA, 1, 2); assert.ok(s.asked.includes("dir_saved_list_mutate"));
  for (const [dir, files] of [[base.before, FILES], [base.after, FILES.slice(0, -1)], [base.after, FILES.slice(0, -2)]]) { await start(dir, files); await on({ write: false }); process.env[WRITE] = "1"; await drain(); assert.notEqual(state("leads"), "1"); assert.equal((await add(ANA, 1, 1)).revision, 2); assert.deepEqual(await inside(1), ["soda-dos", "soda-uno"]); }
});

test("only the service calls 839, undoing it leaves the lists working, and the switch travels in the deploy", async () => {
  await s.pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) for (const f of ["apply_dir_saved_lists(jsonb,jsonb)", "apply_dir_saved_list_items(jsonb,jsonb)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') p`))[0].p, false);
  await s.pg.exec(read("docs/infra/rollback/839_saved_lists_from_d1.sql")); await s.pg.exec("set role service_role"); assert.equal((await add(ANA, 1, 1)).revision, 2); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /SAVED_D1_WRITE: \$\{\{ vars\.SAVED_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"SAVED_D1_WRITE"/);
});
