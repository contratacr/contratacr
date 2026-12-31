// Run: node --test tests/direct-chat/contactos-primero-d1.test.mjs
// D1 saves a new contact first and Supabase receives it after (docs/infra/seguimientos-d1.md, section 6): the real routes over 134, 808, 832
// and 837 on an in-memory Postgres and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, person, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const { NextRequest } = createRequire(import.meta.url)("next/server");
const ANA = uid(1), LUIS = uid(2), ADMIN = uid(3), PRO = uid(80), PRO2 = uid(81), COOKIE_A = uid(901), COOKIE_B = uid(902), hash = (t) => createHash("sha256").update(t).digest("hex");
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
let logged = []; console.error = console.warn = (...a) => logged.push(a.join(" ")); console.log = () => {};
const T = "whatsapp_contact_followups", V = "contact_followup_rows", SWITCHES = ["FOLLOWUPS_D1_SYNC", "FOLLOWUPS_D1_READ", "FOLLOWUPS_D1_WRITE"], WRITE = SWITCHES[2];
const bundle = bundler({
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null,recordServiceContact=async()=>null;", "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
  "@/lib/contact/no-response-server": "export const afterFollowupAnswer=async(id,a)=>{globalThis.__effects.push(a);},contactPaused=async()=>false;",
  "@/lib/after-response": "export const despuesDeResponder=(work)=>{globalThis.__later.push(work);};",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {refreshAreas} from './src/lib/data-d1';
 export * as route from './src/app/api/contact/follow-up/route';export * as record from './src/app/api/contact/follow-up/record/route';export * as link from './src/app/api/contact/whatsapp-link/route';
 export * from './src/lib/contact/seguimientos-copia';export * from './src/lib/contact/seguimientos-escritura';export {olvidarContactos} from './src/lib/account-deletion/olvidar';`;

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create table profiles(id uuid primary key,role text,is_disabled boolean default false,full_name text);create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,business_name text,whatsapp text,is_banned boolean default false);create table job_posts(employer_id uuid,title text);`);
  await pg.exec(part(migration("134"), /create table if not exists[\s\S]*?enable row level security;/));
  for (const n of ["137", "168"]) await pg.exec(migration(n));
  await pg.exec(part(migration("234"), /do \$\$[\s\S]*?'no_response'\)\);/)); await pg.exec("grant all on all tables in schema public to service_role;");
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(migration("808")); await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  await pg.exec(migration("832"));
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("837"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("seguimientos");
let app;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows;
const rpc = async (name, a) => { const r = await client(s, "admin", T).rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const SEED = `insert into profiles(id,role,full_name) values('${ANA}','client','Ana'),('${LUIS}','client','Luis'),('${ADMIN}','admin','Equipo'),('${uid(11)}','professional','Uno'),('${uid(12)}','professional','Dos');
insert into professionals values('${PRO}','${uid(11)}','Pro "ñ" 🙂','88880000'),('${PRO2}','${uid(12)}',null,'88881111');
insert into ${T}(id,professional_id,client_id,professional_name,service_name,status,contacted_at,follow_up_at) values('${uid(101)}','${PRO}','${ANA}','Pro','Pintura','hire_intent',now()-interval '4 days',now()-interval '1 hour'),('${uid(201)}','${PRO2}','${LUIS}','Dos',null,'contacted',now()-interval '20 days',now()-interval '15 days');`;
const FILES = ["0001_areas", "0019_favorites", "0020_followups", "0024_favorites_first", "0025_contacts_first"];
const start = async (dir = base.after, files = FILES) => {
  SWITCHES.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); logged = [];
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(SEED); await s.pg.exec("set role service_role");
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin", T), __who: null, __session: sessionOf(client(s, "session", T)), __ctx: undefined, __later: [], __effects: [] });
  app = await bundle(SOURCE);
};
beforeEach(() => start());
after(() => s.pg?.close());
const drain = (at = Date.now()) => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env, () => at);
const minute = async (at = Date.now()) => { await drain(at); return app.syncArea(globalThis.__d1, rpc, "seguimientos", HOST, () => at); };
async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "seguimientos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), write ? "1" : "0"); s.asked.length = 0;
}
const later = async () => { await Promise.all(globalThis.__later.splice(0)); };
const copy = () => sorted(globalThis.__d1.sql.prepare(`select * from ${V}`).all().map((r) => app.decodeRow(V, r)));
const same = async (message) => { assert.deepEqual(copy(), sorted((await many(`select to_jsonb(t) j from ${V} t`)).map((r) => r.j)), message); assert.deepEqual(pending(), [], message); };
const request = (path, cookie, method, body) => new NextRequest(`https://site.test/api/${path}`, { method, headers: { origin: "https://site.test", "content-type": "application/json", ...(cookie && { cookie: `ccr_whatsapp_contact=${cookie}` }) }, ...(body && { body: JSON.stringify(body) }) });
const contact = async (who, cookie, body = {}) => { person(who); const r = await app.record.POST(request("contact/follow-up/record", cookie, "POST", { professionalId: PRO, method: "phone", ...body })); return { status: r.status, ...(await r.json()) }; };
const answer = async (who, cookie, id, action) => { person(who); return (await app.route.PATCH(request("contact/follow-up", cookie, "PATCH", { id, action }))).status; };
const get = async (who, cookie) => { person(who); const r = await app.route.GET(request("contact/follow-up", cookie, "GET")); return { status: r.status, ...(await r.json()) }; };
const rows = (where = "true") => many(`select id,client_id,anonymous_token_hash h,professional_name name,service_name service,contact_method method,status,responded_at,round(extract(epoch from follow_up_at-contacted_at)/3600)::int wait,created_at=contacted_at born from ${T} t where ${where} and id not in('${uid(101)}','${uid(201)}') order by contacted_at`);
const inTheQueue = (r) => r.asked.filter((a) => a.includes(T));

test("the same rows and answers off, copying and with D1 first; then both databases are the same", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const out = [];
    for (const [who, cookie, body] of [[ANA, COOKIE_A], [ANA, COOKIE_A], [ANA, COOKIE_A, { contextTitle: "Pintura", method: "whatsapp" }], [ANA, COOKIE_A, { professionalId: PRO.toUpperCase(), method: "email" }], [null, COOKIE_B], [null, COOKIE_B, { professionalId: PRO2 }], [null, COOKIE_A, { contextTitle: "a\u0000b" }], [null, COOKIE_A, { professionalId: uid(99) }], [null, COOKIE_A, { professionalId: "" }]]) {
      const r = await contact(who, cookie, body); out.push([r.status, !!r.contactId]); await later();
    }
    all[mode] = [out, sorted((await rows()).map((r) => ({ ...r, id: null, born: null }))), await many(`select status,responded_at,follow_up_at>now()+interval '2 days' again from ${T} where id='${uid(101)}'`)];
    if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
  assert.equal(all.off[1].length, 4); assert.ok(all.off[1].every((r) => JSON.parse(r).wait === 72)); assert.deepEqual(all.off[2], [{ status: "contacted", responded_at: null, again: true }], "the open one of the same service");
});

test("off, D1 is not touched; D1 first, one call takes it to Supabase and nothing brings it back", async () => {
  await contact(ANA, COOKIE_A); await later(); assert.equal(globalThis.__d1.queries, 0); process.env[WRITE] = "1"; await contact(ANA, COOKIE_A); await later(); assert.equal(globalThis.__d1.queries, 0, "without the other two it does nothing");
  await start(); await on();
  const r = await contact(ANA, COOKIE_A, { contextTitle: "Obra" }); assert.equal(r.status, 200);
  assert.deepEqual(s.asked, ["admin:professionals", "admin:profiles", "area_apply"]); await same();
  assert.deepEqual((await rows()).map((x) => [x.id, x.client_id, x.h, x.born]), [[r.contactId, ANA, null, true]]);
  assert.equal(Number((await many("select count(*) n from area_sync_log"))[0].n), 0);
  // The same one again: the same row, with its question later.
  await s.pg.exec(`update ${T} set contacted_at=contacted_at-interval '2 days',follow_up_at=follow_up_at-interval '2 days',status='hire_intent',responded_at=now() where id='${r.contactId}'`); await minute();
  assert.equal((await contact(ANA, COOKIE_A, { contextTitle: "Obra" })).contactId, r.contactId); await same();
  assert.deepEqual((await rows()).map((x) => [x.status, x.responded_at, x.wait]), [["contacted", null, 120]]);
});

test("the link to WhatsApp leaves the contact too, and is given also to who may not leave one", async () => {
  await on(); const link = async (who, cookie) => { person(who); const r = await app.link.POST(request("contact/whatsapp-link", cookie, "POST", { professionalId: PRO })); return { status: r.status, ...(await r.json()) }; };
  const r = await link(null, COOKIE_B); assert.equal(r.status, 200); assert.match(r.href, /88880000/); assert.ok(r.contactId); await same();
  assert.deepEqual((await rows()).map((x) => [x.id, x.client_id, x.h, x.method]), [[r.contactId, null, hash(COOKIE_B), "whatsapp"]]);
  await s.pg.exec(`update profiles set is_disabled=true where id='${ANA}'`);
  for (const who of [ANA, { id: LUIS, totp: true }]) { const x = await link(who, COOKIE_A); assert.equal(x.status, 200); assert.ok(x.href); assert.equal(x.contactId, null); }
  globalThis.__d1.down = true; const x = await link(null, COOKIE_A); assert.equal(x.status, 200); assert.equal(x.contactId, null); globalThis.__d1.down = false;
  assert.equal((await rows()).length, 1); await same();
});

test("the number of a client is only for the chosen professional, with an open account; the one of a professional is for anybody", async () => {
  const db = globalThis.__db, one = (closed, status, going = "in_progress", chosen = PRO) => ({ id: uid(700), status, professional_id: PRO, professionals: { id: PRO, profile_id: uid(11), profiles: { full_name: "Uno", is_disabled: closed } }, projects: { id: uid(701), client_id: ANA, status: going, accepted_professional_id: chosen, profiles: { full_name: "Ana" } } });
  let row, asked = ""; const q = { select: (c) => { asked = c; return q; }, eq: () => q, maybeSingle: async () => ({ data: row, error: null }) };
  // The numbers are asked apart, each one by its own way; what goes with the proposal never carries them.
  const numeros = { professionals: ["whatsapp", "88880000"], profiles: ["phone", "89990000"] }, solo = (t) => { const [c, v] = numeros[t], real = db.from(t); return { ...real, select: (x, ...o) => (x === c ? { eq: () => ({ maybeSingle: async () => ({ data: { [c]: v }, error: null }) }) } : real.select(x, ...o)) }; };
  globalThis.__db = { ...db, from: (t) => (t === "proposals" ? q : t in numeros ? solo(t) : db.from(t)) };
  const link = async (who, closed, status = "accepted", ...rest) => { row = one(closed, status, ...rest); person(who); const r = await app.link.POST(request("contact/whatsapp-link", COOKIE_A, "POST", { proposalId: uid(700) })); return { status: r.status, text: await r.text() }; };
  let r = await link(uid(11), false); assert.equal(r.status, 200); assert.match(r.text, /89990000/); assert.match(asked, /is_disabled/); assert.doesNotMatch(asked, /phone|whatsapp/);
  for (const [closed, status] of [[true, "accepted"], [false, "sent"]]) { r = await link(uid(11), closed, status); assert.equal(r.status, 403); assert.doesNotMatch(r.text, /89990000/); }
  // Closed, or already with somebody else: no longer.
  for (const rest of [["cancelled"], ["completed"], ["in_progress", uid(702)]]) { r = await link(uid(11), false, "accepted", ...rest); assert.equal(r.status, 403); assert.doesNotMatch(r.text, /89990000/); }
  for (const who of [null, LUIS]) { r = await link(who, false); assert.equal(r.status, 200); assert.match(r.text, /88880000/); assert.doesNotMatch(r.text, /89990000/); }
});

test("closed, deleted or without the second factor nothing is saved; a visitor may, and nobody touches what is not theirs", async () => {
  await on(); const before = copy();
  for (const [who, status] of [[ADMIN, 403], [{ id: ANA, totp: true }, 403], [uid(9), 401]]) assert.equal((await contact(who, COOKIE_A)).status, status);
  await s.pg.exec(`update profiles set is_disabled=true where id='${ANA}'`); assert.equal((await contact(ANA, COOKIE_A)).status, 401); assert.deepEqual(copy(), before);
  const mine = await contact(null, COOKIE_B); assert.equal(mine.status, 200);
  // What is sent in the request never says whose it is, and another browser or account with the same professional has its own.
  const other = await contact(LUIS, COOKIE_B, { client_id: ANA, userId: ANA, id: mine.contactId }); assert.notEqual(other.contactId, mine.contactId);
  assert.deepEqual((await rows()).map((x) => [x.client_id, x.h]), [[null, hash(COOKIE_B)], [LUIS, null]]); await same();
  for (const [who, cookie] of [[null, COOKIE_A], [LUIS, COOKIE_A]]) for (const action of ["hired", "not_hired", "no_response"]) assert.equal(await answer(who, cookie, mine.contactId, action), 404);
  assert.equal((await get(null, COOKIE_A)).followUp, null);
});

test("two taps at once are one contact, and one while the other is on its way too", async () => {
  await on(); const both = await Promise.all([1, 2, 3].map(() => contact(null, COOKIE_B)));
  assert.equal(new Set(both.map((r) => r.contactId)).size, 1); await drain(); await same(); assert.equal((await rows()).length, 1);
  let second; s.slow = { before: async () => { second = await contact(null, COOKIE_B, { contextTitle: "Otra" }); } }; const first = await contact(null, COOKIE_B, { contextTitle: "Otra" });
  assert.equal(second.contactId, first.contactId); await drain(); await same(); assert.equal((await rows()).length, 2);
});

test("with Supabase not answering the contact is kept and arrives later, once; the queue has no names", async () => {
  await on(); s.down = true; const r = await contact(null, COOKIE_B); assert.equal(r.status, 200); assert.equal((await contact(null, COOKIE_B)).contactId, r.contactId);
  assert.equal(pending().length, 1); assert.ok(!JSON.stringify(pending()).includes("Pro")); assert.deepEqual(await rows(), []);
  s.down = false; await minute(); assert.equal(pending().length, 1, "nobody sends it while the first could still land"); assert.ok(copy().join().includes(r.contactId), "nor does the copy remove it");
  age(3_600_000); await drain(); await same(); assert.deepEqual((await rows()).map((x) => x.id), [r.contactId]);
  // An answer that is lost: asked again, it changes nothing.
  s.slow = { after: async () => { throw new Error("lost"); } }; const lost = await contact(null, COOKIE_A); assert.equal(pending().length, 1); age(); await drain(); await same(); assert.equal((await rows(`id='${lost.contactId}'`)).length, 1);
});

test("without D1 nothing is said to be saved and nothing is written elsewhere", async () => {
  await on(); globalThis.__d1.down = true; assert.equal((await contact(null, COOKIE_B)).status, 500); assert.deepEqual(inTheQueue(s), []); globalThis.__d1.down = false; await same();
});

test("with D1 down an answer is not written: an older contact in the queue would change it later. A review does not wait", async () => {
  await on(); const r = await contact(null, COOKIE_B); s.down = true; await contact(null, COOKIE_B); s.down = false; assert.equal(pending().length, 1);
  globalThis.__d1.down = true; const before = await rows(); assert.equal(await answer(null, COOKIE_B, r.contactId, "not_now"), 503); assert.deepEqual(await rows(), before); assert.equal(await app.contactosParaResena(null, hash(COOKIE_B)), true); globalThis.__d1.down = false;
  age(); assert.equal(await answer(null, COOKIE_B, r.contactId, "not_now"), 200); const after = await many(`select follow_up_at from ${T} where id='${r.contactId}'`); age(); await drain(); await minute(); await same(); assert.deepEqual(await many(`select follow_up_at from ${T} where id='${r.contactId}'`), after);
});

test("an answer waits for its contact: it is written in Supabase with its effects, once, and a late contact does not open it again", async () => {
  await on(); s.down = true; const r = await contact(null, COOKIE_B); s.down = false;
  assert.equal(await answer(null, COOKIE_B, r.contactId, "no_response"), 503, "its contact is still on its way"); assert.deepEqual(globalThis.__effects, []);
  age(20_000); assert.equal(await answer(null, COOKIE_B, r.contactId, "no_response"), 200); await same(); await later(); assert.deepEqual(globalThis.__effects, ["no_response"]);
  const [{ responded_at }] = await rows(); assert.ok(responded_at);
  // The same write once more, late but within its time.
  const again = { k: "x", t: V, key: [r.contactId], row: { professional_id: PRO, client_id: null, visitor_hash: hash(COOKIE_B), professional_name: "Pro", service_name: null, contact_method: "phone", contacted_at: "2026-01-01T00:00:00+00:00", follow_up_at: "2030-01-01T00:00:00+00:00" } }, until = () => new Date(Date.now() + 9e3).toISOString();
  await rpc("area_apply", { p_tables: [V], p_writes: [again], p_until: until() });
  assert.deepEqual((await rows()).map((x) => [x.status, String(x.responded_at)]), [["no_response", String(responded_at)]]);
  await rpc("area_apply", { p_tables: [V], p_writes: [{ ...again, row: null }], p_until: until() }); assert.equal((await rows()).length, 1, "D1 never deletes one");
  await assert.rejects(rpc("area_apply", { p_tables: [V], p_writes: [again], p_until: new Date(Date.now() - 1000).toISOString() }), /too late/);
  for (const a of [{ p_tables: [V], p_writes: {} }, { p_tables: [V], p_writes: [{ t: "profiles", key: [ANA] }] }, { p_tables: ["profiles"], p_writes: [] }, { p_tables: [], p_writes: [] }, { p_tables: ["email_bajas"], p_writes: [] }, { p_tables: [V], p_writes: Array(51).fill(again) }]) await assert.rejects(rpc("area_apply", { ...a, p_until: until() }), /Invalid write/);
  // The next contact with the same professional is another one: the first was closed.
  assert.notEqual((await contact(null, COOKIE_B)).contactId, r.contactId); await same();
});

test("the question comes out once: a contact repeated just before is the same one, and an answered one does not come back", async () => {
  await on(); const r = await contact(ANA, COOKIE_A); assert.equal((await get(ANA, COOKIE_A)).followUp.id, uid(101));
  await s.pg.exec(`update ${T} set follow_up_at=now()-interval '1 minute',contacted_at=now()-interval '3 days' where id='${r.contactId}'`); await minute(); set("fresh_at", Date.now());
  assert.deepEqual([(await get(ANA, COOKIE_A)).pendingCount, (await get(ANA, COOKIE_A)).followUp.id], [2, r.contactId]);
  assert.equal((await contact(ANA, COOKIE_A)).contactId, r.contactId); assert.equal((await get(ANA, COOKIE_A)).followUp.id, uid(101), "its question moved");
  assert.equal(await answer(ANA, COOKIE_A, uid(101), "hired"), 200); assert.equal((await get(ANA, COOKIE_A)).followUp, null); await same();
  // Supabase took an answer and the copy could not be refreshed: the copy is not believed, though D1 is first.
  assert.equal(await answer(ANA, COOKIE_A, r.contactId, "not_hired"), 200); globalThis.__d1.sql.exec(`update ${V} set status='contacted',professional_name='x',follow_up_at='2020-01-01T00:00:00+00:00' where id='${r.contactId}'`); set("hold", Date.now());
  assert.equal((await get(ANA, COOKIE_A)).followUp, null); s.asked.length = 0; assert.equal((await contact(ANA, COOKIE_A, { contextTitle: "Nueva" })).status, 200); assert.ok(s.asked.includes(`admin:insert:${T}`), "nor is it who decides");
});

test("what a visitor contacted passes to the account, also when it had just been saved in D1", async () => {
  await on(); s.down = true; const r = await contact(null, COOKIE_B); s.down = false; 
  assert.equal((await get(LUIS, COOKIE_B)).status, 200); assert.deepEqual(await rows("client_id is not null"), [], "not before it arrives");
  age(20_000); await get(LUIS, COOKIE_B); assert.deepEqual((await rows()).map((x) => [x.id, x.client_id]), [[r.contactId, LUIS]]); await same(); assert.ok(!copy().join().includes(hash(COOKIE_B)));
});

test("D1 starts only with a complete copy and 837 and 0025 in place", async () => {
  SWITCHES.forEach((k) => { process.env[k] = "1"; }); await drain(); assert.equal(state("leads"), "0"); assert.equal((await contact(null, COOKIE_B)).status, 200); assert.ok(s.asked.includes(`admin:insert:${T}`));
  for (const [dir, files] of [[base.before, FILES], [base.after, FILES.slice(0, 4)], [base.after, FILES.slice(0, 3)]]) {
    await start(dir, files); SWITCHES.forEach((k) => { process.env[k] = "1"; }); await minute(); await minute(Date.now() + 60_000); await drain();
    assert.notEqual(state("leads"), "1"); assert.equal((await contact(null, COOKIE_B)).status, 200); assert.equal((await rows()).length, 1); assert.equal(await answer(ANA, COOKIE_A, uid(101), "not_hired"), 200);
  }
});

test("switched off, on again, at once in D1, or with two versions open and contacts on their way: none is lost nor repeated", async () => {
  await on(); s.down = true; const a = await contact(null, COOKIE_B), b = await contact(LUIS, COOKIE_A); s.down = false; delete process.env[WRITE];
  assert.equal((await contact(null, COOKIE_B)).status, 500, "it waits for its turn"); age(20_000);
  assert.equal((await contact(null, COOKIE_B)).contactId, a.contactId); await later(); await drain(); assert.equal(state("leads"), "1", "not while one is waiting"); age(); await drain(); assert.equal(state("leads"), "0"); await minute(); await same();
  assert.deepEqual((await rows()).map((x) => x.id).sort(), [a.contactId, b.contactId].sort());
  process.env[WRITE] = "1"; set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), "1");
  const old = async (...x) => { delete process.env[WRITE]; try { return await contact(...x); } finally { process.env[WRITE] = "1"; } };
  assert.equal((await old(null, COOKIE_B)).contactId, a.contactId); await later(); assert.equal((await contact(null, COOKIE_B)).contactId, a.contactId);
  const c = await old(null, COOKIE_A); await later(); assert.equal((await contact(null, COOKIE_A)).contactId, c.contactId); await same();
  s.down = true; const d = await contact(null, COOKIE_A, { method: "email" }); s.down = false; age(); set("schema", "apagada");
  assert.equal((await contact(null, COOKIE_A, { method: "email" })).contactId, d.contactId); await drain(); assert.equal(state("leads"), "0"); set("schema", "1"); await minute(); await same();
  assert.equal((await rows()).length, 4);
});

test("an account that is deleted: its contacts and those of others with it leave D1 and the queue, and none comes back", async () => {
  await on(); s.down = true; await contact(uid(12), COOKIE_A); await contact(null, COOKIE_B, { professionalId: PRO2 }); const kept = await contact(null, COOKIE_B); s.down = false; age(20_000);
  const again = await app.olvidarContactos(client(s, "admin"), uid(12)); assert.deepEqual(pending().map((p) => JSON.parse(p.k)[1]), [kept.contactId]);
  const late = (one) => app.first.saveInD1(globalThis.__d1, "seguimientos", HOST, "x", { table: V, set: ["status"], like: "t.id is json_extract(?3,'$.none') and t.id=''", one: { professional_id: PRO, client_id: null, visitor_hash: null, professional_name: "Tarde", service_name: null, contact_method: "phone", status: "contacted", contacted_at: "2026-12-25T00:00:00+00:00", follow_up_at: "2026-12-28T00:00:00+00:00", ...one } });
  assert.ok(await late({ client_id: uid(12) }));
  await s.pg.exec(`delete from ${T} where client_id='${uid(12)}';delete from profiles where id='${uid(12)}'`); await again(); await app.refreshAreas();
  // Later still: Supabase refuses it and D1 lets it go.
  assert.ok(await late({ client_id: uid(12) })); assert.ok(await late({ professional_id: PRO2, visitor_hash: hash(COOKIE_B) })); age(); await drain(); await same();
  const left = copy().join() + JSON.stringify(await rows()); for (const x of [uid(12), PRO2, "Tarde"]) assert.ok(!left.includes(x), x); assert.ok(left.includes(kept.contactId));
  globalThis.__d1.down = true; await assert.rejects(app.olvidarContactos(client(s, "admin"), ANA)); delete process.env[WRITE]; await app.olvidarContactos(client(s, "admin"), ANA); globalThis.__d1.down = false;
  assert.match(read("src/lib/account-deletion/process.ts"), /olvidarContactos\(db, request\.user_id\)[\s\S]*finalize_account_deletion[\s\S]*for \(const olvidar of otraVez\) await olvidar\(\)[\s\S]*await refreshAreas\(\)/);
});

test("only the service calls 837, undoing it leaves contacts working, and the switch travels in the deploy", async () => {
  await s.pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) for (const f of ["area_apply(text[],jsonb,timestamptz)", "apply_contact_followup_rows(jsonb,jsonb)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') p`))[0].p, false);
  await s.pg.exec(read("docs/infra/rollback/837_contacts_from_d1.sql")); await s.pg.exec("set role service_role"); assert.equal((await contact(null, COOKIE_B)).status, 200);
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /FOLLOWUPS_D1_WRITE: \$\{\{ vars\.FOLLOWUPS_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"FOLLOWUPS_D1_WRITE"/);
  // Before Supabase decides on a contact, the one that D1 saved is there.
  const reviews = read("src/app/api/reviews/route.ts"); assert.equal(reviews.match(/if \(!\(await contactosParaResena\([^\n]*\n(?:[^\n]*\n)?[^\n]*(?:seguimiento|contact) \} = await/g)?.length, 2);
});
