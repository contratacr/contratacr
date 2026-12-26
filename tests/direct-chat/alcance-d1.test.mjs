// Run: node --test tests/direct-chat/alcance-d1.test.mjs
// Which professionals have the app, from D1 (docs/infra/alcance-d1.md): 850 as shipped over the real chat of _chat.mjs, the real sync, the real routes of
// messages and blocks and the real component of the pages. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, CARLA, HOST, PRO_BETO, PRO_CARLA, STUBS, app, asked, bundle, call, count, fill, many, minute as chatMinute, on as chatOn, part, pg, rpc, sorted, uid } from "./_chat.mjs";

delete STUBS["@/lib/direct-chat/availability"];
STUBS["@/lib/session/gateway"] = "const p=async()=>globalThis.__who?{id:globalThis.__who.id,open:true}:null;export const readingPerson=p,knownPerson=p,livePerson=p;";
STUBS["@/lib/supabase/server"] += "export const hasSupabaseServerConfig=()=>true;";
STUBS["react/jsx-runtime"] = "export const jsx=(type,props)=>({type,props});";
STUBS["@/hooks/use-profesional-con-app"] = "export const ContactAvailabilityProvider='provider';";
const read = (f) => readFileSync(f, "utf8"), DORA = uid(4), PRO_DORA = uid(14), PROS = [PRO_BETO, PRO_CARLA, PRO_DORA], NAMES = ["REACH_D1_SYNC", "REACH_D1_READ"], DAY = 86_400_000;
const extra = await bundle(`export {contactAvailability,initialContactAvailability,requestArrivesInMessages} from './src/lib/direct-chat/availability';export {ServerContactAvailability} from './src/components/professionals/server-contact-availability';export {reachFromCopy} from './src/lib/direct-chat/reach-copy';`);
delete STUBS["@/lib/session/gateway"];// the routes keep theirs
const sql = (text, ...args) => globalThis.__d1.sql.prepare(text), set = (k, v, area = "alcance") => sql("update copy_state set v=? where area=? and k=?").run(String(v), area, k);
const admin = async (text) => { await pg.exec("reset role"); try { await pg.exec(text); } finally { await pg.exec("set role service_role"); } };
const pending = part(read("supabase/migrations/813_business_copies.sql"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/);
// After D1 fails nobody asks it for a while: each test begins later than that.
const realNow = Date.now; let later = 0; Date.now = () => realNow() + later;
beforeEach(async () => {
  later += 60_000; NAMES.forEach((k) => delete process.env[k]);
  // As 140 and 167, only what is read here.
  await admin(`${pending}${part(read("supabase/migrations/848_bar_copies.sql"), /create or replace function public\.area_sync_pending[\s\S]*?\nend \$\$;/)}
   create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,token text,platform text,is_active boolean not null default true,last_seen_at timestamptz not null default now());grant all on user_push_tokens to service_role;
   insert into auth.users values('${DORA}');insert into profiles(id,full_name) values('${DORA}','Dora');insert into professionals values('${PRO_DORA}','${DORA}','dora','Dora',false,'8777-0000');`);
  await admin(read("supabase/migrations/850_reach_copies.sql")); globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0034_reach.sql"));
  // Beto opened it today, on two phones; Dora long ago, and today with the notices off. Carla never.
  await pg.exec(`insert into user_push_tokens(user_id,token,is_active,last_seen_at) values('${BETO}','secreto-1',true,now()),('${BETO}','secreto-2',true,now()-interval '3 days'),('${DORA}','secreto-3',true,now()-interval '40 days'),('${DORA}','secreto-4',false,now())`); asked.length = 0;
});
const minute = async () => { assert.equal((await app.syncArea(globalThis.__d1, rpc, "alcance", HOST)).reason, undefined); asked.length = 0; };
const on = async () => { await chatOn(); NAMES.forEach((k) => { process.env[k] = "1"; }); await fill("alcance"); set("scope", "all"); };
const ask = (who, ids = PROS) => call(who, "chat", "GET", { query: `?conApp=${ids.join(",")}` });
const same = async (m) => assert.deepEqual(sorted(sql("select * from app_reach").all().map((r) => app.decodeRow("app_reach", r))), sorted((await many("select to_jsonb(t) j from app_reach t")).map((r) => r.j)), m);
const push = "user_push_tokens", LIVE = ["direct_conversations", "professionals", push], direct = () => [...asked].filter((x) => !x.startsWith("session:") && x !== "profiles").sort();

test("the three lists of columns are the same, and no token, account or hour is in them", async () => {
  await pg.exec(`insert into user_push_tokens(user_id,is_active) values('${CARLA}',false)`); await on(); await same(); assert.equal(sql("select count(*) n from app_reach").get().n, 2, "without an active installation there is no row");
  const spec = Object.keys(app.TABLES.app_reach).sort(); assert.deepEqual(spec, ["id", "seen_on"]);
  assert.deepEqual((await many("select column_name c from information_schema.columns where table_name='app_reach'")).map((r) => r.c).sort(), spec);
  assert.deepEqual(sql("select name from pragma_table_info('app_reach')").all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), spec);
  const all = JSON.stringify(sql("select * from app_reach").all()); assert.ok(!/secreto|T\d\d:/.test(all)); for (const x of [BETO, DORA]) assert.ok(!all.includes(x));
});

test("the same answer from the copy as from the database, without asking it; off, D1 is not touched", async () => {
  const d1 = globalThis.__d1; let used = 0; globalThis.__d1 = { ...d1, batch: (...a) => { used++; return d1.batch(...a); }, prepare: (...a) => { used++; return d1.prepare(...a); } };
  await pg.exec(`update direct_conversations set status='blocked',blocked_by='${CARLA}' where professional_id='${PRO_CARLA}'`); asked.length = 0;
  const before = await ask(ANA); assert.deepEqual(before.conApp, { [PRO_BETO]: true, [PRO_CARLA]: true, [PRO_DORA]: false }); assert.equal(used, 0); assert.deepEqual(direct(), LIVE);
  await on(); assert.deepEqual(await ask(ANA), before); assert.deepEqual(direct(), []); assert.ok(used > 0);
  // The lists of the server, and the page of a professional.
  globalThis.__who = { id: ANA }; const server = await extra.initialContactAvailability(ANA, PROS.map((id) => ({ id, profileId: null }))); assert.deepEqual(server.values, before.conApp);
  const page = await extra.ServerContactAvailability({ professionalId: PRO_BETO, children: null }); assert.deepEqual([page.props.viewerId, page.props.values], [ANA, { [PRO_BETO]: true }]); assert.deepEqual(direct(), []);
  globalThis.__who = null; assert.deepEqual((await extra.ServerContactAvailability({ professionalId: PRO_BETO, children: null })).props.values, {}); assert.deepEqual(direct(), []);
});

test("a block is only of the person of the session: nobody finds out about that of another", async () => {
  await pg.exec(`update direct_conversations set status='blocked',blocked_by='${ANA}' where professional_id='${PRO_CARLA}'`); await on();
  assert.equal((await ask(ANA)).conApp[PRO_CARLA], true); assert.equal((await ask(BETO)).conApp[PRO_CARLA], false); assert.equal((await ask(CARLA)).conApp[PRO_CARLA], false);
  globalThis.__who = { id: BETO }; const r = await app.chat.GET(new Request(`https://site.test/api/direct-chat?conApp=${PRO_CARLA}&viewerId=${ANA}&userId=${ANA}`)); assert.equal((await r.json()).conApp[PRO_CARLA], false); assert.deepEqual(direct(), []);
  assert.equal((await ask(null)).status, 401);
  // Another conversation of the same person, open, is not a block.
  assert.equal((await ask(ANA, [PRO_DORA])).conApp[PRO_DORA], false); await pg.exec(`update user_push_tokens set is_active=false`); await minute(); assert.equal((await ask(ANA, [PRO_BETO])).conApp[PRO_BETO], false);
});

test("whoever blocks or unblocks sees it in the next question, from the copy", async () => {
  await on(); assert.equal((await ask(ANA)).conApp[PRO_CARLA], false);
  assert.equal((await call(ANA, "block", "POST", { body: { profileId: CARLA } })).status, 200); asked.length = 0; assert.equal((await ask(ANA)).conApp[PRO_CARLA], true); assert.deepEqual(direct(), []);
  assert.equal((await call(ANA, "block", "DELETE", { query: `?profileId=${CARLA}` })).status, 200); asked.length = 0; assert.equal((await ask(ANA)).conApp[PRO_CARLA], false); assert.deepEqual(direct(), []);
});

test("while a block is being saved, or could not be copied, the database answers", async () => {
  await on(); set("hold", Date.now() + 1e6, "chat"); await pg.exec(`update direct_conversations set status='blocked',blocked_by='${ANA}' where id='${C1}'`); asked.length = 0;
  assert.equal((await ask(ANA)).conApp[PRO_BETO], true); assert.deepEqual(direct(), LIVE);
});

test("the switch, a copy that is old, held or incomplete, two Workers, D1 slow or down: the database answers", async () => {
  await on(); const right = await ask(ANA), falls = async (m) => { asked.length = 0; assert.deepEqual(await ask(ANA), right, m); assert.deepEqual(direct(), LIVE, m); }, copied = async (m) => { asked.length = 0; assert.deepEqual(await ask(ANA), right, m); assert.deepEqual(direct(), [], m); };
  await copied("on"); set("scope", "off"); await falls("scope"); set("scope", "all"); await copied("and back");
  for (const area of ["alcance", "chat"]) { set("fresh_at", Date.now() - 11 * 60_000, area); await falls(`old ${area}`); set("fresh_at", Date.now(), area); set("complete", 0, area); await falls(`incomplete ${area}`); set("complete", 1, area); set("source", "other", area); await falls(`other ${area}`); set("source", HOST, area); }
  set("hold", 1); await falls("held"); set("hold", 0); await copied("again");
  // Half of a deployment: one Worker has the variables and another does not, or lacks those of the chat.
  for (const k of [...NAMES, "CHAT_D1_SYNC"]) { process.env[k] = "0"; await falls(k); process.env[k] = "1"; await copied(k); }
  const d1 = globalThis.__d1; globalThis.__d1 = { ...d1, batch: () => new Promise(() => {}) }; const begun = realNow(); await falls("slow"); assert.ok(realNow() - begun < 4_000); globalThis.__d1 = { ...d1, batch: async () => { throw new Error("no more time was spent"); } }; const again = realNow(); await falls("resting"); assert.ok(realNow() - again < 1_000);
  later += 31_000; await falls("down"); later += 31_000; globalThis.__d1 = d1; await copied("back");
});

test("without 0034 the database answers", async () => {
  globalThis.__d1.sql.exec("drop table app_reach;delete from copy_state where area='alcance'"); await chatOn(); NAMES.forEach((k) => { process.env[k] = "1"; });
  assert.equal((await ask(ANA)).conApp[PRO_BETO], true); assert.deepEqual(direct(), LIVE);
});

test("the limit of thirty days is the same: whoever is on its very day is asked about in the database", async () => {
  await on(); const at = async (ms) => { await admin(`update user_push_tokens set is_active=(token='secreto-1'),last_seen_at='${new Date(Date.now() - ms).toISOString()}'`); await minute(); set("fresh_at", Date.now()); asked.length = 0; return [(await ask(ANA)).conApp[PRO_BETO], direct().length]; };
  // Far enough from midnight for both sides of the limit to be on the same day.
  const day = Math.ceil(Date.now() / DAY) * DAY + DAY / 2; later += day - Date.now(); set("fresh_at", Date.now(), "chat"); set("fresh_at", Date.now());
  assert.deepEqual(await at(30 * DAY - 3_600_000), [true, 3]); assert.deepEqual(await at(30 * DAY + 3_600_000), [false, 3]); assert.deepEqual(await at(29 * DAY), [true, 0]); assert.deepEqual(await at(31 * DAY), [false, 0]);
});

test("numbers that are not a professional are left to the database, and only the ones asked are answered", async () => {
  await on(); assert.deepEqual(Object.keys((await ask(ANA, [PRO_BETO])).conApp), [PRO_BETO]); asked.length = 0; assert.deepEqual((await ask(ANA, ["x' or '1'='1"])).conApp, { "x' or '1'='1": false }); assert.ok(asked.includes("professionals"));
  assert.equal(await extra.reachFromCopy(`${ANA}' or '1'='1`, PROS, 30), null); assert.equal(await extra.reachFromCopy(ANA, [], 30), null);
});

test("where a request is sent is decided in the database, also with the copy on", async () => {
  await on(); globalThis.__who = { id: ANA }; sql("delete from app_reach").run(); assert.equal(await extra.requestArrivesInMessages(ANA, PRO_BETO), true); assert.ok(asked.includes(push));
  assert.match(read("src/lib/asistente/tools/crear/_comun.ts"), /contactAvailability\(viewerId,\[\{id:professionalId,profileId\}\],true\)/);
});

test("every change of any path reaches the copy, and opening the app twice in a day is not noted", async () => {
  await on(); const notes = () => count("select count(*) n from area_sync_log where area='alcance'");
  await admin(`update user_push_tokens set token=token||'x' where token<>'';update user_push_tokens set last_seen_at=date_trunc('day',last_seen_at,'UTC')+interval '1 minute';update professionals set business_name='z'`); assert.equal(await notes(), 0);
  for (const [m, q] of [["another day", `update user_push_tokens set last_seen_at=last_seen_at-interval '2 days' where user_id='${BETO}'`], ["notices off", `update user_push_tokens set is_active=false where user_id='${BETO}'`], ["on", `update user_push_tokens set is_active=true where user_id='${BETO}'`],
    ["new", `insert into user_push_tokens(user_id) values('${CARLA}')`], ["the phone of another", `update user_push_tokens set user_id='${DORA}' where user_id='${CARLA}'`], ["another owner", `update professionals set profile_id='${ANA}' where id='${PRO_CARLA}';update professionals set profile_id='${CARLA}' where id='${PRO_DORA}'`],
    ["phone gone", `delete from user_push_tokens where user_id='${BETO}' and token like 'secreto-1%'`], ["new professional", `insert into professionals(id,profile_id) values('${uid(15)}','${BETO}')`], ["professional gone", `delete from professionals where id='${uid(15)}'`]]) {
    await admin(q); assert.ok(await notes() > 0, m); await minute(); await same(m); }
});

test("deleting the account leaves nothing of it in either place", async () => {
  await on(); assert.equal(sql("select count(*) n from app_reach where id=?").get(PRO_BETO).n, 1); await admin(`delete from auth.users where id='${BETO}'`); await minute(); await chatMinute();
  assert.equal(sql("select count(*) n from app_reach where id=?").get(PRO_BETO).n, 0); assert.equal(await count(`select count(*) n from user_push_tokens where user_id='${BETO}'`), 0); assert.equal(sql("select count(*) n from direct_conversations where professional_id=?").get(PRO_BETO).n, 0); await same();
});

test("a note that fails never stops the app from opening, and does stop the deletion that the copy would not know of", async () => {
  await on(); await admin("alter table area_sync_log add constraint broken check(area<>'alcance') not valid");
  await pg.exec(`insert into user_push_tokens(user_id) values('${CARLA}');update user_push_tokens set is_active=false where user_id='${BETO}'`); assert.equal(await count(`select count(*) n from user_push_tokens where user_id='${CARLA}'`), 1);
  await admin(`insert into professionals(id,profile_id) values('${uid(16)}','${ANA}')`); await assert.rejects(admin(`delete from professionals where id='${uid(16)}'`), /broken/);
});

test("nobody else can read the view or call the function", async () => {
  for (const role of ["anon", "authenticated"]) { assert.equal((await many(`select has_table_privilege('${role}','app_reach','select') p`))[0].p, false); assert.equal((await many(`select has_function_privilege('${role}','area_sync_note_reach()','execute') p`))[0].p, false); }
  assert.equal((await many("select has_table_privilege('service_role','app_reach','select') p"))[0].p, true); assert.equal((await many("select has_table_privilege('service_role','app_reach','update') p"))[0].p, false);
});

test("850 refuses to go in before 848, and undoing it leaves it all as it was", async () => {
  const shape = () => many("select p.oid::regprocedure::text n,md5(prosrc) h from pg_proc p where pronamespace='public'::regnamespace union all select tgrelid::regclass||'.'||tgname,'' from pg_trigger where not tgisinternal union all select viewname,'' from pg_views where schemaname='public' union all select 't '||tbl,area from area_sync_tables union all select 's '||area,'' from area_sync_state order by 1"), full = await shape();
  await admin(read("docs/infra/rollback/850_reach_copies.sql")); const undone = await shape(); assert.ok(undone.every((r) => !/reach|alcance/.test(r.n))); assert.equal(full.length - undone.length, 10);
  await admin(pending.replace("create function", "create or replace function")); await pg.exec("reset role"); await assert.rejects(pg.exec(read("supabase/migrations/850_reach_copies.sql")), /Apply 848 first/); await pg.exec("rollback;set role service_role"); assert.equal((await shape()).length, undone.length);
});

test("the switches travel in the deploy", () => {
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"REACH"/); for (const k of NAMES) assert.ok(read(".github/workflows/cloudflare-compatibility.yml").includes(`${k}: \${{ vars.${k} }}`));
});
