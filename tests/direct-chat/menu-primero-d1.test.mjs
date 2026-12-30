// Run: node --test tests/direct-chat/menu-primero-d1.test.mjs
// D1 saves a change of the menu of a business first and Supabase receives it after (docs/infra/menu-primero-d1.md): the real routes and readers over 270 to
// 289, 808 to 813, 843, 904 and 909 on an in-memory Postgres and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, canonical, client, d1, migration, part, person, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, EVA, MARTA, ADMIN] = [1, 2, 3, 4, 7].map(uid), P = (n) => uid(100 + n), S = (n) => uid(200 + n), I = (n) => uid(1000 + n);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true" });
console.error = console.warn = console.log = () => {};
const VIEWS = ["pro_menu_settings", "pro_menu_sections", "pro_menu_items"], WRITE = "PLACE_D1_WRITE", SWITCHES = ["REVIEWS_D1_SYNC", "PLACE_D1_SYNC", "PLACE_D1_READ", WRITE];
const bundle = bundler({
  "@/lib/pro/route-common": "export const proSameOrigin=()=>!globalThis.__foreign;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>globalThis.__who?{user:globalThis.__who,db:globalThis.__db}:{error:new Response('{}',{status:401})};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>globalThis.__member??null;", "@/lib/pro/api-access-module": "export const proHasModule=async()=>true;", "@/lib/pro/enabled": "export const PRO_ENABLED=true;",
  "next/headers": "export const cookies=async()=>({set(){},has:()=>false});",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {refreshAreas} from './src/lib/data-d1';
 export * as route from './src/app/api/negocio/menu/route';export * as pro from './src/app/api/pro/menu/route';export {placeFromCopy} from './src/lib/directory/d1/place';export {menuAct} from './src/lib/directory/d1/menu-first';export {menuToEdit} from './src/lib/directory/menu-write';`;

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, { TABLES, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text);create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(migration(n));
  const other = migration("808");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}));grant select,insert,update,delete on ${t} to service_role`);
  await pg.exec("grant select on profiles,professionals to service_role");
  await pg.exec(other); for (const n of ["809", "810", "811", "812", "813"]) await pg.exec(migration(n));
  await pg.exec(migration("837").match(/create function public\.area_apply[\s\S]*?\nend \$\$;/)[0]); await pg.exec(migration("843")); await pg.exec(part(migration("904"), /create or replace function public\.area_apply[\s\S]*?\nend \$\$;/));
  await pg.exec("revoke all on function area_apply(text[],jsonb,timestamptz) from public;grant execute on function area_apply(text[],jsonb,timestamptz) to service_role");
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("909"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("ficha");
let app, acts = 0;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows, count = async (sql) => Number((await many(`select count(*) n from ${sql}`))[0].n);
const admin = async (sql) => { await s.pg.exec(`reset role;${sql};set role service_role`); };
const rpc = async (name, a) => { const r = await client(s, "admin").rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const place = (n, slug, vertical = "restaurant", claim = "claimed", status = "published") => `insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${P(n)}','${slug}','Lugar ${n}','${vertical}','${status}','${claim}');`;
const manages = (n, who, k, more = "") => `insert into dir_place_managers(id,place_id,user_id,role,granted_by${more && ",status,revoked_at,revoke_reason"}) values('${uid(400 + k)}','${P(n)}','${who}','manager','${ADMIN}'${more});`;
const section = (n, p, sort, status = "active") => `insert into pro_menu_sections(id,place_id,name_es,sort,status) values('${S(n)}','${P(p)}','Sección ${n}',${sort},'${status}');`;
const item = (n, p, sec, sort, status = "published") => `insert into pro_menu_items(id,place_id,section_id,name_es,price_minor,sort,status) values('${I(n)}','${P(p)}','${S(sec)}','Plato ${n}',${n * 1000},${sort},'${status}');`;
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,9) n;insert into profiles(id) select id from auth.users;update profiles set role='admin' where id='${ADMIN}';
${place(1, "soda-uno")}${place(2, "soda-dos", "cafe_bar", "disputed")}${place(3, "sin-reclamar", "restaurant", "unclaimed")}${place(4, "farmacia", "pharmacy")}${place(5, "soda-luis")}
${manages(1, ANA, 1)}${manages(2, ANA, 2)}${manages(3, ANA, 3)}${manages(4, ANA, 4)}${manages(5, LUIS, 5)}${manages(1, MARTA, 6, ",'revoked',now(),'left'")}
insert into pro_menu_settings(place_id) values('${P(1)}'),('${P(5)}');${section(1, 1, 0)}${section(2, 1, 1)}${section(3, 1, 2, "archived")}${section(9, 5, 0)}
${item(1, 1, 1, 0)}${item(2, 1, 1, 1)}${item(3, 1, 1, 2, "draft")}${item(4, 1, 1, 3, "archived")}${item(5, 1, 2, 0, "draft")}${item(90, 5, 9, 0)}`;
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0019_favorites", "0024_favorites_first", "0027_saved_lists_first", "0047_menus_first", "0051_refused_changes"];
const start = async (dir = base.after, files = FILES) => {
  SWITCHES.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); acts = 0;
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await s.pg.exec("set role service_role");
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin", "profiles"), __who: null, __session: sessionOf(client(s, "session", "profiles")), __ctx: undefined, __foreign: false, __member: null });
  app = await bundle(SOURCE);
};
beforeEach(() => start()); after(() => s.pg?.close());
const AREAS = ["resenas", "ficha"], fresh = () => AREAS.forEach((a) => set("fresh_at", Date.now(), a));
const drain = () => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env), minute = async () => { await drain(); for (const a of AREAS) await app.syncArea(globalThis.__d1, rpc, a, HOST); fresh(); };
async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (const a of AREAS) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  fresh(); await drain(); if (write) assert.equal(state("leads"), "1"); else assert.notEqual(state("leads"), "1"); s.asked.length = 0;
}
const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r)));
/** Both databases the same, row by row and column by column, and nothing left to send. */
const same = async (message) => { for (const t of VIEWS) assert.deepEqual(copy(t), sorted((await many(`select to_jsonb(t) j from public.${t} t`)).map((r) => Object.fromEntries(Object.keys(app.TABLES[t]).map((c) => [c, r.j[c]])))), message ?? t); assert.deepEqual(pending(), [], message ?? "pending"); };
const calls = (r) => async (who, method, { body, query = "", headers = {} } = {}) => { person(who); const a = await app[r][method](new Request(`https://site.test/api/menu${query}`, { method, headers: { "content-type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: a.status, body: await a.json().catch(() => null) }; };
const own = calls("route"), pro = calls("pro"), menu = (who, p = 1, r = own) => r(who, "GET", { query: `?placeId=${P(p)}` });
const change = (who, action, more = {}, p = 1, r = own) => r(who, "POST", { body: { actionId: uid(9000 + ++acts), placeId: P(p), action, ...more } });
const dish = (nameEs, more = {}) => ({ nameEs, priceMinor: 350055, ...more }), revOf = async (n, t = "items") => (await many(`select revision r from pro_menu_${t} where id=$1`, [t === "items" ? I(n) : S(n)]))[0]?.r;
const first = () => s.asked.includes("area_apply") && !s.asked.includes("pro_menu_mutate"), lose = () => { s.slow = { before: async () => { throw new Error("down"); } }; };
const nameOf = async (n) => (await many("select name_es n from pro_menu_items where id=$1", [I(n)]))[0]?.n;

/** Every action, allowed and not, with the answer and what is left. */
async function everything() {
  const out = [], run = async (...a) => { const r = await change(...a); out.push([a[1], r.status, r.body]); return r; };
  await run(ANA, "settings", { revision: 1, pricesIncludeIva: false, pricesIncludeService: true, serviceCharge: true }); await run(ANA, "settings", { revision: 1, pricesIncludeIva: true, pricesIncludeService: false, serviceCharge: true });
  await run(ANA, "settings", { revision: 2, pricesIncludeIva: true, pricesIncludeService: false, serviceCharge: false }); await run(ANA, "settings", { revision: 3, pricesIncludeIva: true, pricesIncludeService: true, serviceCharge: false });
  await run(ANA, "section_create", { sectionId: S(10), section: { nameEs: "  Postres \"ñ\" 🙂 ", nameEn: "", descriptionEs: "Del día" } }); await run(ANA, "section_create", { sectionId: S(10), section: { nameEs: "Otra" } }); await run(ANA, "section_create", { sectionId: S(9), section: { nameEs: "Ajena" } });
  await run(ANA, "section_update", { sectionId: S(10), revision: 1, section: { nameEs: "Postres", nameEn: "Desserts" } }); await run(ANA, "section_update", { sectionId: S(10), revision: 1, section: { nameEs: "x" } }); await run(ANA, "section_update", { sectionId: S(3), revision: 1, section: { nameEs: "x" } }); await run(ANA, "section_update", { sectionId: S(9), revision: 1, section: { nameEs: "x" } });
  await run(ANA, "item_create", { itemId: I(10), sectionId: S(10), item: dish("Flan", { nameEn: "Flan", descriptionEs: "Con \"coco\"", dietary: ["vegano", "sin_gluten"], availableFrom: "08:00", availableUntil: "10:30", photoUrl: "https://site.test/flan.webp", photoAltEs: "Un flan", status: "published" }) });
  await run(ANA, "item_create", { itemId: I(11), sectionId: S(1), item: dish("Casado") }); await run(ANA, "item_create", { itemId: I(11), sectionId: S(1), item: dish("Otro") }); await run(ANA, "item_create", { itemId: I(12), sectionId: S(3), item: dish("x") }); await run(ANA, "item_create", { itemId: I(12), sectionId: S(9), item: dish("x") }); await run(ANA, "item_create", { itemId: I(12), sectionId: S(1), item: dish("x", { priceMinor: -1 }) });
  await run(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish("Gallo pinto", { status: "published", availability: "sold_out" }) }); await run(ANA, "item_update", { itemId: I(1), revision: 2, sectionId: S(2), item: dish("Gallo pinto", { priceMinor: 0 }) }); await run(ANA, "item_update", { itemId: I(1), revision: 2, sectionId: S(2), item: dish("x") });
  await run(ANA, "item_update", { itemId: I(4), revision: 1, sectionId: S(1), item: dish("x") }); await run(ANA, "item_update", { itemId: I(90), revision: 1, sectionId: S(1), item: dish("x") }); await run(ANA, "item_update", { itemId: I(2), revision: 1, sectionId: S(9), item: dish("x") });
  await run(ANA, "items_reorder", { sectionId: S(1), itemIds: [I(11), I(3), I(2)] }); await run(ANA, "items_reorder", { sectionId: S(1), itemIds: [I(11), I(3)] }); await run(ANA, "items_reorder", { sectionId: S(1), itemIds: [I(11), I(3), I(90)] }); await run(ANA, "items_reorder", { sectionId: S(9), itemIds: [I(90)] });
  await run(ANA, "sections_reorder", { sectionIds: [S(10), S(2), S(1)] }); await run(ANA, "sections_reorder", { sectionIds: [S(10), S(2)] }); await run(ANA, "sections_reorder", { sectionIds: [S(10), S(2), S(1)] });
  await run(ANA, "items_publish", { itemIds: [I(3), I(2), I(5)] }); await run(ANA, "items_publish", { itemIds: [I(4)] }); await run(ANA, "items_publish", { itemIds: [I(90)] });
  await run(ANA, "section_archive", { sectionId: S(10), revision: 3 }); await run(ANA, "item_archive", { itemId: I(10), revision: 9 }); await run(ANA, "item_archive", { itemId: I(10), revision: 1 }); await run(ANA, "item_archive", { itemId: I(10), revision: 2 }); await run(ANA, "section_archive", { sectionId: S(10), revision: 3 });
  // A menu that had nothing, in a café whose claim is in dispute; and places without a menu.
  await run(ANA, "section_create", { sectionId: S(20), section: { nameEs: "Cafés" } }, 2); await run(ANA, "settings", { revision: 1, pricesIncludeIva: true, pricesIncludeService: false, serviceCharge: true }, 2);
  for (const p of [3, 4, 5, 77]) await run(ANA, "section_create", { sectionId: S(30), section: { nameEs: "x" } }, p);
  await run(ANA, "nada"); await run(ANA, "items_publish", { itemIds: [I(3), I(3)] });
  return out;
}

test("the same answers, menus and rows off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const out = await everything(), bare = async (t) => sorted((await many(`select to_jsonb(t)-'{created_at,updated_at}'::text[] j from pro_menu_${t} t`)).map((r) => r.j)); if (mode === "first") { age(); await drain(); }
    const seen = [], q = globalThis.__d1.queries; if (mode === "copy") { await menu(ANA); await menu(ANA, 1, pro); assert.equal(globalThis.__d1.queries, q, "D1 is not asked while it was never first"); }
    for (const p of [1, 2, 3, 4, 5]) { const r = await menu(ANA, p); seen.push([r.status, canonical(r.body)]); }
    const open = mode === "off" ? (await rpc("dir_place_menu_public", { p_slug: "soda-uno" })) : (await app.placeFromCopy("dir_place_menu_public", { p_slug: "soda-uno" })).data;
    all[mode] = [out, seen, await bare("settings"), await bare("sections"), await bare("items"), canonical({ ...open, updatedAt: null })]; if (mode !== "off") await same(mode);
    all[`${mode} history`] = sorted((await many("select place_id p,action a,entity_id e from pro_menu_history where action not in('sections_reorder','items_reorder','items_publish')")).map((r) => r));
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off); assert.deepEqual(all["first history"], all["off history"]);
  assert.deepEqual(all.off[0].map((r) => r[1]), [200, 409, 200, 400, 200, 409, 409, 200, 409, 404, 404, 200, 200, 409, 404, 404, 400, 200, 200, 409, 404, 404, 404, 200, 409, 409, 404, 200, 409, 200, 200, 409, 409, 409, 409, 200, 404, 200, 200, 200, 403, 400, 403, 404, 400, 400]);
});

test("D1 first: one call takes it to Supabase, opening and saving ask nothing else; what is not clearly allowed is decided there", async () => {
  await start(); const ask = async (f) => { s.asked.length = 0; await f(); return s.asked.filter((x) => !/profiles$/.test(x)); };
  const save = () => change(ANA, "section_create", { sectionId: uid(700 + ++acts), section: { nameEs: "Nueva" } }), before = [await ask(save), await ask(() => menu(ANA))];
  await start(); await on({ write: false }); const copying = [await ask(save), await ask(() => menu(ANA))]; await start(); await on(); const now = [await ask(save), await ask(() => menu(ANA))];
  assert.deepEqual(before, [["admin:professionals", "pro_menu_mutate"], ["pro_menu_read"]]); assert.deepEqual([copying[0].includes("pro_menu_mutate"), copying[1]], [true, ["pro_menu_read"]]); assert.ok(copying[0].length >= 3); assert.deepEqual(now, [["admin:professionals", "area_apply"], []]); await same();
  assert.equal(await count("area_sync_log"), 0);
  for (const f of [() => change(ANA, "item_archive", { itemId: I(1), revision: 7 }), () => change(LUIS, "item_archive", { itemId: I(1), revision: 1 }), () => change(ANA, "item_create", { itemId: I(40), sectionId: S(1), item: dish("x", { photoUrl: "https://site.test/ñandú.webp" }) })]) assert.ok((await ask(f)).includes("pro_menu_mutate"));
  await same(); assert.equal((await many("select photo_url u from pro_menu_items where id=$1", [I(40)]))[0].u, "https://site.test/ñandú.webp");
});

test("another account cannot read or change it: a client, another professional, whoever no longer manages it, nobody; by neither route", async () => {
  await on(); const before = VIEWS.map(copy), rows = await many("select * from pro_menu_items order by id");
  const TRIES = [["settings", { revision: 1, pricesIncludeIva: false, pricesIncludeService: false, serviceCharge: true }], ["section_create", { sectionId: S(50), section: { nameEs: "x" } }], ["section_update", { sectionId: S(1), revision: 1, section: { nameEs: "x" } }], ["section_archive", { sectionId: S(2), revision: 1 }], ["sections_reorder", { sectionIds: [S(2), S(1)] }],
    ["item_create", { itemId: I(50), sectionId: S(1), item: dish("x") }], ["item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish("x") }], ["item_archive", { itemId: I(1), revision: 1 }], ["items_reorder", { sectionId: S(1), itemIds: [I(3), I(2), I(1)] }], ["items_publish", { itemIds: [I(3)] }]];
  for (const r of [own, pro]) for (const [who, status] of [[EVA, 403], [LUIS, 403], [MARTA, 403], [ADMIN, 403], [null, 401]]) {
    assert.equal((await menu(who, 1, r)).status, status); assert.ok(!JSON.stringify((await menu(who, 1, r)).body).includes("Plato"));
    for (const [action, more] of TRIES) assert.equal((await change(who, action, more, 1, r)).status, status, action);
  }
  // Luis with his own menu, and the rows of the other one.
  for (const [action, more] of TRIES.filter(([, m]) => m.sectionId !== S(50) && m.itemId !== I(50) && !("pricesIncludeIva" in m))) assert.ok([404, 409].includes((await change(LUIS, action, more, 5)).status), action);
  assert.equal((await change(LUIS, "item_create", { itemId: I(51), sectionId: S(1), item: dish("x") }, 5)).status, 404); assert.equal((await change(LUIS, "item_update", { itemId: I(90), revision: 1, sectionId: S(1), item: dish("x") }, 5)).status, 404);
  globalThis.__foreign = true; assert.equal((await change(ANA, ...TRIES[1])).status, 403); globalThis.__foreign = false; assert.equal((await own(ANA, "POST", { headers: { "x-pro-expected-actor": LUIS }, body: { actionId: uid(9500), placeId: P(1), action: "item_archive", itemId: I(1), revision: 1 } })).status, 403);
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.ok((await change(ANA, ...TRIES[1])).status >= 401); assert.ok((await menu(ANA)).status >= 401);
  assert.deepEqual(VIEWS.map(copy), before); assert.deepEqual(await many("select * from pro_menu_items order by id"), rows); assert.deepEqual(pending(), []); assert.equal(await count("pro_menu_history"), 0);
});

test("Supabase asks again who may: what somebody saved in D1 after losing the business does not stay in either", async () => {
  await on(); lose(); assert.equal((await change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish("Tarde") })).status, 200); lose(); assert.equal((await change(ANA, "section_create", { sectionId: S(60), section: { nameEs: "Tarde" } })).status, 200); lose(); assert.equal((await change(ANA, "item_create", { itemId: I(60), sectionId: S(60), item: dish("Tarde") })).status, 200);
  await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`);
  for (let i = 0; i < 4; i++) { age(); await drain(); } await minute(); await same(); assert.equal(await nameOf(1), "Plato 1"); assert.equal(await count("pro_menu_history"), 0); assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes("Tarde")));
  // Nor directly: without who did it, by a stranger, to another place, over what was archived, or with something the table does not take.
  const write = async (t, key, row, until = 9e3) => (await rpc("area_apply", { p_tables: VIEWS, p_writes: [{ k: "x", t, key: [key], row }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok, by = (actor) => ({ carried: { id: uid(9900), actor, action: "item_update" } }), full = { section_id: S(9), name_es: "Ajeno", price_minor: 1, dietary: [], availability: "available", sort: 0, status: "published", revision: 9 };
  for (const c of [{}, { carried: null }, by(EVA), by(ANA), by(uid(999))]) { await write(VIEWS[2], I(90), { ...full, ...c }); assert.equal(await write(VIEWS[2], I(91), { ...full, ...c }), false); assert.equal(await write(VIEWS[1], S(91), { place_id: P(5), name_es: "x", sort: 0, status: "active", revision: 1, ...c }), false); await write(VIEWS[0], P(5), { service_charge: false, service_bps: 0, revision: 9, menu_version: 9, ...c }); }
  await write(VIEWS[2], I(1), { ...full, ...by(LUIS) }); await write(VIEWS[1], S(1), { place_id: P(5), name_es: "Ajeno", sort: 0, status: "active", revision: 9, ...by(LUIS) }); await write(VIEWS[2], I(90), { ...full, price_minor: -5, ...by(LUIS) });
  assert.equal(await count("pro_menu_items where name_es='Ajeno'"), 0); assert.equal(await count("pro_menu_sections where name_es='Ajeno'"), 0); assert.equal(await count("pro_menu_settings where revision=9"), 0); assert.equal(await count("pro_menu_history"), 0);
  assert.equal(await write(VIEWS[2], I(90), { ...full, ...by(LUIS) }), true); assert.equal(await nameOf(90), "Ajeno"); await write(VIEWS[2], I(90), { ...full, name_es: "Viejo", revision: 8, ...by(LUIS) }); assert.equal(await nameOf(90), "Ajeno");
  await assert.rejects(write(VIEWS[2], I(90), { ...full, revision: 10, ...by(LUIS) }, -1), /too late/); await assert.rejects(write(VIEWS[2], I(92), { ...full, section_id: S(77), ...by(LUIS) }), /not arrived/);
});

test("two at once: one is saved and the other is told to reload; the same action asked twice is done once", async () => {
  await on(); const up = (name) => change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish(name) }); assert.deepEqual((await Promise.all([up("A"), up("B")])).map((r) => r.status).sort(), [200, 409]);
  for (let i = 0; i < 3 && pending().length; i++) { age(); await drain(); } await same(); assert.equal(await revOf(1), 2);
  const again = { actionId: uid(8000), placeId: P(1), action: "item_create", itemId: I(20), sectionId: S(1), item: dish("Una") }, twins = await Promise.all([own(ANA, "POST", { body: again }), own(ANA, "POST", { body: again })]); assert.deepEqual(twins[0], twins[1]); assert.equal(twins[0].status, 200);
  assert.equal((await own(ANA, "POST", { body: { ...again, item: dish("Otra") } })).status, 400); age(); await drain(); await same(); assert.equal(await count("pro_menu_history where action='item_create'"), 1);
});

test("the limits are those of the database, also with many at once", async () => {
  await admin(`insert into pro_menu_sections(id,place_id,name_es,sort) select gen_random_uuid(),'${P(1)}','x',n from generate_series(5,40) n;insert into pro_menu_items(id,place_id,section_id,name_es,price_minor,sort,status) select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'${P(1)}','${S(1)}','x',1,n+10,'draft' from generate_series(1,295) n`); await on();
  const sections = await Promise.all([1, 2, 3, 4].map((n) => change(ANA, "section_create", { sectionId: S(70 + n), section: { nameEs: "x" } }))); assert.deepEqual(sections.map((r) => r.status).sort(), [200, 200, 409, 409]);
  const items = await Promise.all([1, 2, 3].map((n) => change(ANA, "item_create", { itemId: I(70 + n), sectionId: S(1), item: dish("x") }))); assert.deepEqual(items.map((r) => [r.status, r.body.reason ?? ""]).sort(), [[200, ""], [409, "item_cap"], [409, "item_cap"]]);
  for (let i = 0; i < 3 && pending().length; i++) { age(); await drain(); } await same();
  // All of them published, and then in another order, in one action each.
  const ids = (await many("select id from pro_menu_items where section_id=$1 and status<>'archived' order by sort", [S(1)])).map((r) => r.id); s.asked.length = 0; assert.equal((await change(ANA, "items_publish", { itemIds: ids })).status, 200); assert.ok(first()); for (let i = 0; i < 9 && pending().length; i++) { age(); await drain(); } await same(); assert.equal(await count(`pro_menu_items where section_id='${S(1)}' and status='draft'`), 0);
  assert.equal((await change(ANA, "items_reorder", { sectionId: S(1), itemIds: [...ids].reverse() })).status, 200); for (let i = 0; i < 9 && pending().length; i++) { age(); await drain(); } await same(); assert.deepEqual((await many("select id from pro_menu_items where section_id=$1 and status<>'archived' order by sort", [S(1)])).map((r) => r.id), [...ids].reverse());
});

test("Supabase failing while it is sent: it is kept, shown to whoever edits and to the public, and sent once; without D1 nothing is said to be saved", async () => {
  await on(); lose(); assert.equal((await change(ANA, "section_create", { sectionId: S(10), section: { nameEs: "Postres" } })).status, 200); assert.equal((await change(ANA, "item_create", { itemId: I(10), sectionId: S(10), item: dish("Flan", { status: "published" }) })).status, 200);
  const flan = (m) => m.sections.find((x) => x.nameEs === "Postres")?.items[0]?.nameEs; assert.equal(await nameOf(10), undefined); assert.equal(flan((await menu(ANA)).body), "Flan"); assert.equal(flan((await app.placeFromCopy("dir_place_menu_public", { p_slug: "soda-uno" })).data), "Flan");
  await minute(); assert.equal(flan((await menu(ANA)).body), "Flan", "the copy does not take it away"); age(); await drain(); age(); await drain(); await same(); assert.equal(await nameOf(10), "Flan");
  // The answer is lost: sent again, written once.
  s.slow = { after: async () => { throw new Error("lost"); } }; await change(ANA, "item_archive", { itemId: I(10), revision: 1 }); age(); await drain(); await same(); assert.equal(await count("pro_menu_history where action='item_archive'"), 1); assert.equal(await count("pro_menu_history"), 3);
  // Changed again while the first one was on its way: the last one stays.
  s.slow = { before: async () => { await change(ANA, "item_update", { itemId: I(1), revision: 2, sectionId: S(1), item: dish("Segundo") }); } }; await change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish("Primero") }); for (let i = 0; i < 3; i++) { age(); await drain(); } await same(); assert.equal(await nameOf(1), "Segundo"); assert.equal(await revOf(1), 3);
  const before = VIEWS.map(copy); for (const v of ["1", "0"]) { process.env[WRITE] = v; globalThis.__d1.down = true; s.asked.length = 0; assert.equal((await change(ANA, "item_archive", { itemId: I(2), revision: 1 })).status, 503); assert.ok(!s.asked.includes("pro_menu_mutate")); globalThis.__d1.down = false; } process.env[WRITE] = "1"; assert.deepEqual(VIEWS.map(copy), before);
});

test("the Pro editor writes and reads in Supabase after what D1 saved first; a member of the team keeps the permissions of the role", async () => {
  await on(); lose(); await change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish("Desde Mi negocio") }); age(20_000);
  const seen = (await menu(ANA, 1, pro)).body; assert.equal(seen.sections[0].items[0].nameEs, "Desde Mi negocio"); await same();
  lose(); await change(ANA, "item_archive", { itemId: I(2), revision: 1 }); age(20_000); assert.equal((await change(ANA, "item_update", { itemId: I(1), revision: 2, sectionId: S(1), item: dish("Desde Pro") }, 1, pro)).status, 200); await same(); assert.deepEqual([await nameOf(1), (await many("select status s from pro_menu_items where id=$1", [I(2)]))[0].s], ["Desde Pro", "archived"]);
  assert.equal((await menu(ANA)).body.sections[0].items.find((i) => i.id === I(1)).nameEs, "Desde Pro");
  // While what waits cannot be sent, neither goes ahead.
  lose(); await change(ANA, "item_archive", { itemId: I(3), revision: 1 }); s.down = true; age(20_000); assert.equal((await change(ANA, "items_publish", { itemIds: [I(3)] }, 1, pro)).status, 503); assert.equal((await menu(ANA, 1, pro)).status, 503); s.down = false;
  globalThis.__member = { ownerId: ANA, memberId: EVA }; for (let i = 0; i < 2; i++) { age(); await drain(); } await same(); assert.equal((await change(ANA, "item_archive", { itemId: I(1), revision: 3 }, 1, pro)).status, 403); await same();
});

test("a text that Supabase cannot keep is refused at once, as always, and does not hold back what comes after", async () => {
  const bad = ["Casado\u0000", "Casado \ud800 x", "\udc00"], answers = async () => { const out = []; for (const name of bad) out.push((await change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish(name) })).status); return out; };
  await start(); const off = await answers(); assert.ok(off.every((x) => x >= 400), String(off)); await start(); await on(); assert.deepEqual(await answers(), off); assert.deepEqual(pending(), []);
  assert.equal((await change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish(`Casado 🙂 ${"\\"}u0000`) })).status, 200); await same(); assert.equal(await nameOf(1), `Casado 🙂 ${"\\"}u0000`);
});

test("back at once: switched off with changes on their way, nothing is lost, and D1 only starts with everything in place", async () => {
  await on(); lose(); await change(ANA, "item_update", { itemId: I(1), revision: 1, sectionId: S(1), item: dish("En vuelo") }); process.env[WRITE] = "0"; assert.equal((await change(ANA, "item_archive", { itemId: I(1), revision: 2 })).status, 503, "it waits for its turn"); age(20_000);
  assert.equal((await menu(ANA)).body.sections[0].items[0].nameEs, "En vuelo"); s.asked.length = 0; assert.equal((await change(ANA, "item_update", { itemId: I(1), revision: 2, sectionId: S(1), item: dish("Después") })).status, 200); assert.ok(s.asked.includes("pro_menu_mutate")); await drain(); assert.equal(state("leads"), "0"); await minute(); await same(); assert.equal(await nameOf(1), "Después");
  process.env[WRITE] = "1"; fresh(); await drain(); assert.equal(state("leads"), "1"); lose(); await change(ANA, "item_archive", { itemId: I(2), revision: 1 }); set("schema", "apagada"); age(); assert.equal((await change(ANA, "item_archive", { itemId: I(3), revision: 1 })).status, 200); await drain(); assert.equal(state("leads"), "0"); set("schema", "1"); await minute(); await same(); assert.equal(await count("pro_menu_items where status='archived'"), 3);
  await drain(); lose(); await change(ANA, "section_archive", { sectionId: S(2), revision: 1 }); await change(ANA, "item_archive", { itemId: I(5), revision: 1 }); SWITCHES.forEach((k) => delete process.env[k]); age(); await drain(); age(); await drain(); assert.deepEqual(pending(), []);
  // The places copied too late, or a write of somebody halfway: Supabase decides.
  await start(); await on(); set("fresh_at", Date.now() - 11 * 60_000, "resenas"); await change(ANA, "item_archive", { itemId: I(1), revision: 1 }); assert.ok(s.asked.includes("pro_menu_mutate")); fresh(); set("hold", Date.now()); s.asked.length = 0; await change(ANA, "item_archive", { itemId: I(2), revision: 1 }); assert.ok(s.asked.includes("pro_menu_mutate"));
});

test("before 909 or 0047 the copy goes on as it was, and 909 fills the new columns", async () => {
  const plain = FILES.filter((f) => !f.startsWith("0047")), saves = async () => { assert.equal((await change(ANA, "item_archive", { itemId: I(1), revision: 1 })).status, 200); const m = await menu(ANA); assert.equal(m.status, 200); assert.equal(m.body.sections[0].items.length, 2); assert.equal((await app.placeFromCopy("dir_place_menu_public", { p_slug: "soda-uno" })).data.sections.length, 1); };
  for (const files of [plain, FILES]) { await start(base.before, files); await on({ write: false }); process.env[WRITE] = "1"; await drain(); assert.notEqual(state("leads"), "1"); await saves(); }
  // 909 arrives with 0047 already there: what was copied without revisions is not used, and is copied again.
  await admin(migration("909")); await drain(); await saves2(); for (let i = 0; i < 4; i++) { const t = Date.now() + i * 60_000; for (const a of AREAS) await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); } fresh(); await drain(); assert.equal(state("leads"), "1"); await same();
  s.asked.length = 0; assert.equal((await change(ANA, "item_archive", { itemId: I(3), revision: 1 })).status, 200); assert.ok(first()); await same();
  async function saves2() { assert.equal((await change(ANA, "section_create", { sectionId: S(80), section: { nameEs: "Entre tanto" } })).status, 200); assert.ok((await menu(ANA)).body.sections.some((x) => x.id === S(80))); }
  // Undone: the menus go on, and the copy too.
  process.env[WRITE] = "0"; await drain(); await admin(read("docs/infra/rollback/909_menus_from_d1.sql")); for (let i = 0; i < 4; i++) { const t = Date.now() + i * 60_000; for (const a of AREAS) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t)).reason, undefined); } fresh(); assert.equal((await change(ANA, "section_archive", { sectionId: S(80), revision: 1 })).status, 200); assert.equal((await menu(ANA)).status, 200);
});

test("nothing of a person goes to D1 but who did it, for a day; only the service calls 909, and the switch travels in the deploy", async () => {
  await on(); await change(ANA, "item_archive", { itemId: I(1), revision: 1 }); const kept = () => globalThis.__d1.sql.prepare("select owner,input from first_actions").all(); assert.deepEqual(kept().map((r) => r.owner), [P(1)]); for (const t of VIEWS) assert.ok(!/phone|email|actor|member/.test(Object.keys(app.TABLES[t]).join())); globalThis.__d1.sql.exec("update first_actions set at=at-90000000"); await drain(); assert.deepEqual(kept(), []);
  for (const { tbl, cols } of await many("select tbl,cols from area_sync_tables where tbl like 'pro_menu_%'")) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort()); assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((c) => !c.startsWith("_")).sort(), [...cols].sort());
    for (const { c, d } of await many("select column_name c,data_type d from information_schema.columns where table_name=$1 and column_name=any($2)", [tbl, app.LATER_COLUMNS[tbl]])) assert.equal(app.TABLES[tbl][c], d === "integer" ? "num" : "text");
  }
  await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) for (const f of ["apply_pro_menu_settings(jsonb,jsonb)", "apply_pro_menu_sections(jsonb,jsonb)", "apply_pro_menu_items(jsonb,jsonb)", "pro_menu_change_allowed(uuid,jsonb)", "pro_menu_change_noted(uuid,jsonb,text,text,uuid,jsonb,jsonb)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') p`))[0].p, false);
  await start(); await change(ANA, "item_archive", { itemId: I(1), revision: 1 }); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /PLACE_D1_WRITE: \$\{\{ vars\.PLACE_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"PLACE_D1_WRITE"/);
});
