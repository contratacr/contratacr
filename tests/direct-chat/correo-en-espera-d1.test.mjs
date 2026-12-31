// Run: node --test tests/direct-chat/correo-en-espera-d1.test.mjs
// An e-mail that Supabase could not register waits encrypted in D1 (docs/infra/correo-do.md, section 8), and the quota of the day (962): the real code and SQL (245, 962, 963) and the real
// tables of the encrypted base, with a key made for the test. The provider is invented: nothing is sent, and there is no hosted database.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { bundler, client, d1, migration, read, uid } from "./_d1-primero.mjs";

Object.assign(process.env, { BREVO_API_KEY: "invented", NEXT_PUBLIC_APP_URL: "https://site.test", EMAIL_UNSUBSCRIBE_SECRET: "x", SUPABASE_SERVICE_ROLE_KEY: "x" });
const logs = []; for (const k of ["error", "warn", "log"]) console[k] = (...a) => logs.push(a.map(String).join(" "));
const ANA = uid(1), MAIL = "ana@correo.cr", s = { pg: null, asked: [], down: false, next: [] }, q = async (text, v) => (await s.pg.query(text, v)).rows;
const app = await bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{CONTACTO_D1:globalThis.__sealed,CONTACT_KEYS:globalThis.__keys},ctx:{waitUntil(){}}});",
  "@/lib/data-d1": "export const areaWasFirst=()=>false,refreshAreas=async(...a)=>{globalThis.__refreshed.push(a);},queryArea=async()=>null,readArea=(_a,db)=>db;", "@/lib/directory/reserva-primero": "", "@/lib/directory/resena-sin-cuenta": "", "@/lib/support/soporte-primero": "", "@/lib/directory/d1": "", "@/lib/notifications/no-se-guardo": "export const avisarNoSeGuardo=async()=>{throw new Error(\"an e-mail has no bell\")};",
  "@/lib/privacy/marketing-consent": "export const hasMarketingConsent=async()=>true;", "@/lib/verification/documents": "export const hasVerificationDocuments=async()=>false;", "@/lib/realtime/emitir": "export const avisar=()=>{};", "./revalidate-campaign": "export const queuedCampaignEligible=async()=>true,queuedActivityEligible=async()=>true;",
})(`export {sendBrevoEmail} from './src/lib/email/send';export {drainAll} from './src/lib/contact/after';export {forgetKeptMail} from './src/lib/contact/first';export {GET as baja,POST as unClic} from './src/app/api/email/baja/route';export {firmaDeBaja} from './src/lib/email/baja';`);

const base = await (async () => {
  const pg = new PGlite(); await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create table profiles(id uuid primary key,email text,created_at timestamptz default now()-interval '90 days',is_disabled boolean default false);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id),is_verified boolean default false,verification_status text default 'pending',is_banned boolean default false);
   create table notifications(id uuid default gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb,created_at timestamptz default now());
   create table admin_campaign_sends(campana text,email text,status text,enviado_en timestamptz default now());create table email_bajas(correo text primary key,motivo text,fecha timestamptz default now());create table email_cuota_diaria(dia date,nivel text,enviados int,primary key(dia,nivel));
   insert into profiles(id,email) values('${ANA}','${MAIL}');grant select,update on all tables in schema public to service_role;grant insert on email_bajas to service_role;`);
  await pg.exec(migration("245")); const without = await pg.dumpDataDir("none"); await pg.exec(migration("962")); await pg.exec(migration("963")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { without, dir };
})();
let sent = []; const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => { assert.equal(url, "https://api.brevo.com/v3/smtp/email"); sent.push(JSON.parse(o.body)); return Response.json({ messageId: `<${sent.length}@provider>` }, { status: 201 }); };
/** `s.next`: `down`, nothing arrives; `lost`, it is registered and the answer does not arrive. */
const site = () => { const c = client(s, "admin", "x"); return { ...c, rpc: async (name, a) => {
  if (!["enqueue_email_delivery", "mail_first_apply"].includes(name)) return c.rpc(name, a);
  const now = s.next.shift(); if (now === "down") { s.asked.push(name); return { data: null, error: { message: "fetch failed" } }; }
  if (now?.error) return { data: null, ...now };
  const r = await c.rpc(name, a); if (r.error?.code === "42883") r.error.code = "PGRST202"; return now === "lost" ? { data: null, error: { message: "fetch failed" } } : r;
} }; };
const start = async ({ sql = true, sealed = 7, mode = "1", variable = "1" } = {}) => {
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: sql ? base.dir : base.without }); await s.pg.exec("set timezone='UTC';set role service_role"); Object.assign(s, { asked: [], down: false, next: [] }); sent = []; logs.length = 0;
  Object.assign(globalThis, { __sealed: d1(["0001_contact", "0002_more_kinds", "0003_quotes", "0004_sealed_writes", "0005_sealed_links", "0006_support_first", "0007_mail_waits"].slice(0, sealed), "contacto"), __keys: `k1:${randomBytes(32).toString("base64")}`, __db: site(), __refreshed: [] });
  if (variable) process.env.MAIL_D1_WRITE = variable; else delete process.env.MAIL_D1_WRITE; if (sealed > 3) set(mode);
};
const set = (v) => globalThis.__sealed.sql.prepare("update contact_state set v=? where k='first:mail'").run(v), waits = () => globalThis.__sealed.sql.prepare("select * from sealed_writes").all().map((r) => ({ ...r })), age = () => globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=0");
const drain = () => app.drainAll(globalThis.__db), mail = (subject, more) => app.sendBrevoEmail({ to: MAIL, subject, html: `<p>Codigo 482911 para ${subject}</p>`, eventKey: `k:${subject}`, ...more }), rows = () => q("select subject,purpose,status from email_deliveries order by subject");
beforeEach(() => start()); after(async () => { globalThis.fetch = realFetch; await s.pg?.close(); });

test("with Supabase answering nothing changes, on or off", async () => {
  for (const o of [{ variable: "" }, { mode: "0" }, {}]) { await start(o); assert.equal((await mail("a")).status, "sent"); assert.equal((await mail("a")).status, "sent"); assert.equal(sent.length, 1); assert.deepEqual(waits(), []); assert.deepEqual(s.asked.filter((x) => x === "mail_first_apply"), []); }
});

test("off, an e-mail that could not be registered is as before; on, it waits encrypted and goes out once", async () => {
  for (const o of [{ variable: "" }, { mode: "0" }, { variable: "0" }]) { await start(o); s.next = ["down"]; assert.equal((await mail("a")).status, "skipped"); assert.deepEqual(waits(), []); }
  await start(); s.next = ["down", "down"]; const r = await mail("a", { purpose: "support" }); assert.deepEqual([r.ok, r.status], [false, "queued"]); assert.equal((await mail("a", { purpose: "support" })).status, "queued"); assert.equal(waits().length, 1); assert.deepEqual(sent, []);
  const outside = JSON.stringify([logs, waits().map(({ sealed: _, ...x }) => x)]); for (const x of ["ana@", "482911", "k:a"]) assert.ok(!outside.includes(x), x);
  s.next = ["down"]; await drain(); assert.equal(waits().length, 1); age(); await drain(); assert.deepEqual(waits(), []); assert.deepEqual(sent.map((m) => [m.subject, m.to[0].email]), [["a", MAIL]]); assert.deepEqual(await rows(), [{ subject: "a", purpose: "support", status: "accepted" }]);
  assert.equal((await mail("a", { purpose: "support" })).status, "sent"); assert.equal(sent.length, 1); assert.deepEqual(globalThis.__refreshed, [], "no copy changes with an e-mail");
});

test("registered without an answer, or cut before it goes out: it is one", async () => {
  s.next = ["lost"]; assert.equal((await mail("a")).status, "queued"); assert.equal((await mail("a")).status, "sent"); await drain(); assert.equal(sent.length, 1); assert.deepEqual(waits(), []);
  s.next = ["down", "lost"]; await mail("b"); await drain(); assert.equal(waits().length, 1); age(); await drain(); assert.equal(sent.length, 2); assert.deepEqual(waits(), []);
  // Two rounds at once.
  s.next = ["down"]; await mail("c"); await Promise.all([drain(), drain()]); age(); await drain(); assert.equal(sent.filter((m) => m.subject === "c").length, 1);
});

test("what the database refuses, a campaign, a reminder and one that does not fit do not wait", async () => {
  s.next = ["down", "down", "down"]; for (const [subject, more] of [["campana", { nivel: "masivo", campana: "x" }], ["verifica", { purpose: "verification" }], ["enorme", { html: "x".repeat(1_100_000) }]]) assert.equal((await mail(subject, more)).status, "skipped", subject);
  assert.equal((await mail("s".repeat(301))).status, "skipped"); assert.deepEqual(waits(), []);
});

test("one that is late is not sent, and its time counts from when it was asked for", async () => {
  const at = Date.now();
  const old = (purpose, minutes) => q("select mail_first_apply('enqueue_email_delivery',null,$1,now()+interval '1 minute') r", [JSON.stringify({ key: `old:${purpose}:${minutes}`, recipient: MAIL, subject: "x", purpose, level: "critico", payload: {}, at: new Date(at - minutes * 60_000).toISOString() })]).then((r) => r[0].r);
  assert.equal((await old("security", 31)).hint, "mail_expired"); assert.equal((await old("activity", 2881)).hint, "mail_expired"); const ok = await old("security", 20); assert.equal(ok.ok, true); assert.ok((await q("select expires_at<now()+interval '11 minutes' soon from email_deliveries where id=$1", [ok.result]))[0].soon);
});

test("a deleted account: its e-mails that waited are erased, and those of others stay", async () => {
  s.next = ["down", "down"]; await mail("a"); await app.sendBrevoEmail({ to: "otra@correo.cr", subject: "b", html: "x" }); assert.equal(waits().length, 2); await app.forgetKeptMail(" Ana@correo.cr "); assert.equal(waits().length, 1); await drain(); assert.deepEqual(sent.map((m) => m.to[0].email), ["otra@correo.cr"]);
  await start({ sealed: 3 }); await app.forgetKeptMail(MAIL); globalThis.__sealed.down = true; await assert.rejects(app.forgetKeptMail(MAIL));
});

test("going back with e-mails that wait: they go out, and no other one waits", async () => {
  for (const back of [() => set("0"), () => { process.env.MAIL_D1_WRITE = "0"; }]) { await start(); s.next = ["down"]; await mail("a"); back(); s.next = ["down"]; assert.equal((await mail("b")).status, "skipped"); await drain(); assert.deepEqual(sent.map((m) => m.subject), ["a"]); assert.deepEqual(waits(), []); }
});

test("without its base, its key, 0007 or 963 nothing is said to be kept that is not", async () => {
  await start({ sealed: 6 }); s.next = ["down"]; assert.equal((await mail("a")).status, "skipped"); await start({ sealed: 3 }); s.next = ["down"]; assert.equal((await mail("a")).status, "skipped");
  await start(); globalThis.__keys = ""; s.next = ["down"]; assert.equal((await mail("a")).status, "skipped"); await start(); globalThis.__sealed.down = true; s.next = ["down"]; assert.equal((await mail("a")).status, "skipped");
  // Without 963 it goes on waiting, and leaves when it is applied.
  await start({ sql: false }); s.next = ["down"]; await mail("a"); await drain(); assert.equal(waits().length, 1); await s.pg.exec("reset role"); await s.pg.exec(migration("963")); await s.pg.exec("set role service_role"); age(); await drain(); assert.equal(sent.length, 1);
});

test("962 and 963: only for the service, the quota is read once, and both go and come back", async () => {
  const day = "(now() at time zone 'UTC')::date"; await s.pg.exec(`reset role;insert into email_cuota_diaria values(${day},'critico',299);set role service_role`); await mail("ultimo"); assert.equal((await mail("otro")).status, "queued"); assert.deepEqual(sent.map((m) => m.subject), ["ultimo"]);
  const body = async () => (await q("select prosrc from pg_proc where proname='claim_email_delivery'"))[0].prosrc; assert.equal((await body()).match(/into budget/g).length, 1); assert.ok(!/into held/.test(await body()));
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(q("select mail_first_apply('x',null,'{}',now())"), /permission denied/); await assert.rejects(q("select claim_email_delivery(null)"), /permission denied/); }
  await s.pg.exec("reset role"); const mine = await body(); await s.pg.exec(read("docs/infra/rollback/962_email_quota_one_read.sql")); assert.ok(migration("245").includes(await body())); await s.pg.exec(migration("962")); assert.equal(await body(), mine); await s.pg.exec(read("docs/infra/rollback/963_mail_from_d1.sql")); await s.pg.exec(migration("963"));
  await assert.rejects(q("select mail_first_apply('enqueue_email_delivery',null,'{}',now()-interval '1 second')"), /Too late/); assert.equal((await q("select mail_first_apply('enqueue_email_delivery',null,'{\"purpose\":\"campaign\"}',now()+interval '1 minute') r"))[0].r.ok, false);
});

test("an e-mail that cannot be kept does not wait, one that is refused leaves, and one that is never taken is put aside without holding the others", async () => {
  for (const bad of ["x\u0000", "x \ud800"]) { s.next = ["down"]; assert.equal((await mail("a", { html: bad })).status, "skipped"); assert.deepEqual(waits(), []); }
  const says = (code, status) => ({ error: { code, message: "x" }, status }); s.next = ["down", says("22P05", 400)]; await mail("a"); await drain(); assert.deepEqual(waits(), []); assert.deepEqual(sent, []);
  s.next = ["down"]; await mail("b"); for (let i = 0; i < 14; i++) { age(); s.next = [says("55P03", 500)]; await drain(); } assert.equal(waits()[0].parked, 1);
  // The team hears once, without anything of what it says.
  const team = sent.splice(0); assert.deepEqual(team.map((m) => m.to[0].email), ["soporte@contratacr.com"]); assert.match(team[0].subject, /^\[Salud operativa\]/); assert.ok(!JSON.stringify(team).includes(MAIL)); s.next = ["down"]; await mail("c"); await drain(); age(); await drain(); assert.deepEqual(sent.map((m) => m.subject), ["c"]); assert.equal(waits().length, 1);
  // Away for as long as it is, none is put aside.
  await start(); s.next = ["down"]; await mail("d"); for (let i = 0; i < 40; i++) { age(); s.next = [i % 2 ? "down" : says("PGRST002", 503)]; await drain(); } assert.deepEqual(waits().map((r) => [r.parked, r.answered]), [[0, 0]]); age(); s.next = []; await drain(); assert.deepEqual(sent.map((m) => m.subject), ["d"]);
});

test("every way of being away leaves it waiting; an answer about it does not", async () => {
  const says = (code, status = 500) => ({ error: { code, message: "x" }, status });
  for (const code of ["PGRST000", "PGRST001", "PGRST002", "PGRST003", "57P03", "53300", "57014", "08006", "25006", ""]) { await start(); s.next = [says(code, 503)]; assert.equal((await mail("a")).status, "queued", code); assert.equal(waits().length, 1, code); await drain(); assert.equal(sent.length, 1, code); }
  for (const [code, status] of [["22P05", 400], ["23514", 400], ["P0001", 400], ["42501", 403], ["PGRST202", 404], ["", 413]]) { await start(); s.next = [says(code, status)]; assert.equal((await mail("a")).status, "skipped", code); assert.deepEqual(waits(), [], code); }
});
test("a deleted account with many that wait: they are read a few at a time, and none of its own stays", async () => {
  for (let i = 0; i < 45; i++) { s.next = ["down"]; await (i % 9 ? mail(`m${i}`) : app.sendBrevoEmail({ to: "otra@correo.cr", subject: `o${i}`, html: "x" })); } assert.equal(waits().length, 45);
  const { prepare } = globalThis.__sealed; let most = 0; globalThis.__sealed.prepare = (t) => { const p = prepare(t); return /^select \* from sealed_writes where part='mail'/.test(t) ? { bind: (...v) => { const x = p.bind(...v); return { ...x, all: async () => { const r = await x.all(); most = Math.max(most, r.results.length); return r; } }; } } : p; };
  await app.forgetKeptMail(MAIL); assert.equal(waits().length, 5); assert.ok(most > 0 && most <= 20, String(most));
});

test("an unsubscription that Supabase did not get waits encrypted, only with the signature of that address, and arrives once", async () => {
  const url = (correo, de = correo) => `https://site.test/api/email/baja?c=${encodeURIComponent(correo)}&f=${app.firmaDeBaja(de)}`, noted = () => q("select correo,motivo from email_bajas");
  const oneClick = async (u) => (await (await app.unClic(new Request(u, { method: "POST" }))).json()).ok, link = async (u) => (await app.baja(new Request(u))).headers.get("location");
  let away = false;
  // The client of these tests only upserts by id: this table is written here, straight into its Postgres.
  const down = async (o) => { await start(o); const from = globalThis.__db.from.bind(globalThis.__db); globalThis.__db.from = (table) => (table !== "email_bajas" ? from(table) : { upsert: async (v, how) => {
    assert.deepEqual(how, { onConflict: "correo", ignoreDuplicates: true }); if (away) return { error: { message: "fetch failed" }, status: 0 };
    await q("insert into email_bajas(correo,motivo) values($1,$2) on conflict(correo) do nothing", [v.correo, v.motivo]); return { error: null, status: 201 };
  } }); };
  // Off, it is as before: it is not said to be done, and nothing waits.
  for (const o of [{ variable: "" }, { mode: "0" }, { variable: "0" }]) { await down(o); away = true; assert.equal(await oneClick(url(MAIL)), false); assert.match(await link(url(MAIL)), /ok=0/); assert.deepEqual(waits(), []); }
  await down(); away = true;
  // The signature of another address opens nothing.
  assert.equal(await oneClick(url(MAIL, "otra@correo.cr")), false); assert.deepEqual(waits(), []);
  assert.equal(await oneClick(url(MAIL)), true); assert.match(await link(url(MAIL)), /ok=1/); assert.equal(waits().length, 1); assert.ok(!JSON.stringify([logs, waits().map(({ sealed: _, ...x }) => x)]).includes("ana@"));
  await drain(); assert.equal(waits().length, 1); assert.deepEqual(await noted(), []);
  // As the rows of `email_bajas`, it stays when the account is deleted: that address asked not to be written to.
  await app.forgetKeptMail(MAIL); assert.equal(waits().length, 1);
  away = false; age(); await drain(); assert.deepEqual(waits(), []); assert.deepEqual(await noted(), [{ correo: MAIL, motivo: "un-clic" }]);
  // With Supabase answering it is written at once, as always.
  assert.equal(await oneClick(url("otra@correo.cr")), true); assert.deepEqual(waits(), []); assert.equal((await noted()).length, 2);
});
