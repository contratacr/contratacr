// Run: node --test tests/direct-chat/votos-primero-d1.test.mjs
// D1 saves a vote or a reaction on the review of a professional first and Supabase receives it after (docs/infra/votos-d1.md, section 5): the
// real routes over 604, 720, 808 to 814, 833, 837 and 838 on an in-memory Postgres and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, person, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, EVA, OWNER, ADMIN] = [1, 2, 3, 4, 7].map(uid), PRO = uid(50), PRO2 = uid(51), R = (n) => uid(100 + n);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true" });
console.error = console.warn = console.log = () => {};
const VIEWS = ["pro_review_votes", "review_reactions"], WRITE = "REVIEW_VOTES_D1_WRITE", SWITCHES = ["REVIEWS_D1_SYNC", "REVIEW_VOTES_D1_SYNC", "REVIEW_VOTES_D1_READ", WRITE];
const bundle = bundler({
  "@/lib/pro/route-common": "export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();", "next/headers": "export const cookies=async()=>({set(){},has:()=>false});",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {refreshAreas} from './src/lib/data-d1';
 export * as votes from './src/app/api/reviews/votos/route';export * as react from './src/app/api/review-reactions/route';export {votar,reaccionar} from './src/lib/directory/review-votes-write';export {olvidarVotos} from './src/lib/account-deletion/olvidar';`;

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, { TABLES, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text);create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid references professionals(id) on delete cascade,client_id uuid references profiles(id) on delete set null,moderation_status text,comment text);`);
  await pg.exec(part(migration("261"), /create table public\.moderation_holds \([\s\S]*?\n\);/));
  await pg.exec("create function content_is_held(p_kind text,p_id uuid) returns boolean language sql stable as $$ select exists(select 1 from moderation_holds where target_type=p_kind and target_id=p_id and active) $$;");
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(migration(n));
  const other = migration("808");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews,moderation_holds to service_role;grant execute on all functions in schema public to service_role;");
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`);
  await pg.exec(other); for (const n of ["809", "810", "812", "813"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  await pg.exec(migration("833")); await pg.exec(part(migration("837"), /create function public\.area_apply[\s\S]*?\nend \$\$;/));
  await pg.exec("revoke all on function area_apply(text[],jsonb,timestamptz) from public;grant execute on function area_apply(text[],jsonb,timestamptz) to service_role");
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("838"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("votos");
let app;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows;
const admin = async (sql) => { await s.pg.exec(`reset role;${sql};set role service_role`); };
const rpc = async (name, a) => { const r = await client(s, "admin").rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,20) n;insert into profiles(id) select id from auth.users;update profiles set role='admin' where id='${ADMIN}';
insert into professionals values('${PRO}','${OWNER}'),('${PRO2}','${uid(5)}');
insert into reviews values('${R(1)}','${PRO}','${ANA}','published','Una'),('${R(2)}','${PRO}','${LUIS}','published','Dos'),('${R(3)}','${PRO}',null,'published','Sin cuenta'),('${R(4)}','${PRO}','${ANA}','hidden','Oculta'),('${R(5)}','${PRO}','${EVA}','published','Retenida'),('${R(6)}','${PRO2}','${ANA}','published','De otro');
insert into moderation_holds(target_type,target_id,previous_state,reason) values('review','${R(5)}','{}','Revisión');
insert into review_helpful_votes(review_id,voter_id,active) values('${R(1)}','${LUIS}',true),('${R(1)}','${EVA}',true),('${R(2)}','${EVA}',false),('${R(4)}','${LUIS}',true),('${R(6)}','${EVA}',true);
insert into review_reactions(review_kind,review_id,user_id,reaction) values('pro','${R(1)}','${EVA}','gracias'),('pro','${R(1)}','${LUIS}','gracias'),('pro','${R(4)}','${LUIS}','uy');`;
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0019_favorites", "0021_professional_review_votes", "0027_saved_lists_first", "0024_favorites_first", "0026_review_votes_first"];
const start = async (dir = base.after, files = FILES) => {
  SWITCHES.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] });
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(SEED); await s.pg.exec("set role service_role");
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin"), __who: null, __session: sessionOf(client(s, "session")), __ctx: undefined });
  app = await bundle(SOURCE);
};
beforeEach(() => start());
after(() => s.pg?.close());
const drain = () => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env);
const fresh = () => ["votos", "resenas"].forEach((a) => set("fresh_at", Date.now(), a));
const minute = async () => { await drain(); for (const a of ["resenas", "votos"]) await app.syncArea(globalThis.__d1, rpc, a, HOST); fresh(); };
async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (const a of ["resenas", "votos"]) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  fresh(); await drain(); if (write) assert.equal(state("leads"), "1"); else assert.notEqual(state("leads"), "1"); s.asked.length = 0;
}
const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r)));
const same = async (message) => { for (const t of VIEWS) assert.deepEqual(copy(t), sorted((await many(`select to_jsonb(t) j from public.${t} t`)).map((r) => { const j = { ...r.j }; for (const k of Object.keys(j)) if (!Object.hasOwn(app.TABLES[t], k)) delete j[k]; return j; })), message ?? t); assert.deepEqual(pending(), [], message); };
const send = async (route, who, body) => { person(who); const r = await route.POST(new Request("https://site.test/x", { method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const vote = (who, n, helpful = true) => send(app.votes, who, { reviewId: typeof n === "number" ? R(n) : n, helpful });
const react = (who, n, on = true, reaction = "gracias", kind = "pro") => send(app.react, who, { kind, reviewId: R(n), reaction, on });
const votes = async (who, pro = PRO) => { person(who); return (await app.votes.GET(new Request(`https://site.test/x?professionalId=${pro}`))).json(); };
const active = async (n, who) => (await many("select active from review_helpful_votes where review_id=$1 and voter_id=$2", [R(n), who]))[0]?.active;
const first = () => s.asked.includes("area_apply") && !s.asked.some((a) => /^review_(helpful_vote|react)$/.test(a));

test("the same answers and rows off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const out = [];
    for (const f of [vote, react]) for (const [who, n, value] of [[ANA, 2, true], [ANA, 2, true], [EVA, 2, true], [LUIS, 1, false], [LUIS, 1, false], [ANA, 3, false], [ANA, R(6).toUpperCase(), true], [ANA, 1, true], [OWNER, 1, true], [LUIS, 4, true], [LUIS, 4, false], [ANA, 5, true], [ANA, 99, true], [null, 1, true]]) { if (f === react && typeof n === "string") continue; out.push(await f(who, n, value)); }
    out.push(await react(ANA, 2, true, "uy"), await react(ANA, 2, false, "gracias"), await votes(ANA), await votes(null));
    out.forEach((r) => { r.voted?.sort(); r.own?.sort(); });
    all[mode] = [out, sorted((await many("select review_id,voter_id,active from review_helpful_votes"))), sorted(await many("select review_kind,review_id,user_id,reaction from review_reactions"))];
    if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
  assert.deepEqual(all.off[0].slice(0, 14).map((r) => r.status), [200, 200, 200, 200, 200, 200, 403, 403, 403, 404, 404, 404, 404, 401]);
});

test("D1 first: one call takes it to Supabase, and what is not clearly allowed is decided there", async () => {
  await on(); const r = await vote(ANA, 2); assert.deepEqual([r.helpful, r.votedByMe], [1, true]); assert.ok(first()); await same(); assert.equal(await active(2, ANA), true);
  s.asked.length = 0; await react(ANA, 2, true, "me_encanta"); assert.ok(first()); await same(); assert.equal(Number((await many("select count(*) n from area_sync_log"))[0].n), 0);
  const before = VIEWS.map(copy);
  for (const [who, n] of [[ANA, 1], [OWNER, 2], [LUIS, 4], [ANA, 5], [ANA, 99]]) for (const f of [vote, react]) { s.asked.length = 0; const x = await f(who, n); assert.ok([403, 404].includes(x.status)); assert.ok(!s.asked.includes("area_apply")); }
  assert.deepEqual(VIEWS.map(copy), before);
  // A place keeps being written as always.
  s.asked.length = 0; await react(ANA, 2, true, "uy", "place"); assert.ok(s.asked.includes("review_react") && !s.asked.includes("area_apply"));
});

test("without a session, closed, deleted or without the second factor nothing is saved, and nobody votes for another", async () => {
  await on(); const before = VIEWS.map(copy);
  for (const f of [vote, react]) for (const [who, status] of [[null, 401], [ADMIN, 403], [{ id: ANA, totp: true }, 403], [uid(900), 401]]) assert.equal((await f(who, 2)).status, status);
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); for (const f of [vote, react]) assert.equal((await f(ANA, 2)).status, 401);
  assert.deepEqual(VIEWS.map(copy), before); assert.deepEqual(pending(), []);
  for (const route of [app.votes, app.react]) { await send(route, EVA, { kind: "pro", reviewId: R(3), helpful: true, reaction: "uy", on: true, p_actor: LUIS, voter_id: LUIS, user_id: LUIS }); }
  assert.equal(await active(3, LUIS), undefined); assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes(R(3)) && r.includes(LUIS))); await same();
  // Taking back a vote only takes back one's own.
  await vote(ANA, 1, false); await vote(uid(8), 1, false); assert.deepEqual([await active(1, LUIS), await active(1, EVA)], [true, true]);
});

test("many people at once: the count is that of the rows, and two taps of one person are one", async () => {
  await on(); const who = [8, 9, 10, 11, 12, 13].map(uid);
  await Promise.all(who.flatMap((w) => [1, 2].map(() => app.votar(globalThis.__db, w, { reviewId: R(1), helpful: true })).concat(app.reaccionar(globalThis.__db, w, { reviewId: R(1), reaction: "gracias", on: true })))); for (let i = 0; i < 3 && pending().length; i++) { age(); await drain(); } await same();
  assert.equal((await votes(null)).counts[R(1)], 8); assert.equal(Number((await many("select count(*) n from review_helpful_votes where review_id=$1 and active", [R(1)]))[0].n), 8);
  assert.equal((await vote(uid(14), 1)).helpful, 9);
});

test("vote and take back quickly, out of order: the last tap wins", async () => {
  await on();
  s.slow = { before: async () => { await vote(ANA, 2, false); } }; await vote(ANA, 2, true); age(); await drain(); await same(); assert.ok(!(await active(2, ANA)));
  s.slow = { after: async () => { await vote(ANA, 2, false); await vote(ANA, 2, true); } }; await vote(ANA, 2, true); age(); await drain(); await same(); assert.equal(await active(2, ANA), true);
  s.slow = { before: async () => { await react(ANA, 2, false); } }; await react(ANA, 2, true); age(); await drain(); await same(); assert.ok(!copy("review_reactions").some((r) => r.includes(ANA) && r.includes(R(2))));
  // A call that arrives after its time changes nothing.
  await vote(ANA, 2, false); await assert.rejects(rpc("area_apply", { p_tables: VIEWS, p_writes: [{ k: "x", t: VIEWS[0], key: [ANA, R(2)], row: {} }], p_until: new Date(Date.now() - 1).toISOString() }), /too late/); assert.equal(await active(2, ANA), false);
});

test("Supabase failing while it is sent: kept, shown, and sent once; without D1 nothing is said to be saved", async () => {
  await on(); s.slow = { before: async () => { throw new Error("down"); } }; assert.equal((await vote(ANA, 2)).helpful, 1);
  assert.equal(pending().length, 1); assert.equal(await active(2, ANA), undefined); assert.deepEqual((await votes(ANA)).voted, [R(2)]);
  await minute(); assert.deepEqual((await votes(ANA)).voted, [R(2)], "the copy does not take it away"); age(); await drain(); await same(); assert.equal(await active(2, ANA), true);
  // Everything down: the account cannot be checked, and nothing is saved.
  const before = VIEWS.map(copy); s.down = true; for (const f of [vote, react]) assert.ok((await f(LUIS, 3)).status >= 500); s.down = false; assert.deepEqual(VIEWS.map(copy), before);
  // D1 down: it is not known what is waiting there. Nothing is written elsewhere, and nothing is said to be saved.
  globalThis.__d1.down = true; s.asked.length = 0; for (const f of [vote, react]) assert.equal((await f(LUIS, 3)).status, 503); assert.ok(!s.asked.some((a) => /^review_(helpful_vote|react)$/.test(a))); globalThis.__d1.down = false; await minute(); await same();
});

test("with D1 down and an older change in the queue, the older one never lands on top of a newer one", async () => {
  const lost = async (f, ...a) => { s.slow = { before: async () => { throw new Error("down"); } }; await f(...a); };
  for (const back of ["1", "0"]) { // first, and going back with the queue still there
    await start(); await on(); await lost(vote, ANA, 2, true); await lost(react, ANA, 2, true); assert.equal(pending().length, 2); process.env[WRITE] = back;
    globalThis.__d1.down = true; for (const f of [vote, react]) assert.equal((await f(ANA, 2, false)).status, 503); globalThis.__d1.down = false;
    age(); for (const f of [vote, react]) assert.equal((await f(ANA, 2, false)).status, 200); age(); await drain(); await minute(); await same(); assert.ok(!(await active(2, ANA))); assert.ok(!copy("review_reactions").some((r) => r.includes(ANA) && r.includes(R(2))));
  }
  // Where D1 was never first there is no queue: the database, as always.
  await start(); await on({ write: false }); globalThis.__d1.down = true; assert.equal((await vote(ANA, 2)).status, 200); globalThis.__d1.down = false; assert.equal(await active(2, ANA), true);
});

test("a review hidden, held or deleted while the vote is on its way: it is not counted, does not come back, and can be taken back", async () => {
  await on(); const late = async (change) => { s.slow = { before: async () => { throw new Error("down"); } }; await vote(ANA, 3); s.slow = { before: async () => { throw new Error("down"); } }; await react(ANA, 3); assert.equal(pending().length, 2); await admin(change); age(); await drain(); await same(); };
  await late(`update reviews set moderation_status='hidden' where id='${R(3)}'`); assert.ok(!(await active(3, ANA)));
  await admin(`update reviews set moderation_status='published' where id='${R(3)}'`); await minute(); await late(`insert into moderation_holds(target_type,target_id,previous_state,reason) values('review','${R(3)}','{}','x')`); assert.ok(!(await active(3, ANA)));
  await admin(`delete from moderation_holds where target_id='${R(3)}'`); await minute(); await late(`delete from reviews where id='${R(3)}'`); await minute(); await same(); assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes(R(3)) && r.includes(ANA)));
  // Taken back in D1 while it was visible, sent when it was hidden.
  s.slow = { before: async () => { throw new Error("down"); } }; await vote(LUIS, 1, false); await admin(`update reviews set moderation_status='hidden' where id='${R(1)}'`); age(); await drain(); await same(); assert.equal(await active(1, LUIS), false);
  // The profile changes hands: its new owner no longer votes on it.
  s.slow = { before: async () => { throw new Error("down"); } }; await vote(ANA, 2); await admin(`update professionals set profile_id='${ANA}' where id='${PRO}'`); age(); await drain(); await same(); assert.ok(!(await active(2, ANA)));
});

test("the daily limits are those of the database, and an error that is not a refusal is tried again", async () => {
  await on(); await admin(`insert into reviews select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'${PRO2}',null,'published','x' from generate_series(1,130) n;
   insert into review_helpful_votes(review_id,voter_id) select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'${LUIS}' from generate_series(1,59) n;insert into review_reactions select 'pro',('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'${LUIS}','uy' from generate_series(1,119) n`); await minute();
  await admin(`delete from review_helpful_votes where voter_id='${LUIS}' and review_id in('${R(1)}','${R(4)}');delete from review_reactions where user_id='${LUIS}' and review_id in('${R(1)}','${R(4)}')`); await minute();
  for (const f of [vote, react]) { assert.equal((await f(LUIS, 3)).status, 200); s.asked.length = 0; assert.equal((await f(LUIS, 6)).status, 429); assert.ok(!s.asked.includes("area_apply")); assert.equal((await f(LUIS, 3, false)).status, 200, "taking back is always allowed"); }
  await same();
  await admin("revoke execute on function review_helpful_vote(uuid,uuid,boolean) from service_role"); await vote(ANA, 2); assert.equal(pending().length, 1, "it waits"); await admin("grant execute on function review_helpful_vote(uuid,uuid,boolean) to service_role"); age(); await drain(); await same(); assert.equal(await active(2, ANA), true);
});

test("switched off and on with votes on their way, and D1 only starts with everything in place", async () => {
  await on(); s.slow = { before: async () => { throw new Error("down"); } }; await vote(ANA, 2); delete process.env[WRITE];
  assert.equal((await vote(ANA, 2, false)).status, 503, "it waits for its turn"); age(20_000); assert.equal((await vote(ANA, 2, false)).status, 200); await drain(); assert.equal(state("leads"), "0"); await minute(); await same(); assert.equal(await active(2, ANA), false);
  process.env[WRITE] = "1"; fresh(); await drain(); assert.equal(state("leads"), "1"); s.slow = { before: async () => { throw new Error("down"); } }; await react(ANA, 2); set("schema", "apagada"); age(); assert.equal((await react(ANA, 2, true, "uy")).status, 200); await drain(); assert.equal(state("leads"), "0"); set("schema", "1"); await minute(); await same();
  assert.equal(Number((await many("select count(*) n from review_reactions where user_id=$1", [ANA]))[0].n), 2);
  // The reviews copied too late: Supabase decides.
  await drain(); set("fresh_at", Date.now() - 11 * 60_000, "resenas"); s.asked.length = 0; await vote(ANA, 3); assert.ok(s.asked.includes("review_helpful_vote"));
  delete process.env.REVIEWS_D1_SYNC; await drain(); assert.equal(state("leads"), "0");
  for (const [dir, files] of [[base.before, FILES], [base.after, FILES.slice(0, -1)], [base.after, FILES.slice(0, -2)]]) { await start(dir, files); await on({ write: false }); process.env[WRITE] = "1"; await drain(); assert.notEqual(state("leads"), "1"); assert.equal((await vote(ANA, 2)).status, 200); assert.equal(await active(2, ANA), true); }
});

test("an account that is deleted: its votes and reactions leave D1 and the queue, and none comes back", async () => {
  await on(); for (const f of [vote, react]) { s.slow = { before: async () => { throw new Error("down"); } }; await f(LUIS, 3); } age(20_000);
  const again = await app.olvidarVotos(LUIS); assert.deepEqual(pending(), []); assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes(LUIS)));
  await app.first.saveInD1(globalThis.__d1, "votos", HOST, LUIS, { table: "pro_review_votes", put: [{ review_id: R(3) }] });
  await admin(`delete from auth.users where id='${LUIS}'`); await again(); await app.refreshAreas();
  await app.first.saveInD1(globalThis.__d1, "votos", HOST, LUIS, { table: "review_reactions", put: [{ review_kind: "pro", review_id: R(3), reaction: "uy" }] }); age(); await drain(); await minute(); await same();
  assert.ok(!VIEWS.flatMap(copy).some((r) => r.includes(LUIS))); assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarVotos\(request\.user_id\)/);
});

test("only the service calls 838, a reaction to a place is not accepted, undoing it leaves votes working, and the switch travels in the deploy", async () => {
  const until = new Date(Date.now() + 9e3).toISOString(); await assert.rejects(rpc("area_apply", { p_tables: VIEWS, p_writes: [{ k: "x", t: VIEWS[1], key: [ANA, "place", R(2), "uy"], row: {} }], p_until: until }), /Invalid write/);
  await s.pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) for (const f of ["apply_pro_review_votes(jsonb,jsonb)", "apply_review_reactions(jsonb,jsonb)", "review_marks_today(uuid)", "review_mark_refused(text,text)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') p`))[0].p, false);
  await s.pg.exec(read("docs/infra/rollback/838_review_votes_from_d1.sql")); await s.pg.exec("set role service_role"); assert.equal((await vote(ANA, 2)).status, 200);
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /REVIEW_VOTES_D1_WRITE: \$\{\{ vars\.REVIEW_VOTES_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"REVIEW_VOTES_D1_WRITE"/);
});
