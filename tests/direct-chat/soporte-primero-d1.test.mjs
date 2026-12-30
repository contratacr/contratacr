// Run: node --test tests/direct-chat/soporte-primero-d1.test.mjs
// A support case that somebody opens, with or without an account, and what the account writes in it, first in the encrypted base (docs/infra/soporte-primero-d1.md): the real routes and engine
// over the real SQL of support (039 to 227, 844, 925 and 961) and the real tables of both D1 bases, with a key made for the test. No e-mail leaves, and never a hosted database.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { HOST, bundler, client, d1, migration, part, person, read, sessionOf, uid } from "./_d1-primero.mjs";

/** Ana, Luis and Eva are clients; Marta's account is closed, and may write to support as always. */
const [ANA, LUIS, EVA, MARTA] = [1, 2, 3, 4].map(uid), C = (n) => uid(300 + n), MAIL = (w) => `persona${w.slice(-1)}@correo.test`, SECRET = "Mi telefono es 7012-3456";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
const said = []; for (const k of ["error", "warn", "log"]) console[k] = (...a) => said.push(a.map(String).join(" "));
const VARS = ["STATES_D1_SYNC", "STATES_D1_READ", "SUPPORT_D1_WRITE"], AREA = "estados";
const bundle = bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,CONTACTO_D1:globalThis.__sealed,CONTACT_KEYS:globalThis.__keys},ctx:{waitUntil(){}}});",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who;export const knownPerson=safeGetUser;export const personAtDoor=async()=>({person:globalThis.__who});",
  "next-intl/server": "export const getTranslations=async({locale})=>(k,v)=>[locale,k,v?.subject].join(':');", "@/lib/after-response": "export const despuesDeResponder=(w)=>{globalThis.__later.push(w);};", "@/lib/account/copia": "export const cuentaQueNoLee=async()=>null;",
  "@/lib/support/claim-guest-tickets": "export const claimGuestTicketsByEmail=async()=>{};", "@/lib/support/current-names": "export const withCurrentSupportNames=async(_d,tickets,messages=[])=>({tickets,messages});",
  "@/lib/support/firmar-adjuntos": "export const firmarAdjuntos=async(_db,m)=>m.map(x=>x.attachments?.length?{...x,attachments:x.attachments.map(a=>({...a,url:'signed'}))}:x);",
  "@/lib/audit/user-action": "export const auditUserAction=async(_d,_r,a)=>{globalThis.__audit.push([a.action,a.actorUserId,a.entityId,a.metadata?.waited??false]);};",
  "@/lib/support-notify": "export const supportTicketCreatedAutoMessage=(l)=>l==='en'?'We received it':'Lo recibimos';export const notifyUserTicketCreated=async(o)=>{globalThis.__mail.push(['created',o.toEmail,o.locale,o.ticketRef]);};export const notifyUserOfReply=async()=>{};",
  "@/lib/email/send": "export const EMAIL_LOGO_DARK_MODE_STYLES='',emailLogoMarkup=()=>'';export const brandedEmailDocument=(o)=>o.bodyHtml;export const sendBrevoEmail=async(o)=>{globalThis.__mail.push([o.eventKey?.split(':')[0]??null,o.to,o.attachments?.length??0]);globalThis.__html=o.html;return{ok:true};};",
  "@/lib/notifications/avisar": "export const avisar=async(_db,n)=>{globalThis.__notices.push([n.user_id,n.data.no_se_guardo??`detenido:${n.data.detenido}`,n.data.link]);return{error:null};};export const empujarGuardado=async()=>{};",
  "@/lib/files": "export const fileBucket=()=>({upload:async(path)=>{globalThis.__files.push(path);return{error:null};},createSignedUrl:async()=>({data:null})});",
  "@/lib/moderation/files": "export const scanUpload=async()=>{},quarantinedPaths=async()=>new Set();", "@/lib/moderation/admin": "export const getSupportAdmin=async()=>null;",
  "@/lib/directory/reserva-primero": "", "@/lib/directory/resena-sin-cuenta": "", "@/lib/directory/d1": "export const renewDirectoryPlace=async()=>{},directoryDatabase=async()=>null;",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as after from './src/lib/contact/after';export {forgetPerson} from './src/lib/contact/door';export * as contact from './src/app/api/contact/route';export * as support from './src/app/api/support/route';export * as files from './src/app/api/support/adjuntos/route';`;
let app = await bundle(SOURCE);

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;create function gen_random_bytes(int) returns bytea language sql as $$select '\\x00'::bytea$$;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text,email text,avatar_url text);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,is_banned boolean default false);create table professional_offers(id uuid primary key,professional_id uuid,title text,created_at timestamptz);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb);create table bookings(id uuid primary key);`);
  for (const a of ["catalogo", "eventos", "correo", "auditoria", "resenas", "envios", "costos", "actividad", "solicitudes", "empleos"]) for (const t of tablasDe(app.AREAS, a)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}${c === "id" ? " primary key" : ""}`)})`);
  for (const n of ["191", "192", "193", "194", "195", "197", "039", "040", "041", "078", "227"]) await pg.exec(migration(n));
  await pg.exec(`create table pro_request_quotes(quote_id uuid primary key references quotes(id) on delete cascade,request_id uuid);create table pro_quote_choices(quote_id uuid primary key references quotes(id) on delete cascade);
   alter table support_tickets add column if not exists created_source_host text,add column if not exists created_app_environment text,add column if not exists created_supabase_project_ref text;
   grant all on all tables in schema public to service_role;grant usage on all sequences in schema public to service_role;alter default privileges in schema public grant all on tables to service_role;`);
  for (const n of ["808", "809"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); await pg.exec(migration("834")); await pg.exec(migration("844"));
  await pg.exec(migration("837").match(/create function public\.area_apply[\s\S]*?\nend \$\$;/)[0]); await pg.exec(migration("843")); await pg.exec(part(migration("904"), /create or replace function public\.area_apply[\s\S]*?\nend \$\$;/));
  await pg.exec("revoke all on function area_apply(text[],jsonb,timestamptz) from public;grant execute on function area_apply(text[],jsonb,timestamptz),area_sync_lock(text[]) to service_role"); await pg.exec(migration("925"));
  const without = await pg.dumpDataDir("none"); await pg.exec(migration("961")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { without, dir };
})();

const s = { pg: null, asked: [], down: false, next: [] }, many = async (text, args) => (await s.pg.query(text, args)).rows, admin = (text) => s.pg.exec(`reset role;${text};set role service_role`);
/** `s.next`: what happens to the next calls of 961: `down`, nothing arrives; `lost`, it is done and the answer does not arrive; an object, what the database answers. */
const site = () => { const c = client(s, "admin", "support_tickets"); return { ...c, rpc: async (name, a) => {
  if (name !== "support_first_apply") return c.rpc(name, a);
  const now = s.next.shift(); if (now === "down") { s.asked.push(name); return { data: null, error: { message: "fetch failed" } }; }
  if (now?.error) return { data: null, ...now };
  const r = await c.rpc(name, a); if (r.error?.code === "42883") r.error.code = "PGRST202"; return now === "lost" ? { data: null, error: { message: "fetch failed" } } : r;
} }; };
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0013_activity_sends_costs", "0016_requests", "0017_jobs", "0019_favorites", "0022_account", "0024_favorites_first", "0027_saved_lists_first", "0051_refused_changes", "0070_states_first"];
const ticket = (n, who, status = "in_progress") => `insert into support_tickets(id,user_id,name,email,subject,message,status,topic,last_reply_at,last_reply_role) values('${C(n)}','${who}','Nombre','viejo@correo.test','Asunto','Hola','${status}','subject0',now()-interval '${n} hours','admin');insert into support_ticket_messages(ticket_id,sender_role,body,created_at) values('${C(n)}','admin','Listo',now()-interval '1 hour');`;
const start = async ({ sql = true, sealed = 6 } = {}) => {
  VARS.forEach((k) => delete process.env[k]); Object.assign(s, { asked: [], down: false, next: [] }); said.length = 0;
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: sql ? base.dir : base.without }); await s.pg.exec("set timezone='UTC'");
  await s.pg.exec(`insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,5) n;insert into profiles(id,full_name,email) select id,'Persona '||right(id::text,1),'persona'||right(id::text,1)||'@correo.test' from auth.users;update profiles set is_disabled=true where id='${MARTA}';
   ${ticket(1, ANA)}${ticket(2, ANA, "resolved")}${ticket(3, LUIS)}set role service_role`);
  Object.assign(globalThis, { __d1: d1(FILES), __sealed: d1(["0001_contact", "0002_more_kinds", "0003_quotes", "0004_sealed_writes", "0005_sealed_links", "0006_support_first"].slice(0, sealed), "contacto"), __keys: `k1:${randomBytes(32).toString("base64")}`, __db: site(), __who: null, __session: sessionOf(client(s, "session", "x")), __later: [], __audit: [], __mail: [], __notices: [], __files: [] });
  app = await bundle(SOURCE); n = 0;
};
let n = 0; const next = () => uid(7000 + ++n);
beforeEach(() => start()); after(() => s.pg?.close());
const rpc = async (f, a) => { const r = await client(s, "admin").rpc(f, a); if (r.error) throw new Error(`${f} ${r.error.message}`); return r.data; };
const copies = async () => { for (let i = 0; i < 8; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, AREA, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; } globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k='fresh_at'").run(String(Date.now()), AREA); };
const sealed = (q, ...v) => globalThis.__sealed.sql.prepare(q).all(...v).map((r) => ({ ...r })), waits = () => sealed("select * from sealed_writes where arrived=0 order by at"), set = (v) => globalThis.__sealed.sql.prepare("update contact_state set v=? where k='first:support'").run(v), told = (k) => sealed("select v from contact_state where k=?", `first:support_${k}`)[0]?.v;
const on = async (mode = "1", vars = VARS) => { vars.forEach((k) => { process.env[k] = "1"; }); await copies(); set(mode); s.asked.length = 0; };
const age = () => globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=0"), drain = () => app.after.drainAll(globalThis.__db), asked = (f) => s.asked.filter((x) => x === f).length;
const { NextRequest } = await import("next/server.js").then((m) => m.default ?? m);
const call = async (who, handler, method, body, query = "") => {
  person(who); const form = body instanceof FormData, r = await handler(new NextRequest(`https://site.test/x${query}`, { method, headers: { origin: "https://site.test", "accept-language": "es", ...(form ? {} : { "content-type": "application/json" }) }, ...(body && { body: form ? body : JSON.stringify(body) }) }));
  await Promise.all(globalThis.__later.splice(0)); return { status: r.status, body: await r.json() };
};
const open = (who, key, more = {}) => call(who, app.contact.POST, "POST", { name: "Quien sea", email: "otro@correo.test", subject: "No carga", message: SECRET, topic: "subject0", locale: "es", sendKey: key, ...more });
const say = (who, id, body, key = next(), more = {}) => call(who, app.support.POST, "POST", { ticketId: id, body, sendKey: key, ...more }), list = async (who) => (await call(who, app.support.GET, "GET")).body.tickets, see = (who, id) => call(who, app.support.GET, "GET", null, `?id=${id}`);
const file = (id, name = "foto.png", who = ANA) => ({ path: `${id}/${who}/1-${name}`, name, type: "image/png", size: 10 });
const upload = (who, id) => { const f = new FormData(); f.append("ticketId", id); f.append("file", new File([Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF")], "nota.pdf", { type: "application/pdf" })); return call(who, app.files.POST, "POST", f); };
const cases = () => many("select id,user_id,name,email,subject,status,last_reply_role from support_tickets order by created_at,id"), thread = async (id) => (await many("select sender_role r,sender_name n,body b,attachments a from support_ticket_messages where ticket_id=$1 order by created_at", [id])).map((m) => [m.r, m.n, m.b, (m.a ?? []).map((f) => f.name)]);
const none = () => { const all = JSON.stringify([said, sealed("select * from sealed_writes").map(({ sealed: _, ...r }) => r), sealed("select * from contact_state"), globalThis.__d1.sql.prepare("select * from copy_state").all()]); for (const x of [SECRET, "7012", "@correo.test", "No carga"]) assert.ok(!all.includes(x), `outside the seal: ${x}`); };

test("off, comparing and on: the same answers, cases, messages, e-mails and records", async () => {
  const seen = [];
  for (const mode of ["off", "0", "compare", "1"]) {
    await start(); if (mode !== "off") await on(mode); const out = [], K = next();
    for (const f of [() => open(ANA, K), () => open(ANA, K), () => open(ANA, K, { message: "Otra cosa" }), () => open(null, next()), () => open(MARTA, next(), { locale: "en" }), () => open(ANA, next(), { subject: "" }), () => say(ANA, C(1), "Sigue igual", K), () => say(ANA, C(1), "Sigue igual", K), () => say(ANA, C(1), "Distinto", K), () => say(ANA, C(2), "Volvio a pasar", next(), { attachments: [file(C(2))] }),
      () => say(LUIS, C(1), "No es mio"), () => say(null, C(1), "Sin sesion"), () => say(ANA, C(77), "No existe"), () => say(ANA, C(1), "  "), () => say(ANA, C(1), "x".repeat(20_001)), () => say(LUIS, C(3), "Con otra ruta", next(), { attachments: [file(C(1))] })]) { const r = await f(); if (r.body.message) for (const k of ["id", "created_at"]) delete r.body.message[k]; out.push(r); }
    const row = (c) => [c.user_id, c.name, c.email, c.subject, c.status, c.last_reply_role];
    seen.push(JSON.stringify([out, (await cases()).map(row).sort(), await thread(C(1)), await thread(C(2)), await thread(C(3)), globalThis.__mail, globalThis.__audit.map((a) => [a[0], a[1], a[3]])])); assert.equal(asked("support_first_apply") > 0, mode === "1", mode); assert.deepEqual(waits(), []);
    if (mode === "compare") assert.deepEqual([told("db_no"), told("d1_no")], ["2", undefined], "only the two keys that came with another text"); if (mode === "1") none();
  }
  assert.equal(new Set(seen).size, 1, seen.join("\n\n")); assert.deepEqual(JSON.parse(seen[0])[0].map((r) => r.status), [200, 200, 409, 200, 200, 400, 200, 200, 409, 200, 404, 401, 404, 400, 400, 200]);
});

test("Supabase does not answer: the case is kept, its owner sees it and goes on writing in it, and all of it arrives once and in order", async () => {
  await on(); s.next = ["down"]; const K = next(); assert.deepEqual((await open(ANA, K)).body, { ok: true }); assert.deepEqual(globalThis.__mail, []); none();
  s.next = ["down"]; assert.equal((await open(ANA, K)).status, 200); assert.equal(waits().length, 1); assert.equal((await open(ANA, K, { message: "Otra" })).status, 409);
  const mine = await list(ANA); assert.deepEqual([mine.length, mine[0].id, mine[0].status, mine[0].case_number], [3, K, "open", null]); assert.ok(!(await list(LUIS)).some((c) => c.id === K)); assert.equal((await see(LUIS, K)).status, 404);
  assert.equal((await upload(ANA, K)).status, 200); assert.equal((await upload(LUIS, K)).status, 404); assert.deepEqual(globalThis.__files.map((f) => f.split("/").slice(0, 2)), [[K, ANA]]);
  // Written in the case that still waits: it goes behind, without trying again what has just failed.
  s.asked.length = 0; const a = await say(ANA, K, "Primero", next(), { attachments: [file(K)] }), c = await say(ANA, K, "Segundo"); assert.deepEqual([a.status, a.body.status, a.body.message.body, a.body.message.attachments[0].url, c.status], [200, "open", "Primero", "signed", 200]); assert.equal(asked("support_first_apply"), 0); assert.equal(waits().length, 3); none();
  const seen = await see(ANA, K); assert.deepEqual(seen.body.messages.map((m) => m.body), [SECRET, "Lo recibimos", "Primero", "Segundo"]);
  // The last one cannot go before the others, even when it is its turn.
  globalThis.__sealed.sql.exec("update sealed_writes set next_at=0"); globalThis.__sealed.sql.exec("update sealed_writes set next_at=9e15 where act='" + K + "'"); await drain(); assert.equal((await thread(K)).length, 0);
  age(); for (let i = 0; i < 4; i++) { await drain(); age(); }
  assert.deepEqual(sealed("select * from sealed_writes"), []); assert.deepEqual(await thread(K), [["user", "Persona 1", SECRET, []], ["admin", "Soporte ContrataCR", "Lo recibimos", []], ["user", "Persona 1", "Primero", ["foto.png"]], ["user", "Persona 1", "Segundo", []]]);
  const [row] = await many("select user_id,email,case_number from support_tickets where id=$1", [K]); assert.deepEqual([row.user_id, row.email], [ANA, MAIL(ANA)]); assert.ok(row.case_number);
  assert.equal(globalThis.__mail.length, 1); assert.deepEqual(globalThis.__mail[0].slice(0, 2), ["created", MAIL(ANA)]); assert.deepEqual(globalThis.__audit.map((x) => [x[0], x[3]]), [["support.ticket_create", true], ["support.reply", true], ["support.reply", true]]);
  assert.deepEqual((await see(ANA, K)).body.messages.map((m) => m.body), seen.body.messages.map((m) => m.body)); assert.equal((await list(ANA)).filter((x) => x.id === K).length, 1);
});

test("without an account: it waits too, its answer is by e-mail, and nobody else sees it", async () => {
  await on(); const K = next(); s.next = ["down"]; assert.equal((await open(null, K)).status, 200); assert.match(waits()[0].actor, /^visitor:[0-9a-f]{64}$/); none(); assert.equal((await see(ANA, K)).status, 404);
  // The same key with another address is another send, and does not learn of the first.
  // Not saved, it goes by e-mail to the team, as always.
  s.next = ["down"]; assert.equal((await open(null, K, { email: "ajeno@correo.test" })).status, 200); assert.equal(waits().length, 1); assert.deepEqual(globalThis.__mail.splice(0).map((m) => m[0]), ["support-inbox"]);
  age(); await drain(); assert.deepEqual((await cases()).filter((c) => c.id === K).map((c) => [c.user_id, c.email]), [[null, "otro@correo.test"]]); assert.deepEqual(globalThis.__mail.filter((m) => m[0] === "created").map((m) => m[1]), ["otro@correo.test"]); assert.deepEqual(sealed("select * from sealed_writes"), []);
  // With files, or without the key of the send, as always: the files only travel in the e-mail to the team.
  const f = new FormData(); for (const [k, v] of Object.entries({ name: "X", email: "otro@correo.test", subject: "Con archivo", message: SECRET, sendKey: next() })) f.append(k, v); f.append("attachments", new File([Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF")], "nota.pdf")); s.asked.length = 0;
  assert.equal((await call(null, app.contact.POST, "POST", f)).status, 200); assert.equal(asked("support_first_apply"), 0); assert.equal(globalThis.__mail.filter((m) => m[0] === "support-inbox" && m[2] === 1).length, 1);
});

test("the answer lost, or cut before the acknowledgement: one case, one message, one e-mail", async () => {
  await on(); s.next = ["lost"]; const K = next(); await open(ANA, K); assert.equal((await list(ANA)).filter((c) => c.id === K).length, 1); s.next = ["lost"]; await say(ANA, C(1), "Una vez"); assert.equal((await see(ANA, C(1))).body.messages.filter((m) => m.body === "Una vez").length, 1);
  assert.equal(waits().length, 2); age(); await drain(); age(); await drain(); assert.deepEqual(sealed("select * from sealed_writes"), []); assert.equal((await thread(C(1))).filter((m) => m[2] === "Una vez").length, 1); assert.equal((await cases()).filter((c) => c.id === K).length, 1); assert.equal(globalThis.__mail.length, 1);
});

test("another account cannot, nor a case of nobody, nor a row passed to somebody else", async () => {
  await on(); assert.equal((await say(LUIS, C(1), "Hola")).status, 404); assert.equal((await say(null, C(1), "Hola")).status, 401); assert.equal((await say(ANA, C(77), "Hola")).status, 404);
  // The copy says it is hers, and it changed hands in between: Supabase decides.
  await admin(`update support_tickets set user_id='${LUIS}' where id='${C(1)}'`); assert.equal((await say(ANA, C(1), "Hola")).status, 404); assert.deepEqual(waits(), []);
  s.next = ["down"]; await say(ANA, C(2), "Hola"); globalThis.__sealed.sql.exec(`update sealed_writes set actor='${LUIS}'`); assert.equal((await see(LUIS, C(2))).status, 404); age(); await drain(); assert.equal((await thread(C(2))).length, 1);
  // The id of a case comes from the device: with that of another case, nothing of it is touched.
  await start(); await on(); assert.equal((await open(LUIS, C(1))).status, 200); assert.deepEqual((await cases()).find((c) => c.id === C(1)).user_id, ANA); assert.equal((await thread(C(1))).length, 1);
});

test("refused when it arrives: the account hears it in the bell, and a visitor by e-mail, once", async () => {
  await on(); s.next = ["down"]; await say(ANA, C(1), "Tarde"); await admin(`delete from support_tickets where id='${C(1)}'`); s.next = ["down"]; const K = next(); await open(null, K); await admin(`insert into support_tickets(id,email,subject,message) values('${K}','x@correo.test','x','x')`);
  for (let i = 0; i < 3; i++) { age(); await drain(); } assert.deepEqual(globalThis.__notices, [[ANA, "caso", "/soporte"]]); assert.deepEqual(globalThis.__mail, [["support-not-saved", "otro@correo.test", 0]]); assert.match(globalThis.__html, /es:body:No carga.*https:\/\/site\.test\/es\/soporte/); assert.deepEqual(sealed("select * from sealed_writes"), []);
});

test("solved, or not solved, goes after what was written and waits", async () => {
  await on(); s.next = ["down"]; await say(ANA, C(1), "Esperen"); age(); s.next = ["down"]; assert.equal((await call(ANA, app.support.POST, "POST", { ticketId: C(1), action: "confirm" })).status, 503);
  age(); assert.equal((await call(ANA, app.support.POST, "POST", { ticketId: C(1), action: "confirm" })).status, 200); assert.deepEqual((await thread(C(1))).map((m) => m[2]), ["Listo", "Esperen"]); assert.equal((await many("select status from support_tickets where id=$1", [C(1)]))[0].status, "resolved");
});

test("going back with something that waits: it is sent before the next one, and it is not lost", async () => {
  for (const back of [() => set("0"), () => { process.env.SUPPORT_D1_WRITE = "0"; }]) {
    await start(); await on(); s.next = ["down"]; await say(ANA, C(1), "Uno"); back(); assert.deepEqual((await see(ANA, C(1))).body.messages.map((m) => m.body), ["Listo", "Uno"]);
    s.next = ["down"]; age(); assert.equal((await say(ANA, C(1), "Dos")).status, 503, "off, nothing else is left waiting"); age(); assert.equal((await say(ANA, C(1), "Dos")).status, 200); assert.deepEqual((await thread(C(1))).map((m) => m[2]), ["Listo", "Uno", "Dos"]); assert.deepEqual(waits(), []);
  }
});

test("many that go behind others do not leave out what can be sent", async () => {
  await on(); globalThis.__sealed.sql.exec("delete from sealed_writes"); for (const who of [ANA, LUIS, EVA]) { const K = next(); s.next = ["down"]; await open(who, K); for (let i = 0; i < 9; i++) await say(who, K, `Mensaje ${i}`); } assert.equal(waits().length, 30);
  // The heads are due after all the others, and only twenty are looked at each time.
  globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=case when act=item then 2 else 1 end"); await drain(); await drain(); assert.equal(globalThis.__mail.filter((m) => m[0] === "created").length, 3);
  for (let i = 0; i < 20; i++) { age(); await drain(); } assert.deepEqual(waits(), []); assert.equal((await many("select count(*)::int n from support_ticket_messages where body like 'Mensaje%'"))[0].n, 27);
});

test("two taps at once are one", async () => {
  await on(); const K = next(), k = next(), two = await Promise.all([open(ANA, K), open(ANA, K), say(ANA, C(1), "Doble", k), say(ANA, C(1), "Doble", k)]); assert.deepEqual(two.map((r) => r.status), [200, 200, 200, 200]);
  assert.equal((await cases()).filter((c) => c.id === K).length, 1); assert.equal((await thread(C(1))).filter((m) => m[2] === "Doble").length, 1); assert.deepEqual(waits(), []);
});

test("what is not clear, or without its base, its key, its switch or 961, as always", async () => {
  const usual = async (what) => { const r = await say(ANA, C(1), "Hola"); assert.equal(r.status, 200, what); assert.equal(asked("support_reply_once"), 1, what); assert.deepEqual(sealed("select * from sqlite_master where name='sealed_writes'").length ? waits() : [], [], what); };
  await on("1", ["SUPPORT_D1_WRITE"]).catch(() => {}); s.asked.length = 0; await usual("without the copy");
  await start(); await on("1", VARS.slice(0, 2)); await usual("without its variable"); assert.equal(asked("support_first_apply"), 0);
  await start({ sql: false }); await on(); await usual("without 961"); const K = next(); assert.equal((await open(ANA, K)).status, 200); assert.equal((await cases()).filter((c) => c.subject === "No carga").length, 1);
  await start({ sealed: 5 }); await on(); await usual("without 0006"); await start({ sealed: 3 }); await on(); await usual("without 0004");
  await start(); await on(); globalThis.__keys = ""; await usual("without its key"); await start(); await on(); globalThis.__sealed.down = true; assert.equal((await say(ANA, C(1), "Hola")).status, 200); assert.equal(asked("support_reply_once"), 1);
});

test("a deleted account: what waited is erased, and one that was left behind saves nothing", async () => {
  await on(); s.next = ["down"]; await open(ANA, next()); s.next = ["down"]; await say(LUIS, C(3), "De Luis"); assert.equal(waits().length, 2);
  await app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, ANA); assert.deepEqual(waits().map((r) => r.actor), [LUIS]);
  await admin(`delete from support_tickets where user_id='${LUIS}';delete from auth.users where id='${LUIS}'`); age(); await drain(); age(); await drain(); assert.deepEqual(sealed("select * from sealed_writes"), []); assert.equal((await cases()).filter((c) => c.user_id === LUIS).length, 0);
  const r = await many("select support_first_apply('support_open_once',$1,$2,now()+interval '1 minute') r", [LUIS, JSON.stringify({ key: next(), content: "x", reply: "y", case: { email: "a@b.test", subject: "a", message: "b" } })]); assert.equal(r[0].r.ok, false);
});

test("961: only the two calls, only for the service, and it goes and comes back; 0006 too", async () => {
  const late = many("select support_first_apply('support_reply_once',$1,'{}',now()-interval '1 second')", [ANA]); await assert.rejects(late, /Too late/);
  for (const [f, who] of [["support_open_pro_once", ANA], ["support_reply_once", null], ["support_open_once", null]]) assert.equal((await many("select support_first_apply($1,$2,'{}',now()+interval '1 minute') r", [f, who]))[0].r.ok, false);
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(many("select support_first_apply('support_reply_once',null,'{}',now())"), /permission denied/); await assert.rejects(many("select support_open_once(null,'a',null,'b','{}','c')"), /permission denied/); }
  const body = async () => (await many("select prosrc from pg_proc where proname='support_open_once'"))[0].prosrc; await s.pg.exec("reset role"); const mine = await body(); await s.pg.exec(read("docs/infra/rollback/961_support_from_d1.sql")); assert.ok(migration("844").includes(await body())); await s.pg.exec(migration("961")); assert.equal(await body(), mine);
  globalThis.__sealed.sql.exec(read("docs/infra/rollback/d1_contacto_0006_support_first.sql")); globalThis.__sealed.sql.exec(read("cloudflare/d1/contacto/migrations/0006_support_first.sql")); assert.equal(sealed("select v from contact_state where k='first:support'")[0].v, "0");
});

const says = (code, status = 400) => ({ error: { code, message: "x" }, status }), LOCK = says("55P03", 500), BAD = ["hola\u0000", "hola \ud800x"];
test("a text that cannot be kept is refused at once, without waiting here, and what comes after goes on", async () => {
  await on();
  for (const bad of BAD) { assert.equal((await open(ANA, next(), { message: bad })).status, 400); assert.equal((await open(null, next(), { subject: bad })).status, 400); assert.equal((await say(ANA, C(1), bad)).status, 400); }
  assert.deepEqual(waits(), []); assert.deepEqual(globalThis.__mail, []); assert.equal(asked("support_first_apply"), 0); assert.equal((await say(ANA, C(1), `Con emoji \u{1F600} y ${"\\"}u0000 escrito`)).status, 200);
  // What the database answers by itself for what it says is a refusal too: now, or later, when it is told once.
  s.next = [says("22P05")]; assert.equal((await say(ANA, C(1), "Uno")).status, 400); assert.deepEqual(waits(), []);
  s.next = ["down"]; await say(ANA, C(1), "Dos"); age(); s.next = [says("22P05")]; await drain(); assert.deepEqual(sealed("select * from sealed_writes"), []); assert.deepEqual(globalThis.__notices, [[ANA, "caso", "/soporte"]]);
});
test("one that the database never takes is put aside and holds nobody; with its switch in 0 neither", async () => {
  await on(); s.next = [LOCK]; const K = next(); assert.equal((await open(ANA, K)).status, 200); for (let i = 0; i < 14; i++) { age(); s.next = [LOCK]; await drain(); } assert.equal(waits()[0].parked, 1); s.next = [];
  assert.ok((await list(ANA)).some((c) => c.id === K), "they still see it"); assert.equal((await say(ANA, C(1), "Otro caso")).status, 200); assert.deepEqual(globalThis.__notices, [[ANA, "detenido:caso", "/soporte"]]); assert.deepEqual(globalThis.__mail.filter((m) => /^sealed/.test(m[0])), [["sealed-aside", "soporte@contratacr.com", 0]]);
  const D = (await say(ANA, K, "Detras")).status; assert.equal(D, 200); assert.equal(waits().length, 2); s.asked.length = 0; age(); assert.equal(await drain(), 0); assert.equal(asked("support_first_apply"), 0);
  // The team lets it go on.
  globalThis.__sealed.sql.exec("update sealed_writes set parked=0,answered=0,since=0,next_at=0"); await drain(); await drain(); assert.equal((await cases()).filter((c) => c.id === K).length, 1); assert.ok((await thread(K)).some((m) => m[2] === "Detras")); assert.equal(globalThis.__notices.length, 1);
  await start(); await on(); s.next = [LOCK]; await say(ANA, C(1), "Uno"); set("0"); s.next = [LOCK]; assert.equal((await say(ANA, C(1), "Dos")).status, 200); assert.deepEqual((await thread(C(1))).map((m) => m[2]), ["Listo", "Dos"]); age(); await drain(); assert.equal((await thread(C(1))).length, 3);
});
test("the id of a case that is already there is for the database, also when it does not answer", async () => {
  await on(); s.next = ["down"]; await open(LUIS, C(1)); assert.deepEqual(waits(), []); assert.equal((await upload(LUIS, C(1))).status, 404);
});

test("the eleventh of a person in a case never goes ahead of the ten that wait: it is tried again", async () => {
  await on(); s.next = Array(10).fill("down"); for (let i = 1; i <= 10; i++) assert.equal((await say(ANA, C(1), `m${i}`)).status, 200);
  for (const x of ["down", LOCK]) { s.next = Array(12).fill(x); assert.equal((await say(ANA, C(1), "m11")).status, 503); } s.next = []; for (let i = 0; i < 12; i++) { age(); await drain(); }
  assert.deepEqual((await thread(C(1))).map((m) => m[2]), ["Listo", ...Array.from({ length: 10 }, (_, i) => `m${i + 1}`)]); assert.deepEqual(waits(), []);
});
test("a case of a visitor that is put aside: one e-mail, and it does not say that it was refused", async () => {
  await on(); s.next = [LOCK]; const K = next(); await open(null, K); for (let i = 0; i < 14; i++) { age(); s.next = [LOCK]; await drain(); } assert.equal(waits()[0].parked, 1); assert.deepEqual(globalThis.__mail.map((m) => m[0]).filter((k) => /^support-(held|not)/.test(k)), ["support-held"]);
});
