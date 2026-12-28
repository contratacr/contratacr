// Run: node --test tests/direct-chat/cotizacion-por-enlace.test.mjs
// A quote answered by its link, without an account (950), over the real SQL of quotes and of "Mi negocio" (PGlite). The routes and D1: estados-primero-d1.test.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after, before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localSqlManifest } from "../../scripts/pro/local-sql-manifest.mjs";

const root = new URL("../../", import.meta.url), text = (file) => readFile(new URL(file, root), "utf8");
const [OWNER, OTHER, CLIENT] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`), PRO = "00000000-0000-4000-8000-000000000011", PRO2 = "00000000-0000-4000-8000-000000000012";
const CODE = "k7m2xq9abcde", PHONE = "88887777", MAIL = "ana@example.test", ID = "101110111", LINK = (n) => String(n).padStart(20, "a");
let db; const FILE = "supabase/migrations/950_quote_link_answers.sql", UNDO = "docs/infra/rollback/950_quote_link_answers.sql";

before(async () => {
  const pg = db = new PGlite(), base = await text("scripts/pro/verify-direct-project-quotes-db.mjs"), from = base.indexOf("await db.exec(`") + 15;
  await pg.exec(base.slice(from, base.indexOf("`);", from)));
  await pg.exec(`create table auth.users(id uuid primary key);create function public.uuid_generate_v4() returns uuid language sql as $$select gen_random_uuid()$$;create function auth.role() returns text language sql as $$select current_user::text$$;
   create table projects(id uuid primary key,client_id uuid,title text,status text,allow_direct_contact boolean);create schema cron;create table cron.job(jobname text primary key,schedule text,command text);
   create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language plpgsql as $$begin insert into cron.job values(p_name,p_schedule,p_command) on conflict(jobname) do update set schedule=excluded.schedule;return 1;end$$;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;
   insert into profiles(id,full_name,role,is_disabled,is_provider) values('${OWNER}','Empresa','professional',false,true),('${OTHER}','Otra Empresa','professional',false,true),('${CLIENT}','Ana Mora','client',false,false);`);
  const n = await text("supabase/migrations/002_sprint2.sql"); await pg.exec(n.slice(n.indexOf("CREATE TABLE IF NOT EXISTS public.notifications"), n.indexOf("-- SAVED PROFESSIONALS")));
  for (const step of localSqlManifest) {
    if (step.ifMissing && (await pg.query("select to_regclass($1) is not null p", [step.ifMissing])).rows[0].p) continue;
    await pg.exec((await text("docs/pro/sql/" + step.file)).replace("create extension if not exists pg_cron;", ""));
  }
  await pg.exec(`alter table professionals add column if not exists is_banned boolean default false;
   insert into professionals(id,profile_id,business_name) values('${PRO}','${OWNER}','Empresa'),('${PRO2}','${OTHER}','Otra') on conflict do nothing;
   insert into pro_memberships(user_id,status) values('${OWNER}','active'),('${OTHER}','active');insert into pro_workspace_core(user_id,document,revision) values('${OWNER}','{"version":1,"social":[]}',1),('${OTHER}','{"version":1,"social":[]}',1);
   insert into pro_clients(user_id,id,name,email,phone,notes,archived) values('${OWNER}','cli-1','Ana Mora','${MAIL}','8888 7777','',false);`);
  await pg.exec(await text(FILE)); await pg.exec(await text(FILE)); // Twice is once.
  await pg.exec("set timezone='UTC'");
});
beforeEach(() => db.exec("truncate quotes,pro_private_estimates,pro_work,pro_quote_links cascade"));
after(() => db?.close());

const one = async (sql, ...a) => (await db.query(sql, a)).rows[0], many = async (sql, ...a) => (await db.query(sql, a)).rows, v = async (sql, ...a) => (await one(`select ${sql} v`, ...a)).v;
const quote = async (more = {}) => {
  const q = { professional_id: PRO, client_id: null, client_name: "Ana Mora", client_phone: PHONE, client_email: MAIL, client_cedula: ID, public_code: CODE, quote_number: 7, title: "Pintura", items: '[{"description":"Sala","quantity":1,"unit_price":1000}]', tax_mode: "exento", subtotal: 1000, tax_amount: 0, total: 1000, valid_until: "2099-01-10", ...more }, k = Object.keys(q);
  return (await one(`insert into quotes(${k}) values(${k.map((_, i) => `$${i + 1}`)}) returning id`, ...Object.values(q))).id;
};
const seen = (id) => v("(select updated_at::text from quotes where id=$1)", id), answer = (action, at, name = "Ana", code = CODE) => v("quote_link_answer($1,$2,$3::timestamptz,$4)", code, action, at, name);
const mine = (id, action, who = OWNER, how = "phone") => v("quote_business_answer($1,$2,$3,$4)", who, id, action, how), row = (id) => one("select status,accepted_at is not null a,declined_at is not null d,total from quotes where id=$1", id);

test("the client accepts by the link: the name, the date and what it said, word by word; twice is once", async () => {
  const id = await quote(), at = await seen(id);
  assert.equal((await answer("accept", at, "  ")).reason, "name"); assert.equal((await answer("accept", at, "A")).reason, "name");
  const r = await answer("accept", at, "  Ana \n Mora "); assert.deepEqual([r.ok, r.repeated, r.owner, r.answer, r.title, r.number], [true, false, OWNER, "accepted", "Pintura", 7]);
  const again = await answer("accept", at, "Otro nombre"); assert.deepEqual([again.ok, again.repeated, again.at], [true, true, r.at]);
  assert.deepEqual(await row(id), { status: "accepted", a: true, d: false, total: 1000 });
  const [saved, ...rest] = await many("select * from quote_answers"); assert.equal(rest.length, 0);
  assert.deepEqual([saved.name, saved.source, saved.snapshot.total, saved.snapshot.items[0].unit_price], ["Ana Mora", "link", 1000, 1000]);
  assert.equal(new Date(saved.version).getTime(), new Date(at).getTime());
  for (const secret of [PHONE, MAIL, ID]) assert.ok(!JSON.stringify(saved.snapshot).includes(secret));
  assert.equal((await answer("decline", at)).reason, "answered");
  // What was accepted does not change; the rest of the row does.
  await assert.rejects(db.query("update quotes set total=1 where id=$1", [id]), { code: "23514" }); await db.query("update quotes set client_name='Ana M.' where id=$1", [id]);
});

test("not interested needs no name, and it is an answer like the other", async () => {
  const id = await quote(), at = await seen(id), r = await answer("decline", at, null); assert.equal(r.ok, true); assert.deepEqual(await row(id), { status: "declined", a: false, d: true, total: 1000 });
  assert.equal((await answer("decline", at, null)).repeated, true); assert.equal((await answer("accept", await seen(id))).reason, "answered");
});

test("a quote that changed is not accepted with the page of before", async () => {
  const id = await quote(), old = await seen(id); await db.query("update quotes set total=5000,updated_at=clock_timestamp() where id=$1", [id]);
  assert.equal((await answer("accept", old)).reason, "changed"); assert.equal((await row(id)).status, "sent"); assert.equal((await answer("accept", await seen(id))).ok, true);
  assert.equal(await v("(select (snapshot->>'total')::int from quote_answers)"), 5000);
});

test("without the link, expired, withdrawn, deleted, suspended or of an account: it is not answered", async () => {
  const id = await quote(), at = await seen(id), is = async (reason, change, back) => { await db.exec(change); assert.equal((await answer("accept", await seen(id))).reason, reason, change); await db.exec(back); };
  assert.equal((await answer("accept", at, "Ana", "zzzzzzzzzzzz")).reason, "not_found"); assert.equal((await answer("accept", at, "Ana", null)).reason, "not_found"); assert.equal((await answer("otra", at)).reason, "not_found");
  await is("withdrawn", "update quotes set status='withdrawn'", "update quotes set status='sent'"); await is("expired", "update quotes set valid_until='2020-01-01'", "update quotes set valid_until=quote_today()");
  await is("not_found", "update quotes set deleted_at=now()", "update quotes set deleted_at=null"); await is("unavailable", `update professionals set is_banned=true where id='${PRO}'`, "update professionals set is_banned=false");
  await is("unavailable", `update profiles set is_disabled=true where id='${OWNER}'`, "update profiles set is_disabled=false"); await is("account", `update quotes set client_id='${CLIENT}'`, "update quotes set client_id=null");
  assert.equal(await v("(select count(*)::int from quote_answers)"), 0); assert.equal((await answer("accept", await seen(id))).ok, true, "valid until today is still valid today");
});

test("a short code of before is read, and not answered", async () => { const id = await quote({ public_code: "abcdefgh" }); assert.equal((await answer("accept", await seen(id), "Ana", "abcdefgh")).reason, "not_found"); });

test("the business writes down that the client accepted, marked as such, and takes it back; another account cannot", async () => {
  const id = await quote(); for (const action of ["accept", "undo"]) { assert.equal((await mine(id, action, OTHER)).reason, "not_found"); assert.equal((await mine(id, action, CLIENT)).reason, "not_found"); }
  assert.equal((await mine(id, "accept")).ok, true); assert.equal((await mine(id, "accept")).repeated, true); assert.equal((await row(id)).status, "accepted");
  assert.deepEqual(await one("select source,method,name from quote_answers"), { source: "business", method: "phone", name: null });
  assert.equal((await answer("accept", await seen(id))).ok, true, "the client who taps later finds it accepted"); assert.equal(await v("(select count(*)::int from quote_answers)"), 1);
  assert.equal((await mine(id, "undo")).ok, true); assert.equal((await mine(id, "undo")).repeated, true); assert.deepEqual(await row(id), { status: "sent", a: false, d: false, total: 1000 });
  assert.equal((await answer("accept", await seen(id))).ok, true); assert.equal((await mine(id, "undo")).reason, "answered", "what the client answered is not undone"); assert.equal((await row(id)).status, "accepted");
});

test("with a job made of it, what the business wrote down stays", async () => {
  const id = await quote(); await mine(id, "accept"); await db.query(`insert into pro_quote_links(user_id,"quoteId","clientId") values($1,$2,'cli-1')`, [OWNER, id]);
  await db.query(`insert into pro_work(user_id,id,client,service,stage,start,"end","clientId",cancelled,"externalQuoteId") values($1,'w','Ana','Pintura','scheduled','2028-02-27T08:00:00-06:00','2028-02-27T09:00:00-06:00','cli-1',false,$2)`, [OWNER, id]);
  assert.equal((await mine(id, "undo")).reason, "in_use"); await db.exec("update pro_work set cancelled=true"); assert.equal((await mine(id, "undo")).ok, true);
});

const issuer = { issuerName: "Empresa", issuerIdType: "", issuerId: "", issuerEmail: "", issuerPhone: "", issuerAddress: "", issuerActivity: "" }, EST = "00000000-0000-4000-8000-0000000000e1";
const save = async (revision = 0, price = 100000, validUntil = null) => {
  const ctx = await v("pro_private_estimate_context($1,$2,$3,$4)", OWNER, revision ? EST : null, ...(await source()));
  await v("pro_private_estimate_mutate($1,$2)", OWNER, { action: "save", actionId: crypto.randomUUID(), estimateId: EST, revision, clientId: ctx.client.id, clientFingerprint: ctx.clientFingerprint, refreshClient: false, source: ctx.source, issuer, title: "Cocina", notes: "", currency: "CRC", validUntil, lines: [{ id: crypto.randomUUID(), description: "Muebles", unit: "u", qtyMilli: 1000, unitPriceCents: price, discountBps: 0, taxBps: 0, catalogProductId: null }] });
};
const source = async () => { if (!(await one("select 1 from pro_work where id='w1'"))) await db.query(`insert into pro_work(user_id,id,client,service,stage,start,"end","clientId",cancelled) values($1,'w1','Ana Mora','Cocina','scheduled','2028-02-27T08:00:00-06:00','2028-02-27T09:00:00-06:00','cli-1',false)`, [OWNER]); return ["work", "w1"]; };
const share = (n, revision = 1, mail = null, who = OWNER) => v("pro_estimate_link_publish($1,$2,$3,$4,$5)", who, EST, revision, LINK(n), mail), page = (n) => v("pro_estimate_link_read($1)", LINK(n));
const reply = async (n, action = "accept", at, name = "Ana") => v("pro_estimate_link_answer($1,$2,$3,$4)", LINK(n), action, at ?? (await page(n))?.seen, name), own = (id, action, who = OWNER) => v("pro_estimate_business_answer($1,$2,$3,'whatsapp')", who, id, action);

test("Mi negocio: a link without an e-mail or a code; the same quote keeps its link; another account cannot make it", async () => {
  await save(); await assert.rejects(share(1, 1, null, OTHER), { code: "P0002" }); await assert.rejects(share(1, 1, null, CLIENT), { code: "42501" }); await assert.rejects(share(1, 9), { code: "40001" }); await assert.rejects(share(1, 1, "no es"), { code: "22023" });
  const a = await share(1), b = await share(2, 1, " Ana@Example.test "); assert.deepEqual([a.created, a.code, b.created, b.code, b.publicationId], [true, LINK(1), false, LINK(1), a.publicationId]);
  assert.equal(await v("(select email from pro_estimate_links)"), MAIL); assert.equal(await v("(select count(*)::int from pro_private_estimate_publication_invites)"), 0);
  const p = await page(1); assert.deepEqual([p.open, p.status, p.content.totalCents, p.content.customerName, p.content.issuer, p.content.customer], [true, "awaiting_claim", 100000, "Ana Mora", undefined, undefined]); assert.equal(await page(9), null);
  // Nobody makes it theirs with the code of before.
  await assert.rejects(v("pro_private_estimate_publication_mutate($1,$2,$3,$4)", CLIENT, { action: "claim", actionId: crypto.randomUUID(), codeHash: await v("encode(sha256(convert_to('link:'||$1::text,'UTF8')),'hex')", a.publicationId) }, "a".repeat(64), "link@invalid.invalid"), { code: "P0002" });
});

test("Mi negocio: accepted by the link, it goes on to the job by the usual way, and it is of that version", async () => {
  await save(); const { publicationId } = await share(1), old = (await page(1)).seen;
  assert.equal((await reply(1, "accept", "1.x")).reason, "changed"); assert.equal((await reply(1, "accept", old, " ")).reason, "name"); assert.equal((await reply(9, "accept", old)).reason, "not_found");
  await save(1, 200000); await share(2, 2); assert.equal((await reply(1, "accept", old)).reason, "changed"); assert.equal((await page(1)).status, "superseded");
  const r = await reply(2); assert.deepEqual([r.ok, r.repeated, r.owner, r.title], [true, false, OWNER, "Cocina"]); assert.equal((await reply(2)).repeated, true); assert.equal((await reply(2, "decline")).reason, "answered");
  const list = await v("pro_private_estimate_publication_list($1,'owner',null,$2)", OWNER, EST); assert.deepEqual(list.items.map((x) => x.status), ["accepted", "superseded"]);
  const evidence = await v("pro_private_estimate_work_source($1,$2)", OWNER, r.id); assert.equal(Number(evidence.totalCents), 200000); assert.notEqual(r.id, publicationId);
  await assert.rejects(share(3, 2), { code: "PT409" }); assert.equal(await v("(select (snapshot->>'totalCents')::int from quote_answers)"), 200000);
});

test("Mi negocio: expired, withdrawn, closed or without the tools, it is not answered", async () => {
  await save(0, 1000, "2099-01-01"); await share(1); const is = async (reason, change, back) => { await db.exec(change); assert.equal((await reply(1)).reason, reason, change); await db.exec(back); };
  await is("unavailable", `update profiles set is_disabled=true where id='${OWNER}'`, "update profiles set is_disabled=false"); await is("unavailable", `update professionals set is_banned=true where profile_id='${OWNER}'`, "update professionals set is_banned=false");
  await is("withdrawn", "update pro_private_estimate_publication_states set status='withdrawn'", "update pro_private_estimate_publication_states set status='awaiting_claim'");
  await db.exec("create or replace function pro_private_work_tools_enabled(p_actor uuid) returns boolean language sql as $$select false$$"); assert.equal((await page(1)).open, false); assert.equal((await reply(1)).reason, "unavailable");
  await db.exec("create or replace function pro_private_work_tools_enabled(p_actor uuid) returns boolean language sql as $$select pro_entitled(p_actor)$$");
  assert.equal((await reply(1, "decline", undefined, null)).ok, true); assert.equal((await reply(1)).reason, "answered"); assert.equal((await share(2)).created, true, "after a no, it can be sent again");
});

test("Mi negocio: expired by its own date", async () => { await save(0, 1000, "2020-01-01"); await share(1); assert.equal((await reply(1)).reason, "expired"); });

test("Mi negocio: the business writes it down and takes it back; another account cannot; with the job made, it stays", async () => {
  await save(); const { publicationId: id } = await share(1); assert.equal((await own(id, "accept", OTHER)).reason, "not_found"); await assert.rejects(own(id, "accept", CLIENT), { code: "42501" });
  assert.equal((await own(id, "accept")).ok, true); assert.equal((await own(id, "accept")).repeated, true); await v("pro_private_estimate_work_source($1,$2)", OWNER, id);
  assert.equal((await own(id, "undo")).ok, true); assert.equal((await page(1)).status, "awaiting_claim"); assert.equal((await reply(1)).ok, true); assert.equal((await own(id, "undo")).reason, "answered");
  assert.deepEqual((await v("pro_private_estimate_publication_history($1,$2)", OWNER, id)).items.map((x) => [x.action, x.actorSide]), [["accept", "client"], ["undo_accept", "owner"], ["accept", "client"], ["publish", "owner"]]);
});

test("only the server asks; and it can be taken away and put back, with what was answered still answered", async () => {
  const id = await quote(); await answer("accept", await seen(id)); await db.exec("grant usage on schema public to anon,authenticated");
  for (const role of ["anon", "authenticated"]) { await db.exec(`set role ${role}`); for (const sql of ["select * from quote_answers", "select * from pro_estimate_links", `select quote_link_answer('${CODE}','accept',now(),'Ana')`, `select pro_estimate_link_read('${LINK(1)}')`]) await assert.rejects(db.query(sql), { code: "42501" }, `${role} ${sql}`); await db.exec("reset role"); }
  await db.exec(await text(UNDO)); assert.equal((await row(id)).status, "accepted"); await db.query("update quotes set total=2 where id=$1", [id]); await db.exec(await text(UNDO)); await db.exec(await text(FILE)); assert.equal((await answer("accept", await seen(id))).reason, "answered");
});
