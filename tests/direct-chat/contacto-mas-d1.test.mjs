// Run: node --test tests/direct-chat/contacto-mas-d1.test.mjs
// The encrypted base of contacts (docs/infra/datos-de-contacto.md) for jobs and promotions, accounts and professional profiles: the real door, copy and routes, and 931 and 932 on an
// in-memory Postgres, with its D1 on SQLite. Contracts: who receives each number does not change; on and off give the same; each kind is switched alone; what is private is noted.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server.js";
import { bundler, client, d1, migration, read, uid } from "./_d1-primero.mjs";

const CLIENT = uid(1), BOSS = uid(2), PRO = uid(3), PRO2 = uid(4), BANNED = uid(5), DISABLED = uid(7), GONE = uid(8), card = (n) => uid(100 + n), EMPLOYER = uid(200);
const JOB = uid(301), JOB2 = uid(302), CLIENT_JOB = uid(303), BARE = uid(304), OFFER = uid(401), OFFER2 = uid(402), PROPOSAL = uid(501), REQ = uid(601), ORPHAN = uid(109);
const KINDS = ["job", "offer", "account", "professional"], key = (n) => Buffer.alloc(32, n).toString("base64"), hour = 3_600_000;
const app = await bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env??{},ctx:{waitUntil(){}}});", "next/cache": "export const revalidatePath=()=>{},revalidateTag=()=>{},unstable_cache=(f)=>f;",
  "@/lib/supabase/get-user": "export const knownPerson=async()=>globalThis.__who?{id:globalThis.__who}:null;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__db;",
  "@/lib/session/gateway": "export const readingPerson=async()=>globalThis.__who?{id:globalThis.__who}:null,knownPerson=readingPerson,livePerson=readingPerson,knownSession=async()=>null,liveSession=knownSession,liveSessionOf=knownSession;", "@/lib/audit/user-action": "export const auditUserAction=async()=>{};",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null,recordServiceContact=async()=>null;", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>null;",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};", "@/lib/notifications/aviso-de-promocion": "export const avisarPromocionNueva=async()=>{};",
  "@/lib/contact/seguimientos-escritura": "export const contactosMandanEnD1=()=>false,registrarContacto=async()=>({id:null,error:null});",
})("export * from './src/lib/contact/door';export {seal,open,keysOf} from './src/lib/contact/seal';export {runContactCopy} from './src/lib/contact/copy';export {POST as link} from './src/app/api/contact/whatsapp-link/route';export {GET as reveal} from './src/app/api/contact/reveal/route';export {POST as lead} from './src/app/api/contact/project-lead/route';export * as jobs from './src/app/api/jobs/posts/route';export * as offers from './src/app/api/offers/route';export {contactosDePostulantes} from './src/lib/jobs/contacto-postulantes';export {contactForSession} from './src/lib/queries/contact-for-session';export {publicationContacts} from './src/lib/marketplace/publication-contact-server';");

const pg = new PGlite();
await pg.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,full_name text,phone text,email text,is_disabled boolean not null default false,avatar_url text);
 create table professionals(id uuid primary key,profile_id uuid,business_name text,whatsapp text,call_phone text,contact_email text,is_banned boolean default false,allow_phone_call boolean);
 create table employer_profiles(id uuid primary key default gen_random_uuid(),profile_id uuid not null unique,display_name text,whatsapp text,location_label text);
 create table projects(id uuid primary key,title text,status text,client_id uuid,created_at timestamptz default now(),client_phone_snapshot text,client_email_snapshot text,accepted_professional_id uuid);
 create table proposals(id uuid primary key,status text,professional_id uuid,project_id uuid);
 create table job_posts(id uuid primary key default gen_random_uuid(),employer_id uuid,employer_profile_id uuid,service_category_id text,duration_label text,experience_level text,title text,description text,responsibilities text[],requirements text[],benefits text[],employment_type text,
  workplace_type text,provincia_id text,canton_id text,location_label text,salary_min int,salary_max int,salary_period text,currency text,show_salary boolean,openings int,application_deadline date,status text,created_at timestamptz default '2026-01-01',updated_at timestamptz default '2026-01-01',screening_questions jsonb,approved_at timestamptz,review_note text,contact_whatsapp text);
 create table job_applications(id uuid primary key,job_id uuid,applicant_id uuid,status text,created_at timestamptz,cover_letter text,note text,answers jsonb,cv_source text,letter_source text,conversation_id uuid,cv_file_path text,letter_file_path text);
 create table professional_offers(id uuid primary key default gen_random_uuid(),professional_id uuid,service_category_id text,title text,description text,offer_type text,service_label text,image_urls text[],price_now int,price_before int,currency text,price_unit text,location_label text,valid_until date,quantity_available int,status text,created_at timestamptz default '2026-01-01',updated_at timestamptz default '2026-01-01',contact_whatsapp text);`);
await pg.exec(migration(931)); await pg.exec(migration(932));

// The rows inside rows that these routes ask for, as PostgREST gives them.
const ONE = { proposals: { professionals: "professional_id", projects: "project_id" }, projects: { profiles: "client_id" }, professionals: { profiles: "profile_id" }, employer_profiles: { profiles: "profile_id" }, job_posts: { professionals: "employer_id", employer_profiles: "employer_profile_id" }, professional_offers: { professionals: "professional_id" }, job_applications: { profiles: "applicant_id" } };
const split = (cols) => { const out = []; let depth = 0, at = ""; for (const c of cols) { if (c === "(") depth++; if (c === ")") depth--; if (c === "," && !depth) { out.push(at); at = ""; } else at += c; } return [...out, at].map((x) => x.trim()).filter(Boolean); };
const object = (table, a, cols) => `jsonb_build_object(${split(cols).map((c) => {
  const m = /^(?:\w+:)?(\w+)(?:![\w]+)*\s*\(([\s\S]*)\)$/.exec(c), b = `${a}x`; if (!m) return `'${c}',${a}.${c}`;
  const child = m[1] === "client_id" ? "profiles" : m[1];
  return ONE[table]?.[child] ? `'${child}',(select ${object(child, b, m[2])} from ${child} ${b} where ${b}.id=${a}.${ONE[table][child]})` : `'${child}',(select coalesce(jsonb_agg(${object(child, b, m[2])} order by ${b}.id),'[]') from ${child} ${b} where ${b}.job_id=${a}.id)`;
}).join(",")})`;
const base = (s) => { const plain = client(s, "db", "none"); return { ...plain,
  // The employer profile of the person in session (775).
  rpc: (name, args) => name !== "my_employer_profile" ? plain.rpc(name, args) : { maybeSingle: async () => { if (s.down) return { data: null, error: { message: "down" } }; const { rows } = await s.pg.query("select id,display_name,whatsapp from employer_profiles where profile_id=$1", [globalThis.__who]); return { data: rows[0] ?? null, error: null }; } },
  from: (table) => {
  const q = plain.from(table), select = q.select; let writes = false;
  for (const k of ["insert", "update", "delete"]) { const f = q[k]; q[k] = (...a) => { writes = true; return f(...a); }; }
  // A write that asks for one row gives that row.
  const run = q.run, one = q.maybeSingle; let single = false; q.maybeSingle = () => { single = true; return one(); }; q.run = async () => { const r = await run(); return single && writes && Array.isArray(r.data) ? { ...r, data: r.data[0] ?? null } : r; };
  q.select = (cols = "*", o) => {
    if (writes || cols === "*" || o) { if (writes && /status/.test(cols)) return select("id,status", o); return select(cols, o); }
    const where = [], args = []; let one = false, max = "", order = ""; const add = (c, op, v) => { args.push(v); where.push(`t.${c}${op}$${args.length}`); return me; };
    const me = { eq: (c, v) => add(c, "=", v), neq: (c, v) => add(c, "<>", v), in: (c, v) => { args.push(v); where.push(`t.${c}::text=any($${args.length}::text[])`); return me; }, not: (c) => { where.push(`t.${c} is not null`); return me; }, order: (c) => { order = ` order by t.${c},t.id`; return me; }, limit: (n) => { max = ` limit ${n}`; return me; }, range: () => me, maybeSingle: () => { one = true; return me; },
      then: async (ok, no) => { try { s.asked.push(`db:${table}`); if (s.down) return ok({ data: null, error: { message: "down" } }); const { rows } = await s.pg.query(`select ${object(table, "t", cols)} j from ${table} t${where.length ? ` where ${where.join(" and ")}` : ""}${order}${max}`, args); return ok({ data: one ? rows[0]?.j ?? null : rows.map((r) => r.j), error: null }); } catch (e) { return e.code ? ok({ data: null, error: { code: e.code, message: e.message } }) : no(e); } } };
    return me;
  };
  return q;
} }; };

let env, s;
const sql = () => env.CONTACTO_D1.sql, all = (q) => sql().prepare(q).all().map((r) => ({ ...r })), set = (k, v) => sql().prepare("update contact_state set v=? where k=?").run(String(v), k), state = (k) => sql().prepare("select v from contact_state where k=?").get(k).v;
const modes = (v, kinds = KINDS) => { for (const k of kinds) set(`mode:${k}`, v); }, rpc = (name, args) => globalThis.__db.rpc(name, args).then((r) => { if (r.error) throw new Error(`${name} 500`); return r.data; }), copy = (at = Date.now(), ask = rpc) => app.runContactCopy(env, false, () => at, ask);
const ready = async () => { modes("compare"); await copy(); modes("on"); for (const k of KINDS) { assert.equal(state(`trust:${k}`), "1", k); set(`fresh:${k}`, 9e12); } };
const kept = async (kind, id) => { const k = sql().prepare("select * from contacts where kind=? and item=?").get(kind, id); return k ? app.open(app.keysOf(env.CONTACT_KEYS), kind, id, k.owner, k.key_name, k.sealed) : null; };
const replace = async (kind, id, owner, contact) => { const x = await app.seal(app.keysOf(env.CONTACT_KEYS), kind, id, owner, contact); sql().prepare("update contacts set sealed=? where kind=? and item=?").run(x.sealed, kind, id); };
const waiting = async () => (await pg.query("select kind,count(*)::int n from contact_copy_marks group by kind order by kind")).rows;
const loud = async (work) => { const said = [], { error, warn, log } = console; console.error = console.warn = console.log = (...a) => said.push(a.map(String).join(" ")); try { await work(); } finally { Object.assign(console, { error, warn, log }); } return said; };
const answer = async (p) => { const r = await p; const text = await r.text(); return { status: r.status, text, body: JSON.parse(text) }; };
const tap = (who, body) => { globalThis.__who = who; return answer(app.link(new NextRequest("https://x/api/contact/whatsapp-link", { method: "POST", body: JSON.stringify(body) }))); };
const mine = (who, what) => { globalThis.__who = who; return answer(app[what].GET(new NextRequest(`https://x/api/${what}?mine=1`))); };
const both = async (work) => { globalThis.__env = undefined; const off = await work(); s.asked.length = 0; await work(); const before = [...s.asked]; globalThis.__env = env; s.asked.length = 0; const on = await work(); return { off, on, before, after: [...s.asked] }; };
const EVERYBODY = [null, CLIENT, BOSS, PRO, PRO2, BANNED, DISABLED, GONE];

beforeEach(async () => {
  await pg.exec("truncate profiles,professionals,employer_profiles,projects,proposals,job_posts,job_applications,professional_offers"); await pg.exec("truncate contact_copy_pending,contact_copy_marks");
  globalThis.__env = undefined; s = { pg, asked: [], down: false }; globalThis.__db = base(s);
  for (const [id, n, off] of [[CLIENT, 1], [BOSS, 2], [PRO, 3], [PRO2, 4], [BANNED, 5], [DISABLED, 7, true]]) await pg.query("insert into profiles(id,full_name,phone,email,is_disabled) values($1,'Nombre',$2,$3,$4)", [id, `7000000${n}`, `p${n}@example.com`, !!off]);
  for (const [n, id, banned] of [[3, PRO, false], [4, PRO2, false], [5, BANNED, true], [7, DISABLED, false]]) await pg.query("insert into professionals(id,profile_id,business_name,whatsapp,call_phone,contact_email,is_banned) values($1,$2,'Negocio',$3,$4,$5,$6)", [card(n), id, `6000000${n}`, n === 3 ? "61000003" : n === 4 ? "" : null, n === 3 ? "negocio@example.com" : null, banned]);
  await pg.query("insert into professionals(id,business_name,whatsapp) values($1,'Sin cuenta','60000099')", [ORPHAN]);
  await pg.query("insert into employer_profiles(id,profile_id,display_name,whatsapp) values($1,$2,'Empresa','62000002')", [EMPLOYER, BOSS]);
  for (const [id, pro, employer, number, status] of [[JOB, card(3), null, "50000001", "published"], [JOB2, card(4), null, "50000002", "closed"], [CLIENT_JOB, null, EMPLOYER, "50000003", "published"], [BARE, card(3), null, null, "published"]]) await pg.query("insert into job_posts(id,employer_id,employer_profile_id,contact_whatsapp,status,title) values($1,$2,$3,$4,$5,'Puesto')", [id, pro, employer, number, status]);
  for (const [id, pro, number, type] of [[OFFER, card(3), "50000011", "service_offer"], [OFFER2, card(4), "50000012", "product"]]) await pg.query("insert into professional_offers(id,professional_id,contact_whatsapp,offer_type,status,title,price_now) values($1,$2,$3,$4,'published','Promo',5)", [id, pro, number, type]);
  await pg.query("insert into projects(id,title,status,client_id,accepted_professional_id) values($1,'Fuga','in_progress',$2,$3)", [REQ, CLIENT, card(3)]); await pg.query("insert into proposals values($1,'accepted',$2,$3)", [PROPOSAL, card(3), REQ]);
  for (const [n, job, who, status] of [[701, CLIENT_JOB, PRO, "submitted"], [702, CLIENT_JOB, CLIENT, "withdrawn"], [703, JOB, PRO2, "submitted"]]) await pg.query("insert into job_applications(id,job_id,applicant_id,status) values($1,$2,$3,$4)", [uid(n), job, who, status]);
  const db = d1([]); for (const f of ["0001_contact", "0002_more_kinds"]) db.sql.exec(read(`cloudflare/d1/contacto/migrations/${f}.sql`)); env = { CONTACTO_D1: db, CONTACT_KEYS: `uno:${key(1)}` };
});

test("0002 keeps what was there and leaves the new kinds off, each with its own switch", () => {
  const db = d1([]); db.sql.exec(read("cloudflare/d1/contacto/migrations/0001_contact.sql")); db.sql.exec("insert into contacts values('request','a','b','uno','x.y',1);update contact_state set v='on' where k='mode'"); db.sql.exec(read("cloudflare/d1/contacto/migrations/0002_more_kinds.sql"));
  assert.deepEqual({ ...db.sql.prepare("select * from contacts").get() }, { kind: "request", item: "a", owner: "b", key_name: "uno", sealed: "x.y", at: 1 });
  assert.deepEqual(db.sql.prepare("select k,v from contact_state where k like 'mode%' order by k").all().map((r) => `${r.k}=${r.v}`), ["mode=on", "mode:account=off", "mode:job=off", "mode:offer=off", "mode:professional=off"]);
  assert.throws(() => db.sql.exec("insert into contacts values('otro','a','b','uno','x.y',1)"), /CHECK/); assert.equal(db.sql.prepare("select count(*) n from sqlite_master where name='contacts_owner'").get().n, 1);
});

test("everything arrives sealed and compares equal; a change and a deletion, in the next minute; what has no owner stays in Supabase", async () => {
  await pg.exec("insert into contact_copy_marks(kind,item) select 'professional',id from professionals on conflict do nothing"); modes("compare"); await copy();
  assert.deepEqual([await kept("job", JOB), await kept("job", CLIENT_JOB), await kept("job", BARE), await kept("offer", OFFER)], [{ phone: "50000001", email: null }, { phone: "50000003", email: null }, null, { phone: "50000011", email: null }]);
  assert.deepEqual(await kept("account", CLIENT), { phone: "70000001", email: "p1@example.com" }); assert.deepEqual(await kept("professional", card(3)), { phone: "60000003", email: "negocio@example.com", call: "61000003" }); assert.equal(await kept("professional", ORPHAN), null);
  assert.deepEqual(all("select item,owner from contacts where kind='job' order by item"), [{ item: JOB, owner: PRO }, { item: JOB2, owner: PRO2 }, { item: CLIENT_JOB, owner: BOSS }]);
  for (const [k, same] of [["job", 4], ["offer", 2], ["account", 6], ["professional", 5]]) { const { at, ...n } = JSON.parse(state(`done:${k}`)); assert.ok(at); assert.deepEqual(n, { same, other: 0, missing: 0, extra: 0, resealed: 0 }, k); }
  assert.deepEqual(await waiting(), []); const text = JSON.stringify(all("select * from contacts").concat(all("select * from contact_state"))); assert.ok(!/example|[567]0000|61000003|62000002/.test(text.replace(/"at":\d+/g, "").replace(/"(owner|item)":"[^"]+"/g, "")));
  await pg.query("update job_posts set contact_whatsapp='59999999' where id=$1", [JOB]); await pg.query("update profiles set phone='79999999' where id=$1", [CLIENT]); await pg.query("update professionals set call_phone=null where id=$1", [card(3)]); await pg.query("delete from professional_offers where id=$1", [OFFER]); await pg.query("update job_posts set title='otro' where id=$1", [JOB2]);
  assert.deepEqual(await waiting(), [{ kind: "account", n: 1 }, { kind: "job", n: 1 }, { kind: "offer", n: 1 }, { kind: "professional", n: 1 }], "only the contact counts"); s.asked.length = 0; await copy(); assert.deepEqual(s.asked, ["contact_copy_take_kinds", "contact_copy_take_kinds"], "one question, and the one that says that nothing is left");
  assert.equal((await kept("job", JOB)).phone, "59999999"); assert.equal((await kept("account", CLIENT)).phone, "79999999"); assert.deepEqual(await kept("professional", card(3)), { phone: "60000003", email: "negocio@example.com" }); assert.equal(await kept("offer", OFFER), null);
  s.asked.length = 0; await copy(); assert.deepEqual(s.asked, ["contact_copy_take_kinds"], "a quiet minute is one question, also with every kind");
});

test("each kind is copied and switched alone, and requests go in the same question", async () => {
  await pg.query("insert into contact_copy_pending(request_id) values($1) on conflict do nothing", [REQ]); modes("compare", ["job"]); await copy(); assert.deepEqual(all("select distinct kind from contacts"), [{ kind: "job" }]); assert.equal((await waiting()).length, 3, "the rest goes on waiting"); assert.equal(state("fresh:offer"), "0");
  set("mode", "compare"); modes("compare", ["offer"]); s.asked.length = 0; await copy(); assert.deepEqual(all("select distinct kind from contacts order by kind"), [{ kind: "job" }, { kind: "offer" }, { kind: "request" }]);
  assert.equal(s.asked.filter((n) => n.includes("take")).length, 2); assert.ok(!s.asked.includes("contact_copy_take")); assert.equal((await pg.query("select * from contact_copy_pending")).rows.length, 0); assert.equal(JSON.parse(state("done")).same, 1);
  // Requests alone go on without 932.
  modes("off"); s.asked.length = 0; await copy(); assert.deepEqual(s.asked, ["contact_copy_take"]);
});

test("a change that arrives while it is copied is not lost, and what its owner corrected in between stays", async () => {
  await ready(); await pg.query("update job_posts set contact_whatsapp='51111111' where id=$1", [JOB]); let once = true;
  await copy(Date.now(), async (n, a) => { const r = await rpc(n, a); if (once) { once = false; await pg.query("update job_posts set contact_whatsapp='52222222' where id=$1", [JOB]); } return r; }); assert.equal((await kept("job", JOB)).phone, "52222222");
  // The copy reads the old one; the owner saves and the door has the new one before the copy writes.
  await pg.query("update job_posts set contact_whatsapp='53333333' where id=$1", [JOB]); const t = Date.now(); once = true;
  await copy(t, async (n, a) => { const r = await rpc(n, a); if (once) { once = false; await pg.query("update job_posts set contact_whatsapp='54444444' where id=$1", [JOB]); await app.correctPublication(env, "job", PRO, JOB, "54444444", t + 5); } return r; });
  assert.equal((await kept("job", JOB)).phone, "54444444"); assert.equal((await waiting()).length, 1, "asked again the next minute"); await copy(t + 60_000); assert.deepEqual(await waiting(), []); assert.equal((await kept("job", JOB)).phone, "54444444");
});

test("the comparison finds what is different, repairs it, and until it is clean only that kind goes back to Supabase", async () => {
  await ready(); const t = Date.now(); await replace("job", JOB, PRO, { phone: "58888888", email: null }); sql().prepare("delete from contacts where kind='offer' and item=?").run(OFFER); await copy(t + 25 * hour);
  assert.equal(JSON.parse(state("done:job")).other, 1); assert.equal(JSON.parse(state("done:offer")).missing, 1); assert.deepEqual([state("trust:job"), state("trust:offer")], ["0", "1"]); assert.equal((await kept("job", JOB)).phone, "50000001"); assert.ok(await kept("offer", OFFER));
  for (const k of KINDS) set(`fresh:${k}`, 9e12); assert.equal((await app.publicationNumbers(env, "job", PRO, [JOB])).size, 0); assert.equal((await app.publicationNumbers(env, "offer", PRO, [OFFER])).size, 1);
});

const NO = /ya no está disponible/, closedJob = async (id, change) => pg.query(`update job_posts set ${change} where id=$1`, [id]);
test("the link of a job or a promotion is the same for everybody, on and off: only while it is open, and only of whom it is asked", async () => {
  await ready();
  const asks = [[{ professionalId: card(3), jobId: JOB, intent: "job" }, "50000001"], [{ jobId: CLIENT_JOB, intent: "job" }, "50000003"], [{ professionalId: card(3), jobId: BARE }, "60000003"], [{ professionalId: card(3), offerId: OFFER }, "50000011"], [{ professionalId: card(4), offerId: OFFER2 }, "50000012"],
    [{ professionalId: card(3) }, "60000003"], [{ professionalId: card(3), jobId: "", offerId: OFFER }, "50000011"], [{ professionalId: card(3), jobId: JOB, offerId: OFFER }, "50000001"],
    // Closed; of somebody else, alone, with a proposal or next to one that is theirs; one that does not exist.
    [{ professionalId: card(4), jobId: JOB2 }], [{ professionalId: card(3), jobId: JOB2 }], [{ professionalId: card(4), jobId: JOB }], [{ professionalId: card(3), jobId: CLIENT_JOB }], [{ jobId: JOB }], [{ offerId: OFFER }], [{ professionalId: card(4), offerId: OFFER }], [{ jobId: CLIENT_JOB, offerId: OFFER }], [{ professionalId: card(3), jobId: JOB, offerId: OFFER2 }],
    [{ proposalId: PROPOSAL, jobId: CLIENT_JOB }], [{ proposalId: PROPOSAL, offerId: OFFER2 }], [{ professionalId: card(3), offerId: "x" }], [{ professionalId: card(3), jobId: "x" }], [{ professionalId: card(3), jobId: uid(399) }]];
  for (const [body, want] of asks) for (const who of EVERYBODY) {
    const { off, on } = await both(() => tap(who, body)), at = JSON.stringify([body, who]); assert.deepEqual(on, off, at);
    if (want) assert.match(off.body.href, new RegExp(want), at); else { assert.equal(off.status, 404, at); assert.equal(off.body.unavailable, true, at); assert.match(off.body.error, NO, at); assert.doesNotMatch(off.text, /\d{8}/, at); }
  }
  assert.equal(all("select * from contact_reads").length, 0, "whoever asks receives it: it is not private and is not noted");
  const n = async (body) => { const { before, after } = await both(() => tap(CLIENT, body)); return [before.filter((x) => x.startsWith("db:")).length, after.filter((x) => x.startsWith("db:")).length]; };
  assert.deepEqual([await n(asks[0][0]), await n(asks[1][0]), await n(asks[3][0]), await n({ professionalId: card(3) }), await n({ proposalId: PROPOSAL })], [[2, 2], [2, 2], [2, 2], [1, 1], [2, 2]], "the number of a client's job or of a proposal is asked apart: neither row carries contact details");
});

test("closed, past its last day or with its author suspended or closed, nobody receives the number; its owner still sees it to edit it", async () => {
  await ready(); const { rows: [{ today, yesterday }] } = await pg.query("select (now() at time zone 'America/Costa_Rica')::date::text today,((now() at time zone 'America/Costa_Rica')::date-1)::text yesterday");
  const pro = { professionalId: card(3), jobId: JOB, intent: "job" }, client = { jobId: CLIENT_JOB, intent: "job" }, promo = { professionalId: card(3), offerId: OFFER };
  const none = async (body, at) => { for (const who of EVERYBODY) { const { off, on } = await both(() => tap(who, body)); assert.deepEqual(on, off, at); assert.equal(off.status, 404, at); assert.match(off.body.error, NO, at); assert.doesNotMatch(off.text, /\d{8}/, at); } };
  const given = async (body, want) => { for (const who of [CLIENT, PRO2, null]) assert.match((await tap(who, body)).body.href, new RegExp(want)); };
  for (const [body, id, want] of [[pro, JOB, "50000001"], [client, CLIENT_JOB, "50000003"]]) {
    for (const status of ["closed", "paused", "draft", "pending_review"]) { await closedJob(id, `status='${status}'`); await none(body, status); }
    await closedJob(id, `status='published',application_deadline='${yesterday}'`); await none(body, "past"); await closedJob(id, `application_deadline='${today}'`); await given(body, want); await closedJob(id, "application_deadline=null"); await given(body, want);
  }
  for (const status of ["paused", "sold_out", "expired"]) { await pg.query("update professional_offers set status=$2 where id=$1", [OFFER, status]); await none(promo, status); }
  await pg.query("update professional_offers set status='published',valid_until=$2 where id=$1", [OFFER, yesterday]); await none(promo, "past"); await pg.query("update professional_offers set valid_until=$2 where id=$1", [OFFER, today]); await given(promo, "50000011");
  await closedJob(JOB, "status='closed'"); for (const [what, number] of [["jobs", /50000001/], ["offers", /50000011/]]) { const { off, on } = await both(() => mine(PRO, what)); assert.deepEqual(on, off); assert.match(off.text, number); } await closedJob(JOB, "status='published'");
  for (const [who, bodies] of [[PRO, [pro, promo]], [BOSS, [client]]]) { await pg.query("update profiles set is_disabled=true where id=$1", [who]); for (const b of bodies) await none(b, "closed account"); await pg.query("update profiles set is_disabled=false where id=$1", [who]); }
  await pg.query("update professionals set is_banned=true where id=$1", [card(3)]); for (const b of [pro, promo]) await none(b, "suspended"); await given(client, "50000003");
  const en = await tap(CLIENT, { ...client, locale: "en" }); assert.equal(en.status, 200); await closedJob(CLIENT_JOB, "status='closed'"); assert.match((await tap(CLIENT, { ...client, locale: "en" })).body.error, /no longer available/);
});

test("suspended or closed, the chosen professional does not receive the number of the client, and nobody receives theirs", async () => {
  await ready(); const ask = { proposalId: PROPOSAL };
  const as = async (who, body) => { const { off, on } = await both(() => tap(who, body)); assert.deepEqual(on, off); return off; };
  assert.match((await as(PRO, ask)).body.href, /70000001/); for (const who of [CLIENT, null, PRO2]) assert.match((await as(who, ask)).body.href, /60000003/);
  await pg.query("update professionals set is_banned=true where id=$1", [card(3)]); const notes = all("select * from contact_reads").length; let r = await as(PRO, ask);
  assert.equal(r.status, 403); assert.match(r.body.error, /suspendida/); assert.match((await tap(PRO, { ...ask, locale: "en" })).body.error, /suspended/); assert.doesNotMatch(r.text, /\d{8}/);
  for (const body of [ask, { professionalId: card(3) }, { professionalId: card(5) }]) for (const who of EVERYBODY.filter((x) => x !== PRO)) { r = await as(who, body); assert.equal(r.status, 404); assert.match(r.body.error, NO); assert.doesNotMatch(r.text, /\d{8}/); }
  await pg.query("update professionals set is_banned=false where id=$1", [card(3)]); await pg.query("update profiles set is_disabled=true where id=$1", [PRO]); r = await as(PRO, ask); assert.equal(r.status, 403); assert.match(r.body.error, /desactivada/); assert.doesNotMatch(r.text, /\d{8}/);
  for (const body of [ask, { professionalId: card(3) }, { professionalId: card(7) }]) for (const who of EVERYBODY.filter((x) => x !== PRO)) { r = await as(who, body); assert.equal(r.status, 404); assert.match(r.body.error, NO); assert.equal(r.body.unavailable, true); assert.doesNotMatch(r.text, /\d{8}/); }
  assert.equal(all("select * from contact_reads").length, notes, "nothing was given, nothing is noted");
  // The same reason in the other two doors.
  globalThis.__who = CLIENT; const reveal = (n) => answer(app.reveal(new Request(`https://x/api/contact/reveal?professionalId=${card(n)}&method=email`)));
  for (const n of [5, 7, 3]) { r = await reveal(n); assert.equal(r.status, 404); assert.match(r.body.error, NO); assert.doesNotMatch(r.text, /\d{8}|@/); }
  // Open again, everything is given as before.
  await pg.query("update profiles set is_disabled=false where id=$1", [PRO]); assert.equal((await reveal(3)).body.email, "negocio@example.com"); assert.match((await as(CLIENT, { professionalId: card(3) })).body.href, /60000003/); assert.match((await as(PRO, ask)).body.href, /70000001/); await pg.query("update profiles set is_disabled=true where id=$1", [PRO]);
  const lead = (who) => { globalThis.__who = who; return answer(app.lead(new NextRequest("https://x/api/contact/project-lead", { method: "POST", body: JSON.stringify({ projectId: REQ }) }))); };
  for (const [who, why] of [[BANNED, /suspendida/], [DISABLED, /desactivada/]]) { r = await lead(who); assert.equal(r.status, 403); assert.match(r.body.error, why); assert.equal(r.body.unavailable, true); } assert.equal((await lead(CLIENT)).body.unavailable, undefined);
});

test("chosen, and then the request was closed, published again or given to somebody else: the number of the client is no longer given, on and off", async () => {
  await ready();
  for (const change of ["status='cancelled'", "status='completed'", "status='open',accepted_professional_id=null", `accepted_professional_id='${card(4)}'`]) {
    await pg.query("update projects set status='in_progress',accepted_professional_id=$1", [card(3)]); const before = await both(() => tap(PRO, { proposalId: PROPOSAL })); assert.deepEqual(before.on, before.off); assert.match(before.on.body.href, /70000001/);
    await pg.exec(`update projects set ${change}`); const { off, on } = await both(() => tap(PRO, { proposalId: PROPOSAL })); assert.deepEqual(on, off, change);
    assert.equal(on.status, 403, change); assert.equal(on.body.unavailable, true); assert.match(on.body.error, /ya se cerró/); assert.doesNotMatch(on.text, /70000001/);
    // The client goes on writing to the professional.
    assert.match((await tap(CLIENT, { proposalId: PROPOSAL })).body.href, /60000003/);
  }
});

test("if the database does not answer, no other number is given in its place", async () => {
  const from = globalThis.__db.from; for (const [table, body] of [["job_posts", { professionalId: card(3), jobId: JOB }], ["job_posts", { jobId: CLIENT_JOB }], ["professional_offers", { professionalId: card(3), offerId: OFFER }]]) {
    globalThis.__db.from = (t) => { const q = from(t); if (t !== table) return q; const me = { select: () => me, eq: () => me, not: () => me, maybeSingle: async () => ({ data: null, error: { message: "down" } }) }; return me; };
    let r; await loud(async () => { r = await tap(CLIENT, body); }); assert.equal(r.status, 500); assert.doesNotMatch(r.text, /\d{8}/); assert.ok(!r.body.unavailable, "a failure does not say that it is closed");
  }
});

test("their own numbers: each account receives only its own, on and off, and Supabase is asked one thing less", async () => {
  await ready();
  for (const what of ["jobs", "offers"]) for (const who of EVERYBODY) {
    const { off, on, before, after } = await both(() => mine(who, what)), at = `${what} ${who}`; assert.deepEqual(on, off, at); const numbers = off.text.match(/5000\d{4}/g) ?? [];
    assert.deepEqual(numbers, { jobs: { [PRO]: ["50000001"], [PRO2]: ["50000002"], [BOSS]: ["50000003"] }, offers: { [PRO]: ["50000011"], [PRO2]: ["50000012"] } }[what][who] ?? [], at); if (!who) assert.equal(off.status, 401);
    // A job without a number of its own is asked to Supabase: "it has none" is not the same as "it is not here yet".
    // Who hires as a client also reads the contact of whoever applied: two things less.
    assert.equal(before.length - after.length, what === "jobs" && who === BOSS ? 2 : what === "offers" && numbers.length || who === PRO2 ? 1 : 0, at);
  }
  for (const other of [CLIENT, BOSS, PRO2, BANNED]) assert.equal((await app.publicationNumbers(env, "job", other, [JOB, CLIENT_JOB].filter((x) => other !== BOSS || x === JOB))).size, 0, other);
  assert.equal((await app.publicationNumbers(env, "job", BOSS, [JOB, CLIENT_JOB])).get(CLIENT_JOB).phone, "50000003", "a client employer, their own"); assert.equal((await app.publicationContacts("job_posts", [CLIENT_JOB], BOSS)).get(CLIENT_JOB), "50000003");
});

const OFFER_BODY = { id: OFFER, professional_id: card(3), title: "Promo nueva", description: "Una descripción suficientemente larga", image_urls: ["https://res.cloudinary.com/demo/image/upload/a.jpg"], price_now: 5000, offer_type: "service_offer", price_unit: "total", currency: "CRC", status: "paused" };
const JOB_BODY = { id: JOB, employer_id: card(3), title: "Puesto nuevo", description: "Una descripción suficientemente larga del puesto", openings: 1, employment_type: "full_time", experience_level: "any", workplace_type: "remote", salary_period: "monthly", currency: "CRC", status: "paused" };
const write = (who, what, method, body, query = "") => { globalThis.__who = who; return answer(app[what][method](new NextRequest(`https://x/api/${what}${query}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }))); };
test("correcting a number is seen by its owner at once; another account changes nothing; deleting takes it, also off or with the base down", async () => {
  await ready(); globalThis.__env = env;
  for (const [what, kind, id, body, table] of [["offers", "offer", OFFER, OFFER_BODY, "professional_offers"], ["jobs", "job", JOB, JOB_BODY, "job_posts"]]) {
    for (const other of [PRO2, CLIENT, BANNED]) assert.equal((await write(other, what, "POST", { ...body, contact_whatsapp: "5666-0000" })).status, 403); assert.equal((await write(null, what, "POST", body)).status, 401); assert.equal((await write(DISABLED, what, "POST", body)).status, 403); assert.ok((await kept(kind, id)).phone.startsWith("500000"));
    const r = await write(PRO, what, "POST", { ...body, contact_whatsapp: "5555-1234" }); assert.equal(r.status, 200, r.text); assert.ok(!r.text.includes("55551234")); assert.equal((await pg.query(`select contact_whatsapp n from ${table} where id=$1`, [id])).rows[0].n, "55551234"); assert.match((await mine(PRO, what)).text, /55551234/); assert.equal((await kept(kind, id)).phone, "55551234");
    assert.equal((await write(PRO, what, "POST", { ...body, contact_whatsapp: null })).status, 200); assert.equal(await kept(kind, id), null); assert.equal((await write(PRO, what, "POST", { ...body, contact_whatsapp: "55551235" })).status, 200); await copy(Date.now() + 1000); assert.equal((await kept(kind, id)).phone, "55551235");
    env.CONTACTO_D1.down = true; const said = await loud(async () => { assert.equal((await write(PRO, what, "POST", { ...body, contact_whatsapp: "55551236" })).status, 200); assert.match((await mine(PRO, what)).text, /55551236/); }); env.CONTACTO_D1.down = false; assert.ok(said.length && said.every((l) => /^\[contact\] (save|read) Error$/.test(l)), said.join("|"));
    await copy(Date.now() + 120_000); set(`fresh:${kind}`, 9e12); assert.match((await mine(PRO, what)).text, /55551236/);
    assert.notEqual((await write(PRO2, what, "DELETE", null, `?id=${id}`)).status, 200); assert.ok(await kept(kind, id)); set(`mode:${kind}`, "off"); assert.equal((await write(PRO, what, "DELETE", null, `?id=${id}`)).status, 200); assert.equal(await kept(kind, id), null);
  }
});

test("the phone of a client: only the chosen professional, on and off, and noted; the rule is asked again in the door", async () => {
  await ready();
  for (const status of ["accepted", "pending", "declined"]) for (const who of EVERYBODY) {
    await pg.query("update proposals set status=$1", [status]); const n = all("select * from contact_reads").length; const { off, on } = await both(() => tap(who, { proposalId: PROPOSAL })), at = `${status} ${who}`; assert.deepEqual(on, off, at);
    const gets = who === PRO && status === "accepted"; assert.equal(/70000001/.test(off.text), gets, at); assert.equal(all("select * from contact_reads").length - n, gets ? 1 : 0, at);
  }
  assert.deepEqual(all("select reader,kind,item,owner,given from contact_reads"), [{ reader: PRO, kind: "account", item: CLIENT, owner: CLIENT, given: 1 }]);
  // The account of the chosen one was closed after the choice.
  await pg.query("update proposals set status='accepted'"); await pg.query("update profiles set is_disabled=true where id=$1", [PRO]); const closed = await both(() => tap(PRO, { proposalId: PROPOSAL })); assert.deepEqual(closed.on, closed.off); assert.equal(closed.on.status, 403); await pg.query("update profiles set is_disabled=false where id=$1", [PRO]);
  const as = (id, more = {}) => ({ user: { id }, disabled: false, missing: false, enrolled: false, level: "aal1", ...more }), bond = { by: "proposal", owner: CLIENT, reader: PRO, state: "accepted" };
  assert.equal((await app.readAccounts(env, as(PRO), [bond])).get(CLIENT).phone, "70000001"); const n = all("select * from contact_reads").length;
  for (const [who, b] of [[as(PRO2), bond], [as(CLIENT), bond], [as(PRO, { disabled: true }), bond], [as(PRO, { missing: true }), bond], [as(PRO, { enrolled: true }), bond], [as(PRO), { ...bond, state: "pending" }], [as(PRO), { ...bond, by: "application", state: "withdrawn" }], [as(PRO), { ...bond, owner: "x" }]]) assert.equal((await app.readAccounts(env, who, [b])).size, 0);
  assert.equal(all("select * from contact_reads").length, n); sql().exec("drop table contact_reads"); await loud(async () => assert.equal((await app.readAccounts(env, as(PRO), [bond])).size, 0, "without a note it is not given")); globalThis.__env = env; await loud(async () => assert.match((await tap(PRO, { proposalId: PROPOSAL })).body.href, /70000001/));
});

test("who applied to the job of a client: their e-mail and phone, the same on and off; not of whoever withdrew; one question less", async () => {
  await ready(); const of = (who, jobs) => async () => [...await app.contactosDePostulantes(who, jobs)]; const { off, on, before, after } = await both(of(BOSS, [CLIENT_JOB]));
  assert.deepEqual(off, [[uid(701), { correo: "p3@example.com", whatsapp: "50670000003" }]]); assert.deepEqual(on, off); assert.deepEqual([before, after], [["db:job_applications", "db:profiles"], ["db:job_applications"]]); assert.deepEqual(all("select reader,owner from contact_reads"), [{ reader: BOSS, owner: PRO }]);
  // Somebody who is not in the copy yet comes from Supabase, with the rest from the copy.
  await pg.query("update job_applications set status='submitted'"); sql().prepare("delete from contacts where kind='account' and item=?").run(CLIENT); const mixed = await both(of(BOSS, [CLIENT_JOB])); assert.deepEqual(mixed.on, mixed.off); assert.equal(mixed.on.length, 2); assert.equal(mixed.after.length, 2);
});

test("the contact of a professional profile for whoever has a session: the same on and off, with its number for calls; without a session, nothing", async () => {
  await ready();
  for (const n of [3, 4, 5, 7]) { globalThis.__db.auth = { getSession: async () => ({ data: { session: globalThis.__who ? {} : null } }) }; for (const who of EVERYBODY) { globalThis.__who = who; const { off, on, before, after } = await both(() => app.contactForSession(card(n))); assert.deepEqual(on, off); assert.equal(off === null, !who); assert.deepEqual([before.length, after.length], who ? [1, 0] : [0, 0]); } }
  globalThis.__who = CLIENT; assert.deepEqual(await app.contactForSession(card(3)), { contact_email: "negocio@example.com", whatsapp: "60000003", call_phone: "61000003" }); assert.equal((await app.contactForSession(ORPHAN)).whatsapp, "60000099"); assert.equal(await app.contactForSession(uid(999)), null);
});

test("without the base, without its key, with another one or with something that does not open, everything answers as always, and nothing written down says a contact", async () => {
  await ready(); globalThis.__db.auth = { getSession: async () => ({ data: { session: {} } }) };
  const every = async () => { globalThis.__who = BOSS; const applied = [...await app.contactosDePostulantes(BOSS, [CLIENT_JOB])], seen = await app.contactForSession(card(3)); return [applied, seen, await tap(CLIENT, { professionalId: card(3), jobId: JOB }), await tap(PRO, { proposalId: PROPOSAL }), await mine(PRO, "jobs"), await mine(PRO, "offers")]; };
  globalThis.__env = undefined; const right = await every();
  const said = await loud(async () => {
    for (const bad of [{ ...env, CONTACT_KEYS: undefined }, { ...env, CONTACT_KEYS: "mal" }, { ...env, CONTACT_KEYS: `otra:${key(9)}` }, { CONTACT_KEYS: env.CONTACT_KEYS }]) { globalThis.__env = bad; assert.deepEqual(await every(), right); }
    globalThis.__env = env; env.CONTACTO_D1.down = true; assert.deepEqual(await every(), right); await copy(); env.CONTACTO_D1.down = false; modes("off"); assert.deepEqual(await every(), right, "going back"); modes("on");
    sql().prepare("update contacts set sealed=?").run(`${Buffer.alloc(12).toString("base64")}.${Buffer.from("50000001".repeat(4)).toString("base64")}`); assert.deepEqual(await every(), right);
    await copy(Date.now(), async () => { throw new Error("contact_copy_take_kinds 500"); }); await copy(Date.now(), async () => { throw new Error("value 50000001"); });
  });
  assert.ok(said.length > 10 && said.every((l) => l.startsWith("[contact] ")) && !/[567]0000|example/.test(said.join("|")), said.join("|")); assert.ok(said.includes("[contact] copy contact_copy_take_kinds 500"));
  await replace("job", JOB2, PRO2, { phone: "1", email: null }); sql().prepare("update contacts set sealed=(select sealed from contacts where kind='job' and item=?) where kind='job' and item=?").run(JOB2, JOB); await loud(async () => assert.equal((await app.publicationNumbers(env, "job", PRO, [JOB])).size, 0, "a row moved to another does not open"));
});

test("an account that leaves takes everything of its own and the notes about it, also with every switch off, and it does not come back", async () => {
  await ready(); globalThis.__env = env; await tap(PRO, { proposalId: PROPOSAL }); modes("off");
  for (const [who, left] of [[PRO, 0], [BOSS, 0], [CLIENT, 0]]) { assert.ok(all(`select * from contacts where owner='${who}'`).length); await app.forgetPerson(env, who); assert.equal(all(`select * from contacts where owner='${who}'`).length, left); }
  assert.equal(all("select * from contact_reads").length, 0); assert.ok(all("select * from contacts").length, "nobody else's"); modes("on"); await app.correctPublication(env, "job", PRO, JOB, "50000001");
  await pg.query("update profiles set phone='71111111'"); await pg.query("update professionals set whatsapp='61111111'"); await pg.query("update job_posts set contact_whatsapp='51111111'"); await copy(); await copy(Date.now() + 25 * hour); assert.equal(all(`select * from contacts where owner in('${PRO}','${BOSS}','${CLIENT}')`).length, 0); assert.deepEqual(await waiting(), []);
});

test("many of each: the copy and the comparison go by pages and end complete", async () => {
  await pg.query("insert into profiles(id,phone,email) select ('00000000-0000-4000-9000-'||lpad(i::text,12,'0'))::uuid,(80000000+i)::text,null from generate_series(1,450) i"); modes("compare"); await copy(); const { at, ...n } = JSON.parse(state("done:account")); assert.ok(at); assert.deepEqual(n, { same: 456, other: 0, missing: 0, extra: 0, resealed: 0 }); assert.equal((await kept("account", "00000000-0000-4000-9000-000000000450")).phone, "80000450");
});

test("only the service asks for the copy; saving does not fail because of a note; 932 is undone and applied again, and requests go on without it", async () => {
  for (const f of ["contact_copy_take_kinds(text[],jsonb,int)", "contact_copy_page_kind(text,uuid,int)", "contact_copy_rows_of(text,uuid[])", "contact_copy_mark()"]) { const { rows: [r] } = await pg.query("select has_function_privilege('anon',$1,'execute') a,has_function_privilege('authenticated',$1,'execute') b,has_function_privilege('service_role',$1,'execute') c,(select proconfig::text from pg_proc where oid=$1::regprocedure) d", [f]); assert.deepEqual([r.a, r.b, r.c, /search_path=public, ?pg_temp/.test(r.d)], [false, false, /take|page/.test(f), true], f); }
  const { rows: [t] } = await pg.query("select has_table_privilege('anon','contact_copy_marks','select') a,has_table_privilege('authenticated','contact_copy_marks','insert') b,(select array_agg(attname::text order by attnum) from pg_attribute where attrelid='contact_copy_marks'::regclass and attnum>0) c"); assert.deepEqual(t, { a: false, b: false, c: ["kind", "item", "v"] });
  await pg.exec("grant select,insert,update on profiles to authenticated;truncate contact_copy_marks;set role authenticated"); try { await pg.query("insert into profiles(id,phone) values($1,'70000020')", [uid(20)]); await assert.rejects(pg.query("select contact_copy_take_kinds('{account}','[]',1)"), /permission denied/); } finally { await pg.exec("reset role"); } assert.deepEqual(await waiting(), [{ kind: "account", n: 1 }]);
  await pg.exec(read("docs/infra/rollback/932_contact_copies_more.sql")); set("mode", "compare"); await pg.query("update profiles set phone='72222222' where id=$1", [CLIENT]); await copy(); assert.equal((await kept("request", REQ)).phone, "72222222");
  await pg.exec(migration(932)); assert.equal((await waiting()).length, 4); modes("compare"); await copy(); assert.equal((await kept("account", CLIENT)).phone, "72222222");
});

test("the page to follow a work gives the WhatsApp of the business unless it is suspended or its account is closed; 933 and 935 are undone and applied again", async () => {
  const db = new PGlite(); await db.exec(`create role anon;create role authenticated;create role service_role;create table profiles(id uuid primary key,full_name text,avatar_url text,is_disabled boolean);create table professionals(profile_id uuid,business_name text,whatsapp text,slug text,is_banned boolean);
   create table pro_work(user_id uuid,id text,service text,"clientId" text);create table pro_clients(user_id uuid,id text,name text);create table pro_work_tracking(user_id uuid,work_id text,token text,status text,description text,created_at timestamptz default now(),promised_on date,show_balance boolean default false,revoked_at timestamptz);create table pro_work_tracking_events(user_id uuid,work_id text,status text,note text,created_at timestamptz);
   create function pro_work_tracking_balance(uuid,text) returns bigint language sql as 'select 0::bigint';insert into profiles values('${PRO}','Nombre',null,false);insert into professionals values('${PRO}','Negocio','60000003','negocio',false);insert into pro_work values('${PRO}','w','Pintura','c');insert into pro_clients values('${PRO}','c','Ana Mora');insert into pro_work_tracking(user_id,work_id,token,status) values('${PRO}','w','${"a".repeat(43)}','recibido');`);
  const page = async () => (await db.query("select pro_work_tracking_public($1) j", ["a".repeat(43)])).rows[0].j, ban = (v) => db.query("update professionals set is_banned=$1", [v]), back = read("docs/infra/rollback/933_tracking_contact.sql");
  await db.exec(back); const as773 = await page(); assert.equal(as773.whatsapp, "60000003");
  for (let i = 0; i < 2; i++) { await db.exec(migration(933)); for (const v of [false, null]) { await ban(v); assert.deepEqual(await page(), as773); } await ban(true); assert.deepEqual(await page(), { ...as773, whatsapp: null }); await db.exec(back); assert.deepEqual(await page(), as773); }
  const shut = (v) => db.query("update profiles set is_disabled=$1", [v]), body = async () => (await db.query("select prosrc from pg_proc where proname='pro_work_tracking_public'")).rows[0].prosrc;
  await ban(false); await db.exec(migration(933)); const as933 = await body(); for (let i = 0; i < 2; i++) { await db.exec(migration(935)); for (const v of [false, null]) { await shut(v); assert.deepEqual(await page(), as773); } await shut(true); assert.deepEqual(await page(), { ...as773, whatsapp: null }); await shut(false); await ban(true); assert.equal((await page()).whatsapp, null); await ban(false); await db.exec(read("docs/infra/rollback/935_tracking_contact_closed.sql")); assert.equal(await body(), as933); }
  await db.exec(back); await db.exec(migration(935)); for (const [role, may] of [["anon", false], ["authenticated", false], ["service_role", true]]) assert.equal((await db.query("select has_function_privilege($1,'pro_work_tracking_public(text)','execute') x", [role])).rows[0].x, may); await db.close();
});
