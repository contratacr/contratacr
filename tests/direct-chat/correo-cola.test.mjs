// Run: node --test tests/direct-chat/correo-cola.test.mjs
// The queue of e-mails (docs/infra/correo-do.md): the real SQL (245) on an in-memory Postgres and the real code. The provider is invented: nothing is sent.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

Object.assign(process.env, { BREVO_API_KEY: "invented", NEXT_PUBLIC_APP_URL: "https://site.test", EMAIL_UNSUBSCRIBE_SECRET: "x", SUPABASE_SERVICE_ROLE_KEY: "x" });
const pg = new PGlite({ parsers: { 1184: (t) => new Date(t).toISOString() } }), q = async (sql, v) => (await pg.query(sql, v)).rows;
await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role;
  create table profiles(id uuid primary key default gen_random_uuid(),email text,created_at timestamptz default now()-interval '90 days',is_disabled boolean default false,role text default 'client');
  create table professionals(id uuid primary key,profile_id uuid references profiles(id),is_verified boolean default false,verification_status text default 'pending',is_banned boolean default false);
  create table notifications(id uuid default gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb,created_at timestamptz default now());
  create table admin_campaign_sends(campana text,email text,status text,enviado_en timestamptz default now());create table email_bajas(correo text);
  create table email_cuota_diaria(dia date,nivel text,enviados int,primary key(dia,nivel));insert into profiles(email) values('ana@correo.cr'),('equipo@correo.cr');`);
await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith("245_"))}`, "utf8"));

const from = (table) => {
  const where = [], v = []; let change = null, one = false, max = "";
  const val = (x) => { v.push(x !== null && typeof x === "object" && !Array.isArray(x) ? JSON.stringify(x) : x); return `$${v.length}`; }, y = (s) => { where.push(s); return c; };
  const c = { select: () => c, order: () => c, limit: (n) => { max = ` limit ${n}`; return c; }, update: (r) => { change = r; return c; }, single: () => { one = true; return c; }, eq: (k, x) => y(`${k}=${val(x)}`), lt: (k, x) => y(`${k}<${val(x)}`), lte: (k, x) => y(`${k}<=${val(x)}`), gt: (k, x) => y(`${k}>${val(x)}`), is: (k) => y(`${k} is null`), in: (k, x) => y(`${k}=any(${val(x)}::text[])`),
    then: (ok, no) => (async () => { const set = change && Object.entries(change).map(([k, x]) => `${k}=${val(x)}`), w = where.length ? ` where ${where.join(" and ")}` : ""; const rows = await q(change ? `update ${table} set ${set}${w} returning *` : `select * from ${table}${w}${max}`, v); return { data: one ? rows[0] ?? null : rows, error: null }; })().catch((e) => ({ data: null, error: { message: e.message } })).then(ok, no) };
  return c;
};
globalThis.__db = { from, rpc: async (name, a) => { const k = Object.keys(a); try { return { data: (await q(`select ${name}(${k.map((x, i) => `${x}=>$${i + 1}`)}) j`, k.map((x) => (x === "p_payload" ? JSON.stringify(a[x]) : a[x]))))[0].j, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } } };

const STUBS = { "server-only": "", "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/auth/admin": "export const getApiAdmin=async()=>({id:'x',email:'equipo@correo.cr'});", "@/lib/contact/first": "", "@/lib/data-d1": "export const readArea=(_a,db)=>db,areaRead=()=>false,areaWrite=()=>false,settleArea=async()=>true;",
  "@/lib/privacy/marketing-consent": "export const hasMarketingConsent=async()=>true;", "@/lib/verification/documents": "export const hasVerificationDocuments=async()=>false;", "./revalidate-campaign": "export const queuedCampaignEligible=async()=>true,queuedActivityEligible=async()=>true;" };
const out = await build({ stdin: { contents: `export {sendBrevoEmail} from "@/lib/email/send";export {drainEmailDeliveries} from "@/lib/email/outbox";export {BrevoEmailProvider} from "@/lib/email/provider";export * as campaign from "@/app/api/admin/campanas/route";`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", external: ["next", "next/*"], logLevel: "error",
  banner: { js: `import{createRequire as __cr}from"node:module";const require=__cr(${JSON.stringify(import.meta.url)});` }, plugins: [{ name: "stubs", setup(b) { b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] })); } }] });
const file = join(mkdtempSync(join(tmpdir(), "correo-")), "app.mjs"); writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+)"/g, (_, m) => `from "${import.meta.resolve(`${m}.js`)}"`));
const app = await import(file);

let sent = [], answer; const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => { assert.equal(url, "https://api.brevo.com/v3/smtp/email"); const mail = JSON.parse(o.body); sent.push(mail); return answer(mail); };
const yes = async () => Response.json({ messageId: `<${sent.length}@provider>` }, { status: 201 });
beforeEach(async () => { sent = []; answer = yes; await pg.exec("delete from email_deliveries;delete from email_cuota_diaria"); });
after(async () => { globalThis.fetch = realFetch; await pg.close(); });
const mail = (subject, more) => app.sendBrevoEmail({ to: "ana@correo.cr", subject, html: "x", eventKey: `k:${subject}`, ...more });
const used = (n) => q("insert into email_cuota_diaria values((now() at time zone 'UTC')::date,'normal',$1)", [n]);
const rows = () => q("select subject,purpose,level,status,attempts from email_deliveries order by created_at,subject");

test("of the directory, only the claim code may use the last 40 of the day", async () => {
  await used(260); const provider = new app.BrevoEmailProvider("live");
  const send = (kind) => provider.send({ to: "ana@correo.cr", subject: kind, html: "x", text: "x", idempotencyKey: `dir:${kind}:1`, tags: { kind } });
  for (const kind of ["reservation_confirmed", "waitlist_ready", "place_request_published"]) assert.equal((await send(kind)).status, "recorded");
  assert.deepEqual(sent, []); assert.equal((await send("claim_code")).status, "sent"); assert.deepEqual(sent.map((m) => m.subject), ["claim_code"]);
  assert.deepEqual((await rows()).map((r) => [r.subject, r.purpose, r.level]).sort(), [["claim_code", "security", "critico"], ["place_request_published", "activity", "normal"], ["reservation_confirmed", "activity", "normal"], ["waitlist_ready", "activity", "normal"]]);
});

test("two e-mails to the same person at once: the one somebody waits for goes out right after, and each one once", async () => {
  answer = async () => { await new Promise((r) => setTimeout(r, 300)); return yes(); };
  const r = await Promise.all([mail("aviso", { nivel: "normal" }), mail("contraseña"), mail("soporte", { purpose: "support" }), mail("contraseña")]);
  assert.deepEqual(r.slice(1, 3).map((x) => x.status), ["sent", "sent"]); assert.equal(r[3].ok || r[3].status === "queued", true);
  assert.equal(sent.filter((m) => m.subject === "contraseña").length, 1); assert.equal(sent.filter((m) => m.subject === "soporte").length, 1);
  assert.equal(sent.length, new Set(sent.map((m) => m.subject)).size);
});

test("eight different ones and four callers each: none goes out twice", async () => {
  await Promise.all(Array.from({ length: 32 }, (_, i) => mail(`s${i % 8}`))); for (let i = 0; i < 2; i++) { await pg.exec("update email_deliveries set available_at=now()-interval '1 minute' where status='queued'"); await app.drainEmailDeliveries(); }
  assert.equal(sent.length, 8); assert.equal(new Set(sent.map((m) => m.subject)).size, 8); assert.equal((await q("select enviados from email_cuota_diaria"))[0].enviados, 8);
});

test("it does not hurry what waits for something else: the quota, a retry, or an answer that never came", async () => {
  await used(300); let t = Date.now(); assert.equal((await mail("sin cupo")).status, "queued"); assert.ok(Date.now() - t < 400);
  assert.equal((await q("select available_at>now()+interval '4 minutes' far from email_deliveries"))[0].far, true);
  await pg.exec("delete from email_cuota_diaria;delete from email_deliveries"); answer = async () => Response.json({ code: "too_many_requests" }, { status: 429 });
  t = Date.now(); assert.equal((await mail("luego")).status, "queued"); assert.equal((await mail("luego")).status, "queued"); assert.equal(sent.length, 1); assert.ok(Date.now() - t < 400);
  answer = async () => { throw new Error("cut"); }; assert.equal((await mail("dudoso")).status, "uncertain"); assert.equal((await mail("dudoso")).status, "uncertain"); assert.equal(sent.filter((m) => m.subject === "dudoso").length, 1);
});

test("the test of a campaign goes out every time, with the same text too, and says so only if it did", async () => {
  const go = async () => (await app.campaign.POST(new Request("https://site.test/api/admin/campanas", { method: "POST", body: JSON.stringify({ subject: "Hola", body: "Texto", mode: "test" }) }))).json();
  await pg.exec("insert into admin_campaign_sends values('otra','equipo@correo.cr','sent',now())");
  for (let i = 1; i <= 2; i++) { const r = await go(); assert.deepEqual([r.ok, r.status, r.to], [true, "sent", "equipo@correo.cr"]); assert.equal(sent.length, i); }
  assert.ok(sent.every((m) => m.subject === "[PRUEBA] Hola" && m.headers["List-Unsubscribe"])); assert.equal((await q("select count(*)::int n from admin_campaign_sends"))[0].n, 1);
  await used(260).catch(() => pg.exec("update email_cuota_diaria set enviados=260")); const full = await go(); assert.deepEqual([full.ok, full.status, sent.length], [false, "queued", 2]);
});
