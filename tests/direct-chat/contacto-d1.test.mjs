// Run: node --test tests/direct-chat/contacto-d1.test.mjs
// The encrypted base of contacts (docs/infra/datos-de-contacto.md): the real door, the real routes and 931 on an in-memory Postgres, and its D1 on SQLite.
// Contracts: another account gets nothing, whichever its type; the database alone says nothing; nothing is given without a note; what is deleted does not come back; off, Supabase answers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { bundler, client, d1, migration, read, uid } from "./_d1-primero.mjs";

const CLIENT = uid(1), CLIENT2 = uid(2), PRO = uid(3), PRO2 = uid(4), BANNED = uid(5), BOTH = uid(6), REQ = uid(10), PHONE = "88880001", MAIL = "persona@example.com", card = (n) => uid(100 + n);
const key = (n) => Buffer.alloc(32, n).toString("base64"), SQL = "cloudflare/d1/contacto/migrations/0001_contact.sql";
const app = await bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env??{},ctx:{waitUntil(){}}});",
  "@/lib/supabase/get-user": "export const knownPerson=async()=>globalThis.__who?{id:globalThis.__who}:null;", "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>null;",
})("export * from './src/lib/contact/door';export {seal,open,keysOf} from './src/lib/contact/seal';export {runContactCopy} from './src/lib/contact/copy';export {supabaseRpc} from './src/lib/directory/d1/sync';export {POST} from './src/app/api/contact/project-lead/route';");
const pg = new PGlite();
await pg.exec(`create role anon;create role authenticated;create role service_role;create table profiles(id uuid primary key,full_name text,phone text,email text,is_disabled boolean not null default false);create table professionals(id uuid primary key,profile_id uuid,business_name text,whatsapp text,is_banned boolean);
 create table projects(id uuid primary key,title text,status text,client_id uuid,created_at timestamptz default now(),client_phone_snapshot text,client_email_snapshot text,allow_direct_contact boolean,allow_phone_contact boolean,contact_mode text,accepted_professional_id uuid);`);
await pg.exec(migration(931));
let env, s;
const as = (id, more = {}) => ({ user: { id }, disabled: false, missing: false, enrolled: false, level: "aal1", ...more });
const all = (sql) => env.CONTACTO_D1.sql.prepare(sql).all().map((r) => ({ ...r })), mode = (v) => env.CONTACTO_D1.sql.exec(`update contact_state set v='${v}' where k='mode'`), state = (k) => env.CONTACTO_D1.sql.prepare("select v from contact_state where k=?").get(k).v, set = (k, v) => env.CONTACTO_D1.sql.prepare("update contact_state set v=? where k=?").run(String(v), k);
const request = (o) => pg.query("update projects set status=$1,allow_direct_contact=$2,contact_mode=$3,accepted_professional_id=$4,allow_phone_contact=$5", [o.status ?? "open", o.direct ?? true, o.mode ?? null, o.chosen ?? null, o.call ?? false]);
const save = (who = as(CLIENT), id = REQ) => app.saveRequestContact(env, who, id, { phone: PHONE, email: MAIL });
beforeEach(async () => {
  await pg.exec("truncate profiles,professionals,projects,contact_copy_pending"); globalThis.__env = undefined; s = { pg, asked: [], down: false }; globalThis.__db = client(s, "db", "none");
  for (const id of [CLIENT, CLIENT2, PRO, PRO2, BANNED, BOTH]) await pg.query("insert into profiles(id,full_name) values($1,'Nombre')", [id]);
  for (const [n, id, banned] of [[3, PRO, false], [4, PRO2, false], [5, BANNED, true], [6, BOTH, false]]) await pg.query("insert into professionals values($1,$2,'Negocio',null,$3)", [card(n), id, banned]);
  await pg.query("insert into projects(id,title,status,client_id,client_phone_snapshot,allow_direct_contact) values($1,'x','open',$2,$3,true)", [REQ, CLIENT, PHONE]);
  const db = d1([]); db.sql.exec(read(SQL)); env = { CONTACTO_D1: db, CONTACT_KEYS: `uno:${key(1)}` }; mode("on"); set("trust", 1); set("fresh", 9e12);
});

test("the database alone says nothing: neither the phone nor the e-mail is in it, and two equal contacts look different", async () => {
  await save(); await pg.query("insert into projects(id,status,client_id,allow_direct_contact) values($1,'open',$2,true)", [uid(11), CLIENT]); await save(as(CLIENT), uid(11));
  await app.readRequestContact(env, as(PRO), REQ); const everything = JSON.stringify(["contacts", "contact_reads", "contact_state", "contact_gone"].map((t) => all(`select * from ${t}`)));
  for (const x of [PHONE, MAIL, "persona", "8888"]) assert.ok(!everything.includes(x), x); const [a, b] = all("select sealed from contacts"); assert.notEqual(a.sealed, b.sealed);
});

test("another account keeps, reads and deletes nothing that is not theirs, whichever its type", async () => {
  for (const other of [CLIENT2, PRO, BOTH]) assert.equal(await save(as(other)), false); assert.equal(all("select * from contacts").length, 0);
  await save(); await request({ mode: "proposals", chosen: card(3), status: "in_progress" });
  assert.deepEqual(await app.readRequestContact(env, as(PRO), REQ), { given: true, phone: PHONE, call: false });
  for (const [who, why] of [[as(CLIENT2), "not_professional"], [as(PRO2), "not_chosen"], [as(BOTH), "not_chosen"], [as(BANNED), "not_professional"], [as(CLIENT), "not_professional"],
    [as(PRO, { disabled: true }), "account"], [as(PRO, { missing: true }), "account"], [as(PRO, { enrolled: true }), "account"]]) assert.deepEqual(await app.readRequestContact(env, who, REQ), { given: false, why });
  assert.equal((await app.readRequestContact(env, as(PRO, { enrolled: true, level: "aal2" }), REQ)).given, true);
  for (const other of [CLIENT2, PRO, BOTH]) { await app.forgetRequest(env, as(other), REQ); await app.forgetPerson(env, other); } assert.equal(all("select * from contacts").length, 1);
  assert.equal(await save(as(CLIENT, { disabled: true }), REQ), false);
});

test("the door gives exactly what the route of today gives, in every state of a request", async () => {
  await save(); let given = 0, refused = 0;
  for (const status of ["open", "in_progress", "completed", "cancelled"]) for (const direct of [true, false, null]) for (const m of [null, "proposals"]) for (const chosen of [null, card(3), card(4)]) for (const call of [true, false]) {
    await request({ status, direct, mode: m, chosen, call }); await pg.query("update projects set allow_direct_contact=$1", [direct]);
    for (const who of [PRO, PRO2, CLIENT, CLIENT2, BANNED]) {
      globalThis.__who = who; const r = await app.POST(new Request("https://x/", { method: "POST", body: JSON.stringify({ projectId: REQ }) })), body = await r.json(), door = await app.readRequestContact(env, as(who), REQ), at = JSON.stringify({ status, direct, m, chosen, call, who });
      assert.equal(door.given, r.status === 200, at); if (door.given) { given++; assert.ok(body.href.includes(`506${door.phone}`)); assert.equal(door.call, "tel" in body, at); } else refused++;
    }
  }
  assert.ok(given > 20 && refused > 200, `${given} ${refused}`);
  // Whoever is both things does not get their own request as a professional.
  await request({}); await pg.query("update projects set client_id=$1", [BOTH]); globalThis.__who = BOTH; assert.equal((await app.POST(new Request("https://x/", { method: "POST", body: JSON.stringify({ projectId: REQ }) }))).status, 409); assert.deepEqual(await app.readRequestContact(env, as(BOTH), REQ), { given: false, why: "own" });
});

test("each answer is noted before it is given, without what it said; if it cannot be noted, it is not given", async () => {
  await save(); await app.readRequestContact(env, as(PRO), REQ, 1000); await app.readRequestContact(env, as(CLIENT2), REQ, 2000);
  assert.deepEqual(all("select at,reader,item,owner,given,why from contact_reads order by id"), [{ at: 1000, reader: PRO, item: REQ, owner: CLIENT, given: 1, why: "" }, { at: 2000, reader: CLIENT2, item: REQ, owner: CLIENT, given: 0, why: "not_professional" }]);
  await app.runContactCopy(env, true, () => 1500 + 180 * 86_400_000, () => assert.fail("asked")); assert.equal(all("select * from contact_reads").length, 1);
  env.CONTACTO_D1.sql.exec("drop table contact_reads"); assert.equal(await app.readRequestContact(env, as(PRO), REQ), null);
});

test("two taps leave one; a permission taken away counts at once", async () => {
  assert.deepEqual(await Promise.all([save(), save()]), [true, true]); assert.equal(all("select * from contacts").length, 1);
  assert.equal((await app.readRequestContact(env, as(PRO), REQ)).given, true); await request({ direct: false }); assert.deepEqual(await app.readRequestContact(env, as(PRO), REQ), { given: false, why: "closed" });
});

test("deleting the account takes its contacts and the notes about it, also with the door off; nothing that arrives late brings them back", async () => {
  await save(); await app.readRequestContact(env, as(PRO), REQ); mode("off"); await app.forgetPerson(env, CLIENT); mode("on"); assert.deepEqual([all("select * from contacts"), all("select * from contact_reads")], [[], []]);
  await save(); assert.equal(all("select * from contacts").length, 0); assert.equal(await app.readRequestContact(env, as(PRO), REQ), null);
  env.CONTACTO_D1.down = true; await assert.rejects(app.forgetPerson(env, CLIENT2)); await assert.rejects(app.forgetRequest(env, as(CLIENT2), REQ));
});

test("a row moved to another person or request does not open, and a key can be changed without losing anything", async () => {
  await save(); env.CONTACT_KEYS = `uno:${key(1)} dos:${key(2)}`; assert.equal((await app.readRequestContact(env, as(PRO), REQ)).phone, PHONE);
  await pg.query("insert into projects(id,status,client_id,allow_direct_contact) values($1,'open',$2,true)", [uid(11), CLIENT2]); await save(as(CLIENT2), uid(11)); assert.deepEqual(all("select key_name from contacts order by item").map((r) => r.key_name), ["uno", "dos"]);
  env.CONTACT_KEYS = `dos:${key(2)}`; assert.equal(await app.readRequestContact(env, as(PRO), REQ), null, "its key was taken away"); assert.equal((await app.readRequestContact(env, as(PRO), uid(11))).given, true);
  env.CONTACT_KEYS = `uno:${key(1)} dos:${key(2)}`; env.CONTACTO_D1.sql.exec(`update contacts set sealed=(select sealed from contacts where item='${REQ}'),key_name='uno' where item='${uid(11)}'`); assert.equal(await app.readRequestContact(env, as(PRO), uid(11)), null);
});

test("going back: off, without a database, without a key or with D1 down, whoever asks goes on with Supabase, and the door touches nothing", async () => {
  await save(); const n = () => all("select * from contact_reads").length;
  mode("off"); assert.equal(await app.readRequestContact(env, as(PRO), REQ), null); assert.equal(await save(), null); assert.equal(n(), 0); mode("on");
  for (const bad of [undefined, "", "uno", "uno:YQ==", `uno:${key(2)} uno:${key(1)}`]) assert.equal(await app.readRequestContact({ ...env, CONTACT_KEYS: bad }, as(PRO), REQ), null);
  assert.equal(await app.readRequestContact({ CONTACT_KEYS: env.CONTACT_KEYS }, as(PRO), REQ), null); assert.equal(await app.saveRequestContact({}, as(CLIENT), REQ, { phone: PHONE, email: null }), null);
  env.CONTACTO_D1.down = true; const said = [], error = console.error; console.error = (...a) => said.push(a.join(" ")); try { assert.equal(await app.readRequestContact(env, as(PRO), REQ), null); assert.equal(await save(), null); } finally { console.error = error; } assert.ok(said.length === 2 && !said.join().includes(PHONE));
  env.CONTACTO_D1.down = false; assert.equal((await app.readRequestContact(env, as(PRO), REQ)).given, true);
});

// The job of every minute, with 931 on the real Postgres.
const NEW = "88889999", rpc = (name, args) => client(s, "db", "none").rpc(name, args).then((r) => { if (r.error) throw new Error(`${name} 500`); return r.data; }), copy = (at = Date.now(), ask = rpc) => app.runContactCopy(env, false, () => at, ask);
const counts = () => { const { at, ...n } = JSON.parse(state("done")); assert.ok(at); return n; }, hour = 3_600_000, waiting = async () => (await pg.query("select count(*)::int n from contact_copy_pending")).rows[0].n;
const phoneOf = async (id = REQ) => { const k = env.CONTACTO_D1.sql.prepare("select * from contacts where item=?").get(id); return k ? app.open(app.keysOf(env.CONTACT_KEYS), "request", id, k.owner, k.key_name, k.sealed) : null; };
const loud = async (work) => { const said = [], { error, warn, log } = console; console.error = console.warn = console.log = (...a) => said.push(a.map(String).join(" ")); try { await work(); } finally { Object.assign(console, { error, warn, log }); } return said; };
const tap = async (who, id = REQ, channel) => { globalThis.__who = who; const r = await app.POST(new Request("https://x/", { method: "POST", body: JSON.stringify({ projectId: id, channel }) })), text = await r.text(); return { status: r.status, text, body: JSON.parse(text) }; };

test("what changes in Supabase arrives in the next minute: a new phone, the one of the business, a deletion; the comparison ends without differences", async () => {
  mode("compare"); set("trust", 0); set("fresh", 0); assert.equal(await waiting(), 1); await copy();
  assert.deepEqual(await phoneOf(), { phone: PHONE, email: null }); assert.equal(await waiting(), 0); assert.deepEqual(counts(), { same: 1, other: 0, missing: 0, extra: 0, resealed: 0 }); assert.equal(state("trust"), "1"); assert.equal(state("lease"), "");
  await pg.query("update profiles set phone=$1,email=$2 where id=$3", [NEW, MAIL, CLIENT]); await copy(); assert.deepEqual(await phoneOf(), { phone: NEW, email: MAIL });
  // Without a whole number in the account or the request, the WhatsApp of their business, as the route does.
  await pg.query("update projects set client_id=$1,client_phone_snapshot='1'", [BOTH]); await pg.query("update professionals set whatsapp='88887777' where profile_id=$1", [BOTH]); await copy(); assert.equal((await phoneOf()).phone, "88887777");
  await pg.query("delete from projects"); await copy(); assert.equal(await phoneOf(), null); assert.equal(await waiting(), 0);
  const asked = s.asked.length; await copy(); assert.deepEqual(s.asked.slice(asked), ["contact_copy_take"], "a quiet minute is one question"); await app.runContactCopy(env, true, Date.now, rpc); assert.equal(s.asked.length, asked + 1, "a rested one, none");
});

test("a change that arrives while it is being copied stays pending, and a run that lost its turn writes nothing", async () => {
  mode("compare"); let once = true;
  await copy(Date.now(), async (name, args) => { const a = await rpc(name, args); if (once) { once = false; await pg.query("update profiles set phone=$1 where id=$2", [NEW, CLIENT]); } return a; });
  assert.equal((await phoneOf()).phone, NEW); assert.equal(await waiting(), 0);
  await pg.query("update profiles set phone=$1 where id=$2", ["88886666", CLIENT]);
  const said = await loud(() => copy(Date.now(), async (name, args) => { const a = await rpc(name, args); set("lease", "9999999999999:otro"); return a; }));
  assert.deepEqual(said, ["[contact] copy lease"]); assert.equal((await phoneOf()).phone, NEW); assert.equal(await waiting(), 1, "it is not lost"); assert.equal(state("lease"), "9999999999999:otro");
  await copy(); assert.equal((await phoneOf()).phone, NEW, "one at a time"); set("lease", ""); await copy(); assert.equal((await phoneOf()).phone, "88886666");
});

test("the comparison sees what is different, missing or left over, leaves it as in Supabase, and until it is clean again nobody reads the copy", async () => {
  const all3 = [11, 12, 13].map(uid); for (const id of all3) await pg.query("insert into projects(id,status,client_id,client_phone_snapshot,allow_direct_contact) values($1,'open',$2,$3,true)", [id, CLIENT, PHONE]);
  const t = Date.now(); await copy(t); set("fresh", 9e12); assert.equal(counts().same, 4);
  const x = await app.seal(app.keysOf(env.CONTACT_KEYS), "request", all3[0], CLIENT, { phone: NEW, email: null }), sql = env.CONTACTO_D1.sql;
  sql.prepare("update contacts set sealed=? where item=?").run(x.sealed, all3[0]); sql.prepare("delete from contacts where item=?").run(all3[1]); sql.prepare("insert into contacts values('request',?,?,'uno','x.y',1)").run(uid(99), CLIENT2);
  await copy(t + hour); assert.equal(counts().other, 0, "with `on`, once a day"); await copy(t + 25 * hour); assert.deepEqual(counts(), { same: 2, other: 1, missing: 1, extra: 1, resealed: 0 }); assert.equal(state("trust"), "0"); assert.equal((await phoneOf(all3[0])).phone, PHONE); assert.equal(all("select * from contacts").length, 4);
  set("fresh", 9e12); assert.equal(await app.readRequestContact(env, as(PRO), REQ), null); await copy(t + 26 * hour); assert.equal(counts().same, 4); set("fresh", 9e12); assert.equal((await app.readRequestContact(env, as(PRO), REQ)).given, true);
});

test("many requests: the first copy and the comparison go by pages, and end complete", async () => {
  await pg.query("insert into projects(id,status,client_id,client_phone_snapshot) select ('00000000-0000-4000-9000-'||lpad(i::text,12,'0'))::uuid,'open',$1,(80000000+i)::text from generate_series(1,450) i", [CLIENT]);
  mode("compare"); await copy(); assert.deepEqual(counts(), { same: 451, other: 0, missing: 0, extra: 0, resealed: 0 }); assert.equal((await phoneOf("00000000-0000-4000-9000-000000000450")).phone, "80000450");
});

test("a new key seals everything again, and the old one can be taken away", async () => {
  const t = Date.now(); await copy(t); env.CONTACT_KEYS = `uno:${key(1)} dos:${key(2)}`; await copy(t + 25 * hour); assert.equal(counts().resealed, 1); assert.deepEqual(all("select distinct key_name from contacts"), [{ key_name: "dos" }]);
  env.CONTACT_KEYS = `dos:${key(2)}`; await copy(t + 50 * hour); assert.equal(counts().resealed, 0); assert.equal((await phoneOf()).phone, PHONE);
  // Lost: Supabase still has everything, and the copy is made again.
  env.CONTACT_KEYS = `tres:${key(3)}`; await copy(t + 75 * hour); assert.equal(counts().other, 1); assert.equal((await phoneOf()).phone, PHONE);
});

test("an account that leaves takes its copy, also with it off, and the next minute does not bring it back", async () => {
  await copy(); mode("off"); await app.forgetPerson(env, CLIENT); mode("on"); await pg.query("update projects set client_phone_snapshot=$1", [NEW]); await copy(); assert.equal(all("select * from contacts").length, 0);
  const process = read("src/lib/account-deletion/process.ts"); assert.ok(process.indexOf("await forgetPerson(await contactEnv(), request.user_id)") > 0 && process.indexOf("forgetPerson(await") < process.indexOf('rpc("finalize_account_deletion"'), "before the account goes, and if it fails the deletion is tried again");
});

test("the route gives the same with the base on and off, to each kind of account; only on, it is noted, and Supabase is not asked for the phone", async () => {
  await copy(); set("fresh", 9e12); await request({ call: true }); const DISABLED = uid(7), GONE = uid(8);
  await pg.query("insert into profiles(id,full_name,is_disabled) values($1,'Nombre',true)", [DISABLED]); await pg.query("insert into professionals values($1,$2,'Negocio',null,false)", [card(7), DISABLED]);
  let given = 0;
  for (const state of [{}, { direct: false }, { mode: "proposals" }, { mode: "proposals", chosen: card(3), status: "in_progress" }, { mode: "proposals", chosen: card(4), status: "in_progress" }, { status: "completed" }, { status: "cancelled", call: true }, { call: true }])
    for (const who of [null, CLIENT, CLIENT2, PRO, PRO2, BANNED, DISABLED, GONE]) for (const channel of [undefined, "llamada"]) {
      await request(state); globalThis.__env = undefined; const off = await tap(who, REQ, channel), n = all("select * from contact_reads").length; globalThis.__env = env; const on = await tap(who, REQ, channel), at = JSON.stringify([state, who, channel]);
      assert.deepEqual(on, off, at); assert.equal(all("select * from contact_reads").length - n, on.status === 200 ? 1 : 0, at);
      if (on.status === 200) { given++; assert.ok(who === PRO || who === PRO2, at); } else assert.ok(!/8888|506/.test(on.text), at);
    }
  assert.equal(given, 8);
  // One question less than before in both; with the phone in the business, two.
  await request({}); for (const e of [undefined, env]) { globalThis.__env = e; s.asked.length = 0; await tap(PRO); assert.deepEqual(s.asked, ["db:professionals", "db:projects", "db:profiles"]); }
  // That it comes from the copy: with another number there, that one goes out.
  await request({}); const x = await app.seal(app.keysOf(env.CONTACT_KEYS), "request", REQ, CLIENT, { phone: NEW, email: null }); env.CONTACTO_D1.sql.prepare("update contacts set sealed=?").run(x.sealed); assert.match((await tap(PRO)).body.href, /50688889999/);
  // The phone of the account was taken away: as soon as the copy is old, or while it only compares, Supabase answers.
  set("fresh", Date.now() - 6 * 60_000); assert.match((await tap(PRO)).body.href, /50688880001/); set("fresh", 9e12); mode("compare"); assert.match((await tap(PRO)).body.href, /50688880001/);
});

test("the client closed their account: nobody new receives the phone, whoever was chosen goes on, and open again it is as before; not one question more", async () => {
  await copy(); set("fresh", 9e12); const shut = (v) => pg.query("update profiles set is_disabled=$1 where id=$2", [v, CLIENT]);
  for (const e of [undefined, env]) {
    await request({}); globalThis.__env = e; const before = await tap(PRO); assert.equal(before.status, 200); await shut(true); const n = all("select * from contact_reads").length;
    for (const who of [PRO, PRO2]) { s.asked.length = 0; const r = await tap(who); assert.equal(r.status, 404); assert.doesNotMatch(r.text, /8888|506/); assert.ok(s.asked.length <= 2); } assert.equal(all("select * from contact_reads").length, n);
    await request({ mode: "proposals", chosen: card(3), status: "in_progress" }); assert.equal((await tap(PRO)).status, 200); assert.equal((await tap(PRO2)).status, 403);
    await shut(false); await request({}); assert.deepEqual(await tap(PRO), before);
  }
});

test("without the database, without its key or with Supabase refusing the copy, the route answers as always, and nothing that is written down says a contact", async () => {
  await copy(); set("fresh", 9e12); const right = (await (globalThis.__env = undefined, tap(PRO))).text;
  const said = await loud(async () => {
    for (const bad of [{ ...env, CONTACT_KEYS: undefined }, { ...env, CONTACT_KEYS: `otra:${key(9)}` }, { CONTACT_KEYS: env.CONTACT_KEYS }]) { globalThis.__env = bad; assert.equal((await tap(PRO)).text, right); }
    globalThis.__env = env; env.CONTACTO_D1.down = true; assert.equal((await tap(PRO)).text, right); await copy(); env.CONTACTO_D1.down = false;
    env.CONTACTO_D1.sql.prepare("update contacts set sealed=?").run(`${Buffer.alloc(12).toString("base64")}.${Buffer.from(PHONE.repeat(4)).toString("base64")}`); assert.equal((await tap(PRO)).text, right);
    await copy(Date.now(), async () => { throw new Error(`Unexpected token ${PHONE}`); }); await copy(Date.now(), async () => ({ message: PHONE })); await copy(Date.now(), async () => { throw new Error("contact_copy_take 500"); }); env.CONTACT_KEYS = "mal"; await copy();
  });
  assert.ok(said.length >= 6, said.join("|")); assert.ok(said.every((l) => l.startsWith("[contact] ")) && !/8888|Unexpected|example/.test(said.join("|")), said.join("|")); assert.ok(said.includes("[contact] copy contact_copy_take 500") && said.includes("[contact] copy no key"));
});

test("only the service may ask Supabase for the copy, and what waits there says no contact; publishing does not fail because of it", async () => {
  for (const f of ["contact_copy_take(jsonb,int)", "contact_copy_page(uuid,int)", "contact_copy_rows(uuid[])", "contact_copy_note()", "contact_copy_note_business()"]) {
    const { rows: [r] } = await pg.query("select has_function_privilege('anon',$1,'execute') a,has_function_privilege('authenticated',$1,'execute') b,has_function_privilege('service_role',$1,'execute') c,(select proconfig::text from pg_proc where oid=$1::regprocedure) d", [f]);
    assert.deepEqual([r.a, r.b, r.c, /search_path=public, ?pg_temp/.test(r.d)], [false, false, /take|page/.test(f), true], f);
  }
  const { rows: [t] } = await pg.query("select has_table_privilege('anon','contact_copy_pending','select') a,has_table_privilege('authenticated','contact_copy_pending','insert') b,(select array_agg(attname::text order by attnum) from pg_attribute where attrelid='contact_copy_pending'::regclass and attnum>0) c"); assert.deepEqual(t, { a: false, b: false, c: ["request_id", "v"] });
  // Whoever publishes has no permission on that table, and it still notes.
  await pg.exec("grant select,insert,update on projects to authenticated;truncate contact_copy_pending;set role authenticated"); try { await pg.query("insert into projects(id,client_id) values($1,$2)", [uid(20), CLIENT]); await assert.rejects(pg.query("select contact_copy_take('[]',1)"), /permission denied/); } finally { await pg.exec("reset role"); } assert.equal(await waiting(), 1);
  await pg.query("update projects set title='otro'"); assert.equal(await waiting(), 1, "only the contact counts");
});

test("931 can be undone and applied again, and then everything is pending", async () => {
  await copy(); await pg.exec(read("docs/infra/rollback/931_contact_copies.sql")); await pg.query("update profiles set phone=$1 where id=$2", [NEW, CLIENT]);
  await pg.exec(migration(931)); assert.equal(await waiting(), 1); await copy(); assert.equal((await phoneOf()).phone, NEW);
});

test("publishing and deleting go through the door: the contact is there at once, and with the base down or off the request is published all the same", async () => {
  const pubs = await bundler({
    "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env??{},ctx:{waitUntil(){}}});", "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__fake;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__fake;",
    "@/lib/supabase/get-user": "export const knownPerson=async()=>({id:globalThis.__who}),safeGetUser=async()=>({id:globalThis.__who,email:'persona@example.com',user_metadata:{}});",
    "@/lib/audit/user-action": "export const auditUserAction=async()=>{};", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>{};", "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;",
    "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};", "@/lib/projects/project-recipients-server": "export const projectRecipients=async()=>[];",
  })("export {POST,DELETE} from './src/app/api/projects/route';");
  const { NextRequest } = await import("next/server.js"), profile = { id: CLIENT, full_name: "Ana Mora Ruiz", email: MAIL, phone: PHONE, role: "client", cedula: "109990999", client_identity_status: "verified", is_disabled: false }, rows = [];
  // Only what these two routes touch. What reaches `projects` is what Supabase would keep.
  const from = (table) => { let one = null; const q = new Proxy({}, { get: (_, k) => k === "then" ? (ok, no) => Promise.resolve(answer()).then(ok, no) : (...a) => { if (k === "insert" && table === "projects") { one = { id: uid(30 + rows.length), ...a[0] }; rows.push(one); } if (k === "delete" && table === "projects") rows.length = 0; return q; } });
    const answer = () => ({ data: table === "projects" ? one ?? (rows[0] ? { ...rows[0], status: "cancelled" } : null) : table === "profiles" ? profile : null, error: null }); return q; };
  globalThis.__fake = { from, rpc: async () => ({ data: null, error: null }), auth: { admin: {} } }; globalThis.__who = CLIENT; globalThis.__env = env; mode("compare");
  const publish = async () => { const r = await pubs.POST(new NextRequest("https://x/api/projects", { method: "POST", body: JSON.stringify({ categoryId: "plomeria", description: "Una fuga en la cocina", phone: "8888-0001" }) })), body = await r.json(); return { status: r.status, body, text: JSON.stringify(body) }; };
  const a = await publish(); assert.equal(a.status, 200, a.text); assert.ok(!a.text.includes("8888") && !a.text.includes(MAIL)); assert.deepEqual(await phoneOf(a.body.id), { phone: PHONE, email: MAIL }); assert.equal(rows[0].client_phone_snapshot, "88880001", "and in Supabase, as always");
  const gone = await pubs.DELETE(new NextRequest(`https://x/api/projects?id=${a.body.id}`, { method: "DELETE" })); assert.equal(gone.status, 200); assert.equal(await phoneOf(a.body.id), null);
  env.CONTACTO_D1.down = true; const said = await loud(async () => { const b = await publish(); assert.equal(b.status, 200, b.text); assert.equal((await pubs.DELETE(new NextRequest(`https://x/api/projects?id=${b.body.id}`, { method: "DELETE" }))).status, 200); }); env.CONTACTO_D1.down = false;
  assert.deepEqual(said, ["[contact] save Error", "[contact] forget Error"]); mode("off"); assert.equal((await publish()).status, 200); assert.equal(all("select * from contacts").length, 0);
});

test("only src/lib/contact opens the base, only the main Worker has it, and only in test, with its real id", () => {
  const files = execFileSync("grep", ["-rlE", "CONTACTO_D1|CONTACT_KEYS|lib/contact/(door|seal|copy|first|minute|after)", "src", "scripts", "wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc", "cloudflare-worker.js", "cloudflare-worker-pro.js", "cloudflare-worker-aux.js", ".github"], { encoding: "utf8" }).trim().split("\n");
  // verify-professional-profile-queries.mjs puts a stand-in in place of the door: it opens nothing.
  // datos/trabajador is the engine of the data door: its own Worker opens this base there, never the site (tests/datos/puerta.test.mjs).
  // cloudflare/data-engine.mjs gives that Worker its base and its keys when it is deployed, only to test (tests/ci/motor-de-datos-en-el-flujo.test.mjs).
  // admin/salud only counts how many were put aside.
  // email/baja keeps an unsubscription that Supabase did not get, as email/outbox does with an e-mail (correo-do.md, section 8).
  assert.deepEqual(files.sort(), ["cloudflare-worker.js", "scripts/cambio/escrituras.json", "scripts/cloudflare/contact-d1-binding.mjs", "scripts/cloudflare/data-engine.mjs", "scripts/verify-professional-profile-queries.mjs", "src/app/api/admin/pending-counts/route.ts", "src/app/api/admin/salud/route.ts", "src/app/api/contact/project-lead/route.ts", "src/app/api/contact/whatsapp-link/route.ts", "src/app/api/email/baja/route.ts", "src/app/api/internal/push/drain/route.ts", "src/app/api/jobs/posts/route.ts", "src/app/api/negocio/crear/codigo/route.ts", "src/app/api/negocio/crear/verificar/route.ts", "src/app/api/offers/route.ts", "src/app/api/projects/route.ts", "src/app/api/quotes/route.ts", "src/app/api/support/route.ts", "src/lib/account-deletion/process.ts", "src/lib/contact/copy.ts", "src/lib/contact/door.ts", "src/lib/contact/first.ts", "src/lib/contact/minute.ts", "src/lib/contact/seal.ts", "src/lib/datos/trabajador.ts",
    "src/lib/directory/anuncio-primero.ts", "src/lib/directory/equipo-primero.ts", "src/lib/directory/facts-write.ts", "src/lib/directory/negocio-primero.ts", "src/lib/directory/reclamo-primero.ts", "src/lib/directory/resena-sin-cuenta.ts", "src/lib/directory/reserva-primero.ts", "src/lib/email/outbox.ts", "src/lib/jobs/contacto-postulantes.ts", "src/lib/marketplace/publication-contact-server.ts", "src/lib/queries/contact-for-session.ts", "src/lib/support/soporte-primero.ts"]);
  assert.deepEqual(read(".github/workflows/cloudflare-compatibility.yml").match(/contact-d1-binding\.mjs [\w.]+/g), ["contact-d1-binding.mjs wrangler.jsonc"]);
  const dir = mkdtempSync(join(tmpdir(), "contacto-")), bind = (env, name = "wrangler.jsonc") => { const f = join(dir, name); writeFileSync(f, '{"vars": {"A": "1"}}'); const r = spawnSync(process.execPath, ["scripts/cloudflare/contact-d1-binding.mjs", f], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" }); return { status: r.status, text: readFileSync(f, "utf8"), said: r.stderr }; };
  const on = { D1_SWITCHES: "COMPARE_D1_SYNC=1 CONTACT_D1=1", EFFECTIVE_TARGET_ENVIRONMENT: "test" }, id = /"database_id": "([^"]+)"/.exec(read("cloudflare/d1/contacto/wrangler.jsonc"))[1];
  for (const env of [{}, { ...on, D1_SWITCHES: "CONTACT_D1=0" }, { ...on, D1_SWITCHES: "X_CONTACT_D1=1" }]) assert.deepEqual([bind(env).status, bind(env).text], [0, '{"vars": {"A": "1"}}']);
  assert.match(bind({ ...on, EFFECTIVE_TARGET_ENVIRONMENT: "production" }).said, /only test/); assert.match(bind(on, "wrangler.aux.jsonc").said, /only the main Worker/);
  if (id.startsWith("00000000-")) assert.match(bind(on).said, /its id is not in/); else assert.deepEqual(JSON.parse(bind(on).text).d1_databases, [{ binding: "CONTACTO_D1", database_name: "contratacr-contacto-test", database_id: id }]);
});
