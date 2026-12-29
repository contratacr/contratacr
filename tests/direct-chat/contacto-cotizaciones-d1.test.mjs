// Run: node --test tests/direct-chat/contacto-cotizaciones-d1.test.mjs
// The client's phone and e-mail of a quote in the encrypted base (docs/infra/datos-de-contacto.md, "Cotizaciones"): the real door, copy and /api/quotes, and 931, 932 and 953 on an
// in-memory Postgres, with its D1 on SQLite. Contracts: only its maker gets them from here or changes them there; on and off give the same; each read is noted.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server.js";
import { bundler, client, d1, migration, read, uid } from "./_d1-primero.mjs";

const PRO = uid(3), PRO2 = uid(4), CLIENT = uid(1), card = (n) => uid(100 + n), Q1 = uid(901), Q2 = uid(902), Q3 = uid(903), BARE = uid(904), hour = 3_600_000;
const app = await bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env??{},ctx:{waitUntil(){}}});",
  "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who?{id:globalThis.__who}:null;",
  "@/lib/session/closed": "export const refuseClosed=async(u)=>globalThis.__closed === u.id ? new Response('{}',{status:403}) : null,openAccount=async()=>({refused:null});",
  "@/lib/account/copia": "export const cuentaQueNoLee=async()=>null;",
  "@/lib/quote-answers": "export const answersOf=async()=>new Map();", "@/lib/projects/project-access-server": "export const projectForProfessional=async()=>null;",
  "@/lib/pro/api-access": "export const proApiAccess=async()=>({});", "@/lib/audit/user-action": "export const auditUserAction=async()=>{};",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>null;",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
})("export * from './src/lib/contact/door';export {seal,open,keysOf} from './src/lib/contact/seal';export {runContactCopy} from './src/lib/contact/copy';export * as quotes from './src/app/api/quotes/route';");

const pg = new PGlite();
await pg.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,full_name text,avatar_url text,phone text,email text,is_disabled boolean not null default false);
 create table professionals(id uuid primary key,profile_id uuid,business_name text,slug text,whatsapp text,call_phone text,contact_email text,is_banned boolean default false);
 create table employer_profiles(id uuid primary key,profile_id uuid);
 create table projects(id uuid primary key,title text,status text,client_id uuid,client_phone_snapshot text,client_email_snapshot text);
 create table job_posts(id uuid primary key,employer_id uuid,employer_profile_id uuid,contact_whatsapp text);
 create table professional_offers(id uuid primary key,professional_id uuid,contact_whatsapp text);
 create table quotes(id uuid primary key default gen_random_uuid(),professional_id uuid,client_id uuid,project_id uuid,proposal_id uuid,client_name text,client_phone text,client_cedula text,client_email text,public_code text,quote_number int,title text,items jsonb,tax_mode text,subtotal int,tax_amount int,total int,notes text,valid_until date,status text,accepted_at timestamptz,declined_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz,created_source_host text,created_app_environment text,created_supabase_project_ref text);`);
for (const n of [931, 932, 953]) await pg.exec(migration(n));

// The part of supabase-js that this route uses.
const admin = (s) => ({ ...client(s, "db", "none"), from: (table) => {
  const where = [], args = []; let kind = "select", values, one = false, order = "", max = "";
  const add = (c, v, op = "=") => { args.push(v); where.push(`t.${c}${op}$${args.length}`); return q; };
  const q = {
    select: () => q, eq: (c, v) => add(c, v), is: (c) => { where.push(`t.${c} is null`); return q; }, in: (c, v) => { args.push(v); where.push(`t.${c}::text=any($${args.length}::text[])`); return q; },
    or: (text) => { where.push(`(${text.split(",").map((p) => { const [c, , v] = p.split("."); args.push(v); return `t.${c}=$${args.length}`; }).join(" or ")})`); return q; },
    order: (c, o = {}) => { order = ` order by t.${c} ${o.ascending === false ? "desc" : "asc"}`; return q; }, limit: (n) => { max = ` limit ${n}`; return q; },
    insert: (v) => { kind = "insert"; values = v; return q; }, update: (v) => { kind = "update"; values = v; return q; }, maybeSingle: () => { one = true; return q; }, single: () => { one = true; return q; },
    then: async (ok, no) => { try {
      s.asked.push(`db:${table}`);
      const names = Object.keys(values ?? {}), raw = Object.values(values ?? {}).map((v) => (Array.isArray(v) ? JSON.stringify(v) : v)), w = where.length ? ` where ${where.join(" and ")}` : "";
      const pick = table === "professionals" ? "to_jsonb(t)||jsonb_build_object('profiles',(select to_jsonb(p) from profiles p where p.id=t.profile_id))" : "to_jsonb(t)";
      const { rows } = kind === "insert" ? await pg.query(`insert into ${table} as t(${names}) values(${names.map((_, i) => `$${i + 1}`)}) returning ${pick} j`, raw)
        : kind === "update" ? await pg.query(`update ${table} t set ${names.map((n, i) => `${n}=$${args.length + i + 1}`)}${w} returning ${pick} j`, [...args, ...raw])
        : await pg.query(`select ${pick} j from ${table} t${w}${order}${max}`, args);
      const data = rows.map((r) => r.j); ok({ data: one ? data[0] ?? null : data, error: null });
    } catch (e) { if (e.code) ok({ data: null, error: { code: e.code, message: e.message } }); else no(e); } },
  };
  return q;
} });

let env, s;
const sql = () => env.CONTACTO_D1.sql, all = (q) => sql().prepare(q).all().map((r) => ({ ...r })), set = (k, v) => sql().prepare("update contact_state set v=? where k=?").run(String(v), k), state = (k) => sql().prepare("select v from contact_state where k=?").get(k).v;
const rpc = (name, args) => globalThis.__db.rpc(name, args).then((r) => { if (r.error) throw new Error(`${name} 500`); return r.data; }), copy = (at = Date.now()) => app.runContactCopy(env, false, () => at, rpc);
const ready = async () => { set("mode:quote", "compare"); await copy(); set("mode:quote", "on"); assert.equal(state("trust:quote"), "1"); set("fresh:quote", 9e12); };
const kept = async (id) => { const k = sql().prepare("select * from contacts where kind='quote' and item=?").get(id); return k ? app.open(app.keysOf(env.CONTACT_KEYS), "quote", id, k.owner, k.key_name, k.sealed) : null; };
const asker = (id, more = {}) => ({ user: { id }, disabled: false, missing: false, enrolled: false, level: "aal1", ...more });
const call = async (who, method, body, query = "") => { globalThis.__who = who; const r = await app.quotes[method](new NextRequest(`https://x/api/quotes${query}`, { method, headers: { host: "x", origin: "https://x" }, ...body ? { body: JSON.stringify(body) } : {} })); return { status: r.status, body: await r.json() }; };
const list = async (who, query = "") => (await call(who, "GET", null, query)).body.quotes;
const put = (id, pro, phone, email, more = {}) => pg.query("insert into quotes(id,professional_id,client_id,client_name,client_phone,client_email,status,items,quote_number,public_code,client_cedula) values($1,$2,$3,'Cliente',$4,$5,'sent','[]',$6,$7,'101110111')", [id, pro, more.client ?? null, phone, email, Number(id.slice(-3)), id]);

beforeEach(async () => {
  await pg.exec("truncate profiles,professionals,quotes,contact_copy_marks");
  globalThis.__closed = null; globalThis.__env = undefined; s = { pg, asked: [], down: false }; globalThis.__db = admin(s);
  for (const id of [CLIENT, PRO, PRO2]) await pg.query("insert into profiles(id,full_name) values($1,'Nombre')", [id]);
  for (const [n, id] of [[3, PRO], [4, PRO2]]) await pg.query("insert into professionals(id,profile_id,business_name) values($1,$2,'Negocio')", [card(n), id]);
  await put(Q1, card(3), "50670000001", "uno@correo.test"); await put(Q2, card(4), "50670000002", null); await put(Q3, card(3), "50670000003", null, { client: CLIENT }); await put(BARE, card(3), null, null);
  const db = d1([]); for (const f of ["0001_contact", "0002_more_kinds", "0003_quotes"]) db.sql.exec(read(`cloudflare/d1/contacto/migrations/${f}.sql`)); env = { CONTACTO_D1: db, CONTACT_KEYS: `uno:${Buffer.alloc(32, 1).toString("base64")}` };
});

test("0003 keeps what was there and leaves quotes off; off, nothing is copied and the route answers as without the base", async () => {
  const db = d1([]); for (const f of ["0001_contact", "0002_more_kinds"]) db.sql.exec(read(`cloudflare/d1/contacto/migrations/${f}.sql`)); db.sql.exec("insert into contacts values('account','a','a','uno','x.y',1)"); db.sql.exec(read("cloudflare/d1/contacto/migrations/0003_quotes.sql"));
  assert.equal(db.sql.prepare("select count(*) n from contacts").get().n, 1); assert.equal(db.sql.prepare("select v from contact_state where k='mode:quote'").get().v, "off");
  const before = await list(PRO); s.asked.length = 0; await list(PRO); const asked = [...s.asked];
  globalThis.__env = env; await copy(); s.asked.length = 0; assert.deepEqual(await list(PRO), before); assert.deepEqual(s.asked, asked); assert.deepEqual(all("select * from contacts"), []); assert.deepEqual(all("select * from contact_reads"), []);
});

test("copied sealed and compared equal, without the identity number; a change and a deletion arrive in the next minute", async () => {
  await ready();
  assert.deepEqual([await kept(Q1), await kept(Q2), await kept(BARE)], [{ phone: "50670000001", email: "uno@correo.test" }, { phone: "50670000002", email: null }, null]);
  assert.ok(!JSON.stringify(all("select * from contacts")).includes("50670000001"));
  await pg.query("update quotes set client_phone='50671111111' where id=$1", [Q1]); await pg.query("update quotes set deleted_at=now() where id=$1", [Q2]); await pg.query("delete from quotes where id=$1", [Q3]); await copy();
  assert.equal((await kept(Q1)).phone, "50671111111"); assert.equal(await kept(Q2), null); assert.equal(await kept(Q3), null);
  await copy(Date.now() + 25 * hour); const { at, ...n } = JSON.parse(state("done:quote")); assert.ok(at); assert.deepEqual(n, { same: 3, other: 0, missing: 0, extra: 0, resealed: 0 });
});

test("on and off give each account the same; only its maker reads from the base, and each one is noted", async () => {
  const off = [await list(PRO), await list(PRO2), await list(CLIENT)];
  await ready(); globalThis.__env = env;
  assert.deepEqual([await list(PRO), await list(PRO2), await list(CLIENT)], off);
  assert.deepEqual(all("select reader,owner,item from contact_reads order by item").map((r) => [r.reader, r.owner, r.item]), [[PRO, PRO, Q1], [PRO2, PRO2, Q2], [PRO, PRO, Q3]]);
  assert.equal((await list(PRO2, `?id=${Q1}`)).length, 0); assert.equal((await app.readQuoteContacts(env, asker(PRO2), [Q1, Q3])).size, 0); assert.equal((await app.readQuoteContacts(env, asker(CLIENT), [Q3])).size, 0);
  for (const no of [{ disabled: true }, { missing: true }, { enrolled: true }]) assert.equal((await app.readQuoteContacts(env, asker(PRO, no), [Q1])).size, 0);
  globalThis.__closed = PRO; assert.equal((await call(PRO, "GET")).status, 403); assert.equal((await call(null, "GET")).status, 401);
});

test("it really answers from the base, and from Supabase when the copy is old, did not compare well or has no key", async () => {
  await ready(); globalThis.__env = env;
  await app.saveQuoteContact(env, asker(PRO), Q1, { phone: "999", email: null }); assert.equal((await list(PRO, `?id=${Q1}`))[0].client_phone, "999");
  for (const [k, v, back] of [["fresh:quote", "0", 9e12], ["trust:quote", "0", "1"], ["mode:quote", "compare", "on"], ["mode:quote", "off", "on"]]) { set(k, v); assert.equal((await list(PRO, `?id=${Q1}`))[0].client_phone, "50670000001", k); set(k, back); }
  globalThis.__env = { ...env, CONTACT_KEYS: undefined }; assert.equal((await list(PRO, `?id=${Q1}`))[0].client_phone, "50670000001");
});

test("another account cannot write or delete what is kept, by the door or by the route", async () => {
  await ready(); globalThis.__env = env; const before = all("select * from contacts order by item"), rows = async () => (await pg.query("select * from quotes order by id")).rows, source = await rows();
  await app.saveQuoteContact(env, asker(PRO2), Q1, { phone: "111", email: null }); await app.saveQuoteContact(env, asker(PRO2), Q1, { phone: null, email: null }); await app.forgetQuote(env, asker(PRO2), Q1);
  for (const no of [{ disabled: true }, { missing: true }, { enrolled: true }]) await app.saveQuoteContact(env, asker(PRO, no), Q1, { phone: "111", email: null });
  for (const who of [PRO2, CLIENT, null]) {
    assert.ok((await call(who, "PATCH", { id: Q1, action: "delete" })).status >= 400);
    if (who === PRO2) assert.ok((await call(who, "POST", { documentId: Q1, clientName: "Otro", clientPhone: "111", items: [{ description: "Obra", quantity: 1, unit_price: 5000 }] })).status >= 400);
  }
  assert.deepEqual(all("select * from contacts order by item"), before); assert.deepEqual(await rows(), source);
});

test("what its maker saves or deletes is there at once", async () => {
  await ready(); globalThis.__env = env; const obra = { clientName: "Cliente", items: [{ description: "Obra", quantity: 1, unit_price: 5000 }] };
  const made = await call(PRO, "POST", { ...obra, clientPhone: "50672222222", clientEmail: "Dos@correo.test" }); assert.equal(made.status, 200);
  assert.deepEqual(await kept(made.body.quote.id), { phone: "50672222222", email: "dos@correo.test" });
  assert.equal((await call(PRO, "POST", { ...obra, documentId: made.body.quote.id, clientPhone: "50673333333" })).status, 200); assert.deepEqual(await kept(made.body.quote.id), { phone: "50673333333", email: null });
  assert.equal((await list(PRO, `?id=${made.body.quote.id}`))[0].client_phone, "50673333333");
  assert.equal((await call(PRO, "PATCH", { id: made.body.quote.id, action: "delete" })).status, 200); assert.equal(await kept(made.body.quote.id), null);
});

test("an account that leaves takes its quote contacts with it, also switched off, and they do not come back", async () => {
  await ready(); set("mode:quote", "off"); await app.forgetPerson(env, PRO); assert.deepEqual(all("select item from contacts where kind='quote'"), [{ item: Q2 }]);
  set("mode:quote", "on"); await app.saveQuoteContact(env, asker(PRO), Q1, { phone: "1", email: null }); await pg.query("update quotes set client_phone='2' where id=$1", [Q1]); await copy(); assert.equal(await kept(Q1), null);
});

test("only the service asks; 953 is undone and applied again, and the other kinds go on without it", async () => {
  for (const f of ["contact_copy_rows_of(text,uuid[])", "contact_copy_page_kind(text,uuid,int)", "contact_copy_take_kinds(text[],jsonb,int)"]) { const { rows: [r] } = await pg.query("select has_function_privilege('anon',$1,'execute') a,has_function_privilege('authenticated',$1,'execute') b", [f]); assert.deepEqual(r, { a: false, b: false }, f); }
  await pg.exec(read("docs/infra/rollback/953_contact_copies_quotes.sql")); assert.equal((await pg.query("select count(*)::int n from contact_copy_marks where kind='quote'")).rows[0].n, 0);
  await pg.query("update profiles set phone='70000009' where id=$1", [PRO]); await pg.query("update quotes set client_phone='5' where id=$1", [Q1]); set("mode:account", "compare"); await copy(); assert.equal(state("trust:account"), "1");
  await pg.exec(migration(953)); await ready(); assert.equal((await kept(Q1)).phone, "5");
});
