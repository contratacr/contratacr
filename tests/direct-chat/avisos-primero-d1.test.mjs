// Run: node --test tests/direct-chat/avisos-primero-d1.test.mjs
// D1 saves the notices of a person first and Supabase receives them after (docs/infra/avisos-primero-d1.md): the real route, the one door and the
// signals, over 167, 236, 806, 808, 823, 837, 843 and 845 on an in-memory Postgres and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, person, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const ANA = uid(1), LUIS = uid(2), ADMIN = uid(3), CERO = uid(4), CONV = uid(50), CASO = uid(900), T = "notifications";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
let logged = []; console.error = console.warn = (...a) => { logged.push(a.join(" ")); if (process.env.VER) process.stderr.write(a.join(" ") + "\n"); }; console.log = () => {};
const SWITCHES = ["NOTICES_D1_SYNC", "NOTICES_D1_READ", "NOTICES_D1_WRITE", "TIEMPO_REAL_AVISOS"], WRITE = SWITCHES[2];
const bundle = bundler({
  "@/lib/after-response": "export const despuesDeResponder=(work)=>{globalThis.__later.push(work);};",
  "./areas-server": "export const areasEncendidas=()=>['avisos','chat'];export const areaEncendida=()=>true;export const enlaceTiempoReal=async()=>({idFromName:(p)=>p,get:(p)=>({avisar:async(s)=>{await globalThis.__heard(p,s);},cerrar:async()=>{}})});",
  "@/lib/push/notify": "export const sendNotificationPush=async()=>{};",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';
 export * as route from './src/app/api/notifications/route';export {avisar as dar} from './src/lib/notifications/avisar';export * as emitir from './src/lib/realtime/emitir';
 export {insertOnceNotifications} from './src/lib/notifications/once';export {leerPrimero} from './src/lib/notifications/primero';export {olvidarAvisos} from './src/lib/account-deletion/olvidar';`;

const m845 = migration("845"), undo845 = read("docs/infra/rollback/845_notices_from_d1.sql");
const base = await (async () => {
  const pg = new PGlite(), m167 = migration("167"), m806 = migration("806"), m236 = migration("236");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create table profiles(id uuid primary key,role text,is_disabled boolean default false,full_name text);create table professionals(id uuid primary key,profile_id uuid,business_name text);
   create table direct_conversations(id uuid primary key,client_id uuid,professional_profile_id uuid,client_unread_count int not null default 0,professional_unread_count int not null default 0,client_deleted_at timestamptz,professional_deleted_at timestamptz);
   create table direct_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid,sender_id uuid,body text,attachment_urls jsonb default '[]',card jsonb);`);
  await pg.exec(part(migration("002"), /CREATE TABLE IF NOT EXISTS public\.notifications \([\s\S]*?\n\);/).replace("uuid_generate_v4", "gen_random_uuid").replace(/\s+CHECK \(type IN \([^)]*\)\)/, " CHECK (type <> 'tipo_que_no_existe')"));
  await pg.exec(part(m167, /create table if not exists public\.notification_push_outbox \([\s\S]*?\n\);/i));
  await pg.exec(m806); await pg.exec(part(m167, /create trigger trg_capture_notification_push_outbox[\s\S]*?;/i));
  await pg.exec("create trigger t after insert on direct_messages for each row execute function notify_direct_message_recipient()");
  await pg.exec("create table notification_once_receipts(user_id uuid,type text,status text,sent_at timestamptz,primary key(user_id,type))");
  await pg.exec(part(m236, /create function public\.capture_once_notification_receipt\(\)[\s\S]*?\$\$;/)); await pg.exec(part(m236, /create trigger trg_capture_once_notification_receipt[\s\S]*?;/));
  await pg.exec("grant all on all tables in schema public to service_role;");
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(migration("808")); const m809 = migration("809");
  for (const x of [/alter table public\.area_sync_tables add column cols text\[\];/, /drop function public\.area_sync_sql\(text\);/, /create function public\.area_sync_sql[\s\S]*?\nend \$\$;/]) await pg.exec(part(m809, x));
  await pg.exec(part(migration("813"), /create function public\.area_sync_pending[\s\S]*?\$\$;/)); await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  for (const n of ["823", "837", "843"]) await pg.exec(n === "837" ? part(migration(n), /create function public\.area_apply[\s\S]*?\nend \$\$;/).concat("grant execute on function public.area_apply(text[],jsonb,timestamptz) to service_role;") : migration(n));
  const before = await pg.dumpDataDir("none"); await pg.exec(m845);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("avisos");
let app, heard;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows, one = async (sql) => Number((await many(sql))[0].n);
const rpc = async (name, a) => { const r = await client(s, "admin", T).rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const SEED = `insert into profiles(id,role,full_name) values('${ANA}','client','Ana Ejemplo'),('${LUIS}','professional','Luis Ejemplo'),('${ADMIN}','admin','Equipo'),('${CERO}',null,null);
insert into direct_conversations(id,client_id,professional_profile_id) values('${CONV}','${ANA}','${LUIS}');
insert into notifications(id,user_id,type,title,message,data,read,created_at) values
 ('${uid(101)}','${ANA}','review_received','Reseña "ñ" 🙂','Hola',null,false,now()-interval '3 hours'),
 ('${uid(102)}','${ANA}','resena_google','Reseña','Deje su reseña',null,false,now()-interval '2 hours'),
 ('${uid(103)}','${ANA}','support_reply','Soporte','Respuesta','{"ticketId":"${CASO}"}',false,now()-interval '1 hour'),
 ('${uid(104)}','${ANA}','new_job','Vacante','Ya leída','{"a":[1,null]}',true,now()-interval '5 hours'),
 ('${uid(201)}','${LUIS}','support_reply','Soporte','Para Luis','{"ticketId":"${CASO}"}',false,now()-interval '1 hour'),
 ('${uid(301)}','${ADMIN}','admin_attention','Panel','Hay un reporte','{}',false,now());delete from notification_push_outbox;`;
const FILES = ["0001_areas", "0014_notices", "0024_favorites_first", "0030_notices_first"];
const start = async (dir = base.after) => {
  SWITCHES.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); logged = []; heard = [];
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(SEED); await s.pg.exec("set role service_role");
  // 0024 also touches the favourites, which are not here.
  const db = d1(["0001_areas", "0014_notices", "0019_favorites", ...FILES.slice(2)]);
  Object.assign(globalThis, { __d1: db, __db: client(s, "admin", T), __who: null, __session: sessionOf(client(s, "session", T)), __ctx: undefined, __later: [], __heard: async (p, x) => { heard.push([p, x.map((y) => `${y.tema}:${y.que}`).join()]); } });
  app = await bundle(SOURCE);
};
beforeEach(() => start());
after(() => s.pg?.close());
const drain = (at = Date.now()) => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env, () => at);
const minute = async (at = Date.now()) => { await drain(at); return app.syncArea(globalThis.__d1, rpc, "avisos", HOST, () => at); };
const scope = (v) => set("scope", v), choose = (who, first = 1) => globalThis.__d1.sql.prepare("insert into notice_people values(?,?) on conflict do update set first=excluded.first").run(who, first);
async function on({ quien = "all", write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "avisos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), write ? "1" : "0"); scope(quien); s.asked.length = 0;
}
const later = async () => { while (globalThis.__later.length) await Promise.all(globalThis.__later.splice(0)); };
const copy = () => sorted(globalThis.__d1.sql.prepare("select * from notifications").all().map((r) => app.decodeRow(T, r)));
const source = async () => sorted((await many("select to_jsonb(t) j from notifications t")).map((r) => r.j));
const same = async (message) => { assert.deepEqual(copy(), await source(), message); assert.deepEqual(pending(), [], message); };
const get = async (who, q = "vista=lista&limite=100") => { person(who); const r = await app.route.GET(new Request(`https://site.test/api/notifications?${q}`)); return { status: r.status, ...(await r.json()) }; };
const send = async (who, method, body) => { person(who); const r = await app.route[method](new Request("https://site.test/api/notifications", { method, headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify(body) })); return r.status; };
const unread = async (who) => (await get(who, "vista=total")).count, ids = async (who, q) => (await get(who, q)).items.map((i) => i.id);
const give = (user_id, llave, extra = {}) => app.dar(globalThis.__db, { user_id, llave, type: "new_job", title: "T", message: "M", data: { link: "/x" }, ...extra });
const notices = () => s.asked.filter((a) => /notifications|area_apply/.test(a));
const VIEWS = ["vista=lista", "vista=lista&limite=2", "vista=sin-leer", "vista=total", "vista=ultima", "vista=resena", `vista=desde&fecha=${new Date(Date.now() - 90 * 60_000).toISOString()}`, "vista=lista&fresco=1"];
const ADMIN_OK = { id: ADMIN, totp: true, aal: "aal2" };
const write = (text) => s.pg.query("insert into direct_messages(conversation_id,sender_id,body) values($1,$2,$3)", [CONV, LUIS, text]);

test("the same answers and rows off, copying and with D1 first, for every action; then both databases are the same", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const out = [];
    const look = async () => { for (const who of [ANA, LUIS, ADMIN_OK, CERO]) for (const v of VIEWS) { const r = await get(who, v); out.push([r.status, r.count, r.items?.map((x) => ({ ...x, created_at: null, id: null }))]); } };
    await look(); out.push((await give(ANA, "a")).nuevos.length, (await give(ANA, "a")).nuevos.length, (await give(ADMIN, "a")).nuevos.length); await later(); if (mode !== "off") await minute(); await look();
    out.push(await send(ANA, "PATCH", { ids: [uid(101)] })); await look(); out.push(await send(ANA, "PATCH", { ticketId: CASO })); await look();
    out.push(await send(ANA, "DELETE", { ids: [uid(104), uid(101)] })); await look(); out.push(await send(ANA, "PATCH", { todas: true })); await look(); out.push(await send(ANA, "DELETE", { todas: true })); await look();
    for (const bad of [{}, { ids: [] }, { ids: ["x"] }, { todas: "si" }]) out.push(await send(ANA, "PATCH", bad), await send(ANA, "DELETE", bad));
    for (const v of ["vista=otra", "vista=desde&fecha=x", "vista=desde"]) out.push((await get(ANA, v)).status);
    all[mode] = out; await later(); if (mode !== "off") { await minute(); await same(mode); }
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

test("off, D1 is not touched, also with the variable alone; on, a quiet page asks Supabase for no notice", async () => {
  for (const v of VIEWS) await get(ANA, v); await give(ANA, "a"); assert.equal(globalThis.__d1.queries, 0);
  process.env[WRITE] = "1"; await get(ANA); await give(ANA, "b"); await send(ANA, "PATCH", { todas: true }); assert.equal(globalThis.__d1.queries, 0, "without the other three it does nothing");
  await start(); await on();
  for (const v of VIEWS) assert.equal((await get(ANA, v)).status, 200);
  assert.deepEqual(s.asked, [], "nor for the account");
  await send(ANA, "PATCH", { ids: [uid(101)] }); assert.deepEqual(s.asked, ["area_apply"]); await same();
  assert.equal(await one("select count(*) n from area_sync_log"), 0, "nothing brings it back");
});

test("another account cannot read, count, mark nor delete the notices of someone else, whoever is first", async () => {
  for (const mode of ["off", "copy", "all", "only ana", "only luis", "going back", "d1 down"]) {
    await start(); if (mode !== "off") await on({ write: mode !== "copy", quien: /only/.test(mode) ? "chosen" : "all" });
    if (mode === "only ana") choose(ANA); if (mode === "only luis") choose(LUIS); if (mode === "d1 down") globalThis.__d1.down = true;
    if (mode === "going back") { s.down = true; await give(ANA, "pendiente"); scope("off"); s.down = false; }
    const before = await many(`select id,read,title from notifications where user_id='${ANA}' order by id`);
    assert.deepEqual(await ids(LUIS), [uid(201)], mode); assert.equal(await unread(LUIS), 1, mode); assert.deepEqual((await get(LUIS, "vista=sin-leer")).items.map((i) => i.id), [uid(201)], mode);
    assert.deepEqual((await get(LUIS, "vista=resena")).items, [], mode); assert.deepEqual(await ids(CERO), [], mode);
    // Even naming them, one by one or by the case, and with other spellings of the id.
    for (const [m, b] of [["PATCH", { ids: [uid(101), uid(102).toUpperCase()] }], ["PATCH", { ticketId: CASO, user_id: ANA }], ["PATCH", { todas: true, userId: ANA }], ["DELETE", { ids: [uid(101), uid(103), uid(104)] }], ["DELETE", { todas: true }]]) assert.equal(await send(LUIS, m, b), 200, mode);
    for (const [m, b] of [["PATCH", { todas: true }], ["DELETE", { todas: true }]]) assert.equal(await send(null, m, b), 401, mode);
    assert.equal((await get(null)).status, 401, mode);
    assert.deepEqual(await many(`select id,read,title from notifications where user_id='${ANA}' order by id`), before, mode); globalThis.__d1.down = false; await later();
    if (!["off", "copy"].includes(mode)) assert.equal(globalThis.__d1.sql.prepare("select count(*) n from notifications where user_id=? and read=0").get(ANA).n, mode === "going back" ? 4 : 3, mode);
    assert.ok(!heard.some(([p]) => p === ANA) || mode === "going back", `${mode}: nobody else is told`);
    // The key of one never takes the place of another's.
    assert.equal((await give(ANA, "misma", { id: uid(700) })).nuevos.length, 1); await give(LUIS, "misma", { id: uid(700) }); await later(); if (mode !== "off") { age(); await minute(); await minute(); await same(mode); }
    assert.deepEqual((await many(`select user_id from notifications where id='${uid(700)}'`)).map((r) => r.user_id), [ANA], mode);
    assert.ok(!(await ids(LUIS)).includes(uid(700)), mode);
  }
});

test("a closed account, the team and whoever did not pass the second factor are never served by D1 alone", async () => {
  await on();
  assert.equal((await get({ id: ANA, totp: true })).status, 403); assert.equal(await send({ id: ANA, totp: true }, "PATCH", { todas: true }), 403); assert.equal(await send({ id: ANA, totp: true }, "DELETE", { todas: true }), 403);
  assert.equal((await get({ id: ANA, totp: true, aal: "aal2" })).status, 200); assert.equal((await get(ADMIN)).status, 403); assert.deepEqual(await ids(ADMIN_OK), [uid(301)]);
  // Closing the account takes D1 out of the way as soon as its channels are cut, or in the next minute.
  await s.pg.exec(`update profiles set is_disabled=true where id='${ANA}'`); app.emitir.cerrarCanales(ANA); await later();
  for (const v of VIEWS) assert.equal((await get(ANA, v)).status, 401, v); assert.equal(await send(ANA, "PATCH", { todas: true }), 401); assert.equal(await send(ANA, "DELETE", { todas: true }), 401);
  // Who joins the team goes back to the database, and who leaves it does not keep the notices of the panel.
  await s.pg.exec(`update profiles set role='admin' where id='${LUIS}';update profiles set role='client' where id='${ADMIN}'`); await minute(); s.asked.length = 0;
  assert.deepEqual(await ids({ id: LUIS, totp: true, aal: "aal2" }), [uid(201)]); assert.ok(s.asked.includes("admin:profiles"), "its account is asked live, not taken from D1"); assert.deepEqual(await ids(ADMIN_OK), []); assert.equal(await unread(ADMIN_OK), 0);
  assert.equal(await one(`select count(*) n from notifications where user_id='${ANA}' and not read`), 3); await same();
});

test("one person first, the others as always; each one has one owner at a time", async () => {
  await on({ quien: "chosen" }); choose(ANA);
  await send(ANA, "PATCH", { ids: [uid(101)] }); assert.deepEqual(notices(), ["area_apply"]); s.asked.length = 0;
  await send(LUIS, "PATCH", { todas: true }); assert.deepEqual(notices().slice(0, 1), ["session:update:notifications"]); await same();
  // A fact told to both: each one in its place, once.
  const { nuevos, error } = await app.dar(globalThis.__db, [ANA, LUIS].map((user_id) => ({ user_id, llave: "x", type: "new_job", title: "T", message: "M" }))); await later();
  assert.deepEqual([nuevos.length, error], [2, null]); assert.deepEqual(heard.filter(([, x]) => x === "avisos:nuevo").map(([p]) => p), [ANA]); await minute(); await same();
  scope("all"); choose(LUIS, 0); s.asked.length = 0; await send(LUIS, "DELETE", { todas: true }); assert.ok(notices().includes("session:delete:notifications")); await same();
});

test("the count is exact and read does not go back, whatever arrives from Supabase meanwhile", async () => {
  await on(); s.down = true;
  assert.equal(await unread(ANA), 3); await send(ANA, "PATCH", { ids: [uid(101)] }); assert.equal(await unread(ANA), 2); assert.equal(pending().length, 1);
  // The copy runs while the mark is waiting, also the complete comparison: Supabase still says unread.
  s.down = false; await s.pg.exec(`update notifications set message='corregido' where id='${uid(101)}'`);
  await app.takeAreaChanges(globalThis.__d1, rpc, "avisos", 0, () => false, Date.now, true, true); assert.equal(await unread(ANA), 2);
  set("complete", 0); for (let i = 0; i < 3; i++) await app.syncArea(globalThis.__d1, rpc, "avisos", HOST, () => Date.now() + i * 60_000); set("fresh_at", Date.now()); assert.equal(await unread(ANA), 2);
  age(); await minute(); await same(); assert.equal(await unread(ANA), 2); assert.equal((await many(`select message from notifications where id='${uid(101)}'`))[0].message, "corregido");
  await Promise.all([send(ANA, "PATCH", { todas: true }), send(ANA, "PATCH", { ids: [uid(102)] }), send(ANA, "DELETE", { ids: [uid(103)] }), give(ANA, "n")]);
  await later(); await drain(); await same(); assert.equal(await unread(ANA), (await get(ANA)).items.filter((x) => !x.read).length);
});

test("a chat has one row (806), and what was done with the earlier message never touches the next one", async () => {
  await on(); await write("uno"); await app.emitir.avisar(ANA, { tema: "avisos", que: "nuevo" }); await later();
  const [first] = (await get(ANA)).items; assert.deepEqual([first.message, first.read], ["uno", false]); assert.equal(await unread(ANA), 4);
  for (const [method, text] of [["PATCH", "dos"], ["DELETE", "tres"]]) {
    // Marked (or deleted) in D1; before Supabase knows, another message arrives there and takes the same row.
    s.slow = { before: () => write(text) }; const [last] = (await get(ANA)).items; assert.equal(await send(ANA, method, { ids: [last.id] }), 200);
    await later(); await drain(); await minute(); await same(text);
    const chats = (await get(ANA)).items.filter((x) => x.type === "direct_message"); assert.deepEqual(chats.map((x) => [x.message, x.read]), [[text, false]]);
  }
  // Reading the chat is written by SQL; its owner is told when D1 already has it.
  await s.pg.exec("update direct_conversations set client_unread_count=3"); globalThis.__heard = async (p, x) => { if (x[0].tema === "avisos") heard.push([p, await unread(ANA)]); };
  await s.pg.exec("update direct_conversations set client_unread_count=0"); app.emitir.avisarBandeja([ANA], CONV); await later(); assert.deepEqual(heard.at(-1), [ANA, 3]); await minute(); await same();
  // The conversation is deleted while a mark is on its way: the notice does not come back.
  await write("cuatro"); await minute(); const last = (await get(ANA)).items[0]; s.slow = { before: () => s.pg.exec("update direct_conversations set client_deleted_at=now()") };
  await send(ANA, "PATCH", { ids: [last.id] }); await minute(); await same(); assert.ok(!(await get(ANA)).items.some((x) => x.type === "direct_message"));
});

test("each notice has one row in the queue of the phone, however many times it is told and wherever it is cut", async () => {
  const pushes = () => one("select count(*) n from notification_push_outbox");
  await on(); assert.deepEqual((await Promise.all([give(ANA, "a"), give(ANA, "a"), give(ANA, "a")])).map((r) => r.nuevos.length).sort(), [0, 0, 1]); await drain(); assert.equal(await pushes(), 1);
  // Cut before Supabase, and after it saved without an answer.
  s.slow = { before: () => { throw new Error("cut"); } }; await assert.doesNotReject(give(ANA, "b").catch(() => {})); s.slow = null; age(); await drain(); assert.equal(await pushes(), 2);
  s.slow = { after: () => { throw new Error("cut"); } }; await give(ANA, "c"); assert.equal(pending().length, 1); await send(ANA, "PATCH", { todas: true }); age(); await drain(); assert.equal(await pushes(), 3); await same();
  // The same fact, told again by whoever writes in Supabase, and by an earlier version of the site.
  delete process.env[WRITE]; assert.equal((await give(ANA, "a")).nuevos.length, 0); process.env[WRITE] = "1"; assert.equal((await give(ANA, "a")).nuevos.length, 0); assert.equal(await pushes(), 3);
  // Told in both at once, before the copy brings it.
  await s.pg.query("insert into notifications(id,user_id,type,title,message) values($1,$2,'new_job','T','M')", [uid(800), ANA]); await give(ANA, "z", { id: uid(800) }); await minute(); await same(); assert.equal(await pushes(), 4);
  // Marking and deleting add none; a deleted one that never arrived does not ring.
  s.down = true; await give(ANA, "d"); const [d] = (await get(ANA)).items; await send(ANA, "DELETE", { ids: [d.id] }); s.down = false; age(); await drain(); await same(); assert.equal(await pushes(), 4);
  // Six hours late it is in the bell and does not ring.
  s.down = true; await give(ANA, "tarde"); globalThis.__d1.sql.exec("update notifications set created_at='2026-01-01T00:00:00+00:00' where _at=0;update pending_writes set k=json_set(k,'$[3]','2026-01-01T00:00:00+00:00')"); s.down = false; age(); await drain(); await same();
  assert.equal(await one("select count(*) n from notification_push_outbox where status='suppressed'"), 1);
});

test("a notice that SQL wrote a moment ago is marked or deleted too, although D1 does not know it yet", async () => {
  await start(); await on();
  const nuevo = async (title) => (await many("insert into notifications(user_id,type,title,message) values($1,'new_job',$2,'M') returning id", [ANA, title]))[0].id;
  const a = await nuevo("Uno"), b = await nuevo("Dos");
  for (const [m, id] of [["PATCH", a], ["DELETE", b]]) assert.equal(await send(ANA, m, { ids: [id] }), 200);
  await later(); await minute();
  assert.deepEqual((await many("select id,read from notifications where id=any($1)", [[a, b]])), [{ id: a, read: true }]); await same("and the copy agrees");
  // Of somebody else, nothing.
  const c = await nuevo("Tres"); await send(LUIS, "PATCH", { ids: [c] }); await send(LUIS, "DELETE", { ids: [c] });
  assert.deepEqual((await many("select read from notifications where id=$1", [c])), [{ read: false }]);
});

test("Supabase does not answer: the person sees and marks theirs, and it arrives later once", async () => {
  await on(); s.down = true; assert.equal((await give(ANA, "a")).nuevos.length, 1); assert.equal(await unread(ANA), 4); assert.equal(await send(ANA, "PATCH", { todas: true }), 200); assert.equal(await unread(ANA), 0);
  assert.equal(await one("select count(*) n from notification_push_outbox"), 0); assert.ok(!logged.join().includes(ANA), "nobody is named in the logs");
  s.down = false; age(); await minute(); await same(); assert.equal(await one(`select count(*) n from notifications where user_id='${ANA}' and not read`), 0); assert.equal(await one("select count(*) n from notification_push_outbox"), 1);
});

test("D1 does not answer: notices are seen, saved and marked in the database, and D1 catches up", async () => {
  await on(); globalThis.__d1.down = true;
  assert.equal((await get(ANA)).items.length, 4); assert.equal(await unread(ANA), 3); assert.equal((await give(ANA, "a")).nuevos.length, 1); assert.equal((await give(ANA, "a")).nuevos.length, 0); assert.equal(await unread(ANA), 4);
  assert.equal(await send(ANA, "PATCH", { ids: [uid(101)] }), 200); assert.equal(await send(ANA, "DELETE", { ids: [uid(102)] }), 200); assert.equal(await unread(ANA), 2); await later();
  globalThis.__d1.down = false; await minute(); app = await bundle(SOURCE); await same(); assert.equal(await unread(ANA), 2); assert.equal(await one("select count(*) n from notification_push_outbox"), 1);
  // It saved it and its answer was lost: the notice enters once and rings once.
  const batch = globalThis.__d1.batch; globalThis.__d1.batch = async (l) => { const r = await batch(l); globalThis.__d1.batch = batch; if (l.length === 4) throw new Error("lost"); return r; };
  assert.equal((await give(ANA, "perdida")).nuevos.length, 1); await later(); await minute(); await same(); assert.equal(await one("select count(*) n from notification_push_outbox"), 2);
});

test("on and off with writes under way: nothing is lost, repeated or undone", async () => {
  await on({ quien: "off" });
  for (let i = 0; i < 24; i++) {
    scope(["all", "off", "chosen"][i % 3]); if (i % 5 === 0) choose(ANA, i % 2);
    if (i % 7 === 3) s.slow = { after: () => { throw new Error("cut"); } };
    const mine = (await get(ANA)).items;
    await Promise.all([give(ANA, `k${i}`), give(ANA, `k${i}`), give(LUIS, `k${i}`), mine[1] && send(ANA, "PATCH", { ids: [mine[1].id] }), i % 4 === 0 && mine[3] && send(ANA, "DELETE", { ids: [mine[3].id] }), i % 6 === 0 && write(`m${i}`)]);
    if (i % 2) { age(); await minute(); }
  }
  await later(); age(); await minute(); await minute(); await same();
  assert.equal(await one(`select count(*) n from notifications where user_id='${LUIS}' and type='new_job'`), 24); assert.equal(await one("select count(*) n from (select notification_id from notification_push_outbox where status='pending' group by 1 having count(*)>1) x"), 0);
  assert.equal(await one(`select count(*) n from notification_push_outbox where user_id='${LUIS}'`), 24);
});

test("going back: what is pending is seen, reaches Supabase first, and then the database is the owner", async () => {
  await on(); s.down = true; await give(ANA, "a"); await send(ANA, "PATCH", { ids: [uid(101)] }); scope("off");
  assert.equal(await unread(ANA), 3, "still in D1"); s.down = false; age(); s.asked.length = 0;
  assert.equal(await send(ANA, "PATCH", { ids: [uid(102)] }), 200); await drain(); await same(); assert.equal(await unread(ANA), 2);
  s.asked.length = 0; assert.equal(await send(ANA, "PATCH", { ids: [uid(103)] }), 200); assert.ok(notices().includes("session:update:notifications")); assert.equal(await unread(ANA), 1); await same();
  // The variable, with something pending: it is sent and only then does the area stop leading.
  scope("all"); s.down = true; await send(ANA, "PATCH", { todas: true }); process.env[WRITE] = "0"; await drain(); assert.equal(state("leads"), "1");
  assert.equal((await get(ANA, "vista=total&fresco=1")).status, 503, "the database is behind: the screen keeps what it shows"); assert.equal(await send(ANA, "DELETE", { todas: true }), 503); s.down = false; age();
  assert.equal((await get(ANA, "vista=total&fresco=1")).count, 0, "sent before asking"); await drain(); assert.equal(state("leads"), "0"); await same(); s.asked.length = 0; assert.equal(await unread(ANA), 0); assert.equal(await send(ANA, "DELETE", { todas: true }), 200); assert.ok(notices().includes("session:delete:notifications")); await minute(); await same();
  // The immediate one, in D1.
  await start(); await on(); set("schema", "apagada"); assert.equal((await get(ANA)).items.length, 4); assert.equal(await send(ANA, "PATCH", { todas: true }), 200); assert.ok(notices().includes("session:update:notifications"));
});

test("a refused notice leaves D1, the one given once in a life is decided by its receipt, and an odd text by the database", async () => {
  await on(); await give(ANA, "x", { type: "tipo_que_no_existe" }); await drain(); await same(); await give(uid(77), "x"); await drain(); await same();
  const once = () => app.insertOnceNotifications(globalThis.__db, [{ user_id: ANA, type: "completa_perfil", title: "T", message: "M", data: { link: "/" }, read: false }]);
  assert.equal(await once(), 1); await later(); await minute(); assert.equal((await get(ANA)).items.filter((x) => x.type === "completa_perfil").length, 1);
  await send(ANA, "DELETE", { todas: true }); assert.equal(await once(), 0); await minute(); await same(); assert.equal((await get(ANA)).items.length, 0);
  assert.ok((await give(ANA, "nulo", { message: "a\u0000b" })).error); await same();
});

test("an account that is deleted leaves nothing in D1, also of what was pending", async () => {
  await on(); choose(ANA); s.down = true; await give(ANA, "a"); await send(ANA, "PATCH", { ids: [uid(101)] }); s.down = false; age();
  const again = await app.olvidarAvisos(ANA); await s.pg.exec(`reset role;delete from direct_conversations;delete from profiles where id='${ANA}';set role service_role`); await again(); await minute(); await same();
  assert.ok(!JSON.stringify(["notifications", "pending_writes", "account_states", "notice_people"].map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())).includes(ANA));
  assert.equal((await give(ANA, "b")).nuevos.length, 0); await minute(); await same(); assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarAvisos\(/);
});

test("without 845, or with it undone, the area never leads; undoing it leaves notices and pushes as they were", async () => {
  await start(base.before); SWITCHES.forEach((k) => { process.env[k] = "1"; }); scope("all"); for (let i = 0; i < 3; i++) await minute(Date.now() + i * 60_000);
  assert.equal(state("leads"), "0"); assert.equal((await get(ANA)).items.length, 4); assert.equal(await send(ANA, "PATCH", { todas: true }), 200); assert.equal((await give(ANA, "a")).nuevos.length, 1);
  await start(); const before = await source(); await s.pg.exec("reset role"); await s.pg.exec(undo845); await s.pg.exec(m845); await s.pg.exec(undo845); assert.deepEqual(await source(), before); assert.equal(await one("select count(*) n from pg_proc where proname='apply_notifications'"), 0);
});

test("only the server may call what is new in Supabase", async () => {
  for (const role of ["anon", "authenticated"]) {
    await s.pg.exec(`reset role;set role ${role}`);
    await assert.rejects(s.pg.query("select apply_notifications($1,null)", [JSON.stringify([ANA, uid(101), "2026-01-01"])]), /permission denied/); await assert.rejects(s.pg.query("select * from account_states"), /permission denied/);
  }
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /NOTICES_D1_WRITE: \$\{\{ vars\.NOTICES_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"NOTICES_D1_WRITE"/);
  await s.pg.exec("reset role;set role service_role"); const born = (await many(`select to_jsonb(created_at)#>>'{}' c from notifications where id='${uid(101)}'`))[0].c;
  // The person of the key is part of the condition: another one changes nothing.
  for (const row of [null, { read: true }, { read: true, born_here: true, type: "new_job", title: "x", message: "x" }]) await s.pg.query("select apply_notifications($1,$2)", [JSON.stringify([LUIS, uid(101), born]), row && JSON.stringify(row)]);
  assert.deepEqual(await many(`select user_id,read,title from notifications where id='${uid(101)}'`), [{ user_id: ANA, read: false, title: 'Reseña "ñ" 🙂' }]);
});
