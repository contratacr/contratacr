// Run: node --test tests/direct-chat/contacto-d1.test.mjs
// The trial of a database only for contact details (docs/infra/datos-de-contacto.md): the real door and the real route of today on an in-memory Postgres, and its D1 on SQLite.
// Contracts: another account gets nothing, whichever its type; the database alone says nothing; nothing is given without a note; what is deleted does not come back; off, Supabase answers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { bundler, client, d1, read, uid } from "./_d1-primero.mjs";

const CLIENT = uid(1), CLIENT2 = uid(2), PRO = uid(3), PRO2 = uid(4), BANNED = uid(5), BOTH = uid(6), REQ = uid(10), PHONE = "88880001", MAIL = "persona@example.com", card = (n) => uid(100 + n);
const key = (n) => Buffer.alloc(32, n).toString("base64"), SQL = "cloudflare/d1/contacto/migrations/0001_contact.sql";
const app = await bundler({
  "@/lib/supabase/get-user": "export const knownPerson=async()=>globalThis.__who?{id:globalThis.__who}:null;", "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>null;",
})("export * from './src/lib/contact/door';export {seal,open,keysOf} from './src/lib/contact/seal';export {POST} from './src/app/api/contact/project-lead/route';");
const pg = new PGlite();
await pg.exec(`create table profiles(id uuid primary key,full_name text,phone text,is_disabled boolean not null default false);create table professionals(id uuid primary key,profile_id uuid,business_name text,whatsapp text,is_banned boolean);
 create table projects(id uuid primary key,title text,status text,client_id uuid,created_at timestamptz default now(),client_phone_snapshot text,allow_direct_contact boolean,allow_phone_contact boolean,contact_mode text,accepted_professional_id uuid);`);
let env, s;
const as = (id, more = {}) => ({ user: { id }, disabled: false, missing: false, enrolled: false, level: "aal1", ...more });
const all = (sql) => env.CONTACTO_D1.sql.prepare(sql).all().map((r) => ({ ...r })), mode = (v) => env.CONTACTO_D1.sql.exec(`update contact_state set v='${v}' where k='mode'`);
const request = (o) => pg.query("update projects set status=$1,allow_direct_contact=$2,contact_mode=$3,accepted_professional_id=$4,allow_phone_contact=$5", [o.status ?? "open", o.direct ?? true, o.mode ?? null, o.chosen ?? null, o.call ?? false]);
const save = (who = as(CLIENT), id = REQ) => app.saveRequestContact(env, who, id, { phone: PHONE, email: MAIL });
beforeEach(async () => {
  await pg.exec("truncate profiles,professionals,projects"); s = { pg, asked: [], down: false }; globalThis.__db = client(s, "db", "none");
  for (const id of [CLIENT, CLIENT2, PRO, PRO2, BANNED, BOTH]) await pg.query("insert into profiles(id,full_name) values($1,'Nombre')", [id]);
  for (const [n, id, banned] of [[3, PRO, false], [4, PRO2, false], [5, BANNED, true], [6, BOTH, false]]) await pg.query("insert into professionals values($1,$2,'Negocio',null,$3)", [card(n), id, banned]);
  await pg.query("insert into projects(id,title,status,client_id,client_phone_snapshot,allow_direct_contact) values($1,'x','open',$2,$3,true)", [REQ, CLIENT, PHONE]);
  const db = d1([]); db.sql.exec(read(SQL)); env = { CONTACTO_D1: db, CONTACT_KEYS: `uno:${key(1)}` }; mode("on");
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
  await app.tidyReads(env, 1500 + 180 * 86_400_000); assert.equal(all("select * from contact_reads").length, 1);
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

test("there is one door, and nothing goes through it yet", () => {
  const files = execFileSync("grep", ["-rlE", "CONTACTO_D1|CONTACT_KEYS|lib/contact/(door|seal)", "src", "scripts", "workers", "wrangler.jsonc", "cloudflare-worker.js", ".github"].filter((f) => f.startsWith("-") || /\|/.test(f) || existsFor(f)), { encoding: "utf8" }).trim().split("\n");
  assert.deepEqual(files.sort(), ["src/lib/contact/door.ts", "src/lib/contact/seal.ts"]);
});
function existsFor(f) { try { readFileSync(f); return true; } catch (e) { return e.code === "EISDIR"; } }
