// Run: node --test tests/direct-chat/lista-mensajes-d1.test.mjs      (LIST_COUNT=1 prints what an hour asks)
// The list of Mensajes from the copies in D1, of the moment (docs/infra/lista-mensajes-d1.md): the real chat routes over the real tables and functions of
// _chat.mjs, 826 and 853 as shipped, and the real tables of D1. After every change of anybody, both lists of each person must be the ones that Supabase gives at
// that instant, whoever answers. Never a hosted database.
import assert from "node:assert/strict";
import { SQL926, aplicar0071, enLaFuente, sinLoRetirado } from "./_fuente.mjs";
import test, { beforeEach } from "node:test";
import { transformSync } from "esbuild";
import { ANA, BETO, C1, C2, CARLA, HOST, PRO_BETO, PRO_CARLA, SOURCE, STUBS, app, asked, bundle, call, client, count, fill, many, minute, on as copyOn, part, pg, read, rpc, send, settle, sorted, thread, uid } from "./_chat.mjs";

const outside = part(read("src/lib/direct-chat/outside-app-notify.ts"), /export async function usersWithFreshPush[\s\S]*?\n\}/).replace("DIAS_DE_APP_VIVA", "30");
STUBS["@/lib/direct-chat/outside-app-notify"] = `${transformSync(`type AdminDb=any;${outside}`, { loader: "ts" }).code}\nexport const notifyRecipientOutsideApp=async()=>{};`;
STUBS["@/lib/realtime/emitir"] += "export const avisarMensajePorId=()=>{};";
STUBS["@/lib/session/own-rows"] = "export const ownWriter=async(r)=>({db:globalThis.__db,userId:globalThis.__who.id,body:await r.json()}),ownReader=ownWriter,ownRowsReader=ownWriter,ownValues=(b)=>b.values??b,ownJson=(b)=>Response.json(b),ownDbFail=()=>new Response('{}',{status:500}),ownDbFailWithCode=ownDbFail,ownFail=ownDbFail,isUuid=()=>true;";
STUBS["@/lib/session/bar-copy"] = "export const barAccount=async()=>null;";
const mod = await bundle("export * from './src/lib/direct-chat/lista-copia';export * from './src/lib/direct-chat/sin-leer-copia';export * from './src/lib/projects/project-conversation';export * as profile from './src/app/api/me/profile/route';export * as professional from './src/app/api/me/professional/route';");
delete STUBS["@/lib/session/own-rows"];// the routes of the chat keep theirs
const V = ["PEOPLE_D1_SYNC", "PEOPLE_D1_READ", "REQUESTS_D1_SYNC", "REQUESTS_D1_READ", "CHAT_UNREAD_D1"], EVERYONE = [ANA, BETO, CARLA], P1 = uid(500), P2 = uid(501), T1 = uid(600), QUEUE = "direct_conversations";
const sql = () => globalThis.__d1.sql, set = (k, v, area = "personas") => sql().prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k), scope = (v) => set("scope", v);
const admin = async (text) => { await pg.exec("reset role"); try { await pg.exec(text); } finally { await pg.exec("set role service_role"); } };
const KINDS = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
beforeEach(async () => {
  V.forEach((k) => delete process.env[k]); delete process.env.CHAT_LEAN_REREAD;
  const more = (t) => Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `add column if not exists ${c} ${/_at$/.test(c) ? "timestamptz" : KINDS[k]}`).join();
  // The tables of 809 are of the directory; only its functions matter here.
  await admin(`${app.AREAS.resenas.tables.map((t) => `create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${KINDS[k]}`)});`).join("")}`); await admin(read("supabase/migrations/809_review_copies.sql"));
  await admin(`alter table projects ${more("projects")};alter table proposals ${more("proposals")};
   create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,token text,is_active boolean default true,last_seen_at timestamptz default now());grant all on user_push_tokens to service_role;`);
  await admin(read("supabase/migrations/826_request_copies.sql"));
  await admin(part(read("supabase/migrations/813_business_copies.sql"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/)); await admin(part(read("supabase/migrations/848_bar_copies.sql"), /create or replace function public\.area_sync_pending[\s\S]*?\nend \$\$;/));
  await admin(read("supabase/migrations/853_chat_people_copies.sql")); await admin(SQL926);
  for (const f of ["0016_requests", "0037_chat_unread", "0039_chat_people"]) sql().exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  aplicar0071(sql());
  await admin(`insert into projects(id,client_id,title,status) values('${P1}','${ANA}','Puerta nueva','open'),('${P2}','${ANA}','Pintar','closed');insert into proposals(id,status) values('${T1}','sent');
   update direct_conversations set project_id='${P1}',proposal_id='${T1}',contexts='[{"projectId":"${P1}","proposalId":"${T1}","title":"a"},{"projectId":"${P2}","at":"2026-01-01"},{"title":"sola"}]' where id='${C1}';
   insert into user_push_tokens(user_id,token,last_seen_at) values('${BETO}','secreto',now()),('${ANA}','secreto-2',now()-interval '40 days');`);
  asked.length = 0;
});
const copyAll = async () => { for (const a of ["chat", "solicitudes", "personas"]) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST)).reason, undefined); };
const on = async () => { await copyOn(); V.forEach((k) => { process.env[k] = "1"; }); await fill("solicitudes"); await fill("personas"); scope("all"); await copyAll(); asked.length = 0; };
const ARCHIVE = "?status=archived";
const list = async (who, query = "") => { asked.length = 0; const r = await call(who, "chat", "GET", { query }); assert.equal(r.status, 200); return { rows: r.conversations, asked: asked.filter((t) => t !== "profiles" && t !== "professionals") }; };
/** The same request answered by Supabase. */
const real = async (who, query = "") => { process.env.CHAT_UNREAD_D1 = "0"; const later = globalThis.__later.length; try { const db = globalThis.__db; globalThis.__db = { ...db, from: (t) => { const q = db.from(t), u = q.update; q.update = (v) => ("delivered_at" in v ? db.from("direct_messages").select("id").is("id", null) : u(v)); q.update.length; return q; } }; const r = await list(who, query); globalThis.__db = db; return r.rows; } finally { process.env.CHAT_UNREAD_D1 = "1"; void later; } };
/** The unread number of the OTHER person, and when they last touched it, travel in the row and nobody shows them: they may be a minute behind. */
const shown = (who) => (c) => ({ ...c, updated_at: null, client_unread_count: c.client_id === who ? c.client_unread_count : null, professional_unread_count: c.client_id === who ? null : c.professional_unread_count });
const canon = (v) => JSON.parse(JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)));
/** Every list is right; how many of the six D1 gave. */
const right = async (what) => { let copied = 0; for (const who of EVERYONE) for (const query of ["", ARCHIVE]) { const truth = await real(who, query), r = await list(who, query); assert.deepEqual(canon(r.rows.map(shown(who))), canon(truth.map(shown(who))), `${what}: ${who.slice(-1)} ${query}`); if (!r.asked.includes(QUEUE)) copied++; } return copied; };
/** The list as the inbox keeps it up to date: the real module of the browser, one tab per person. */
const tabs = new Map(), tab = async (who) => { if (!tabs.has(who)) tabs.set(who, await bundle(`export * from './src/lib/direct-chat/nombres-cliente';/*${who}*/`)); return tabs.get(who); };
const poll = async (who, query = "", quiet = true) => {
  asked.length = 0; const urls = [], { json } = await (await tab(who)).pedirLista(`/api/direct-chat${query}`, query || "open", quiet, async (url) => { urls.push(url); const r = await call(who, "chat", "GET", { query: url.slice("/api/direct-chat".length) }); return { ok: r.status === 200, json: async () => r }; });
  return { rows: json.conversations, asked: [...asked], names: asked.filter((t) => t === "profiles" || t === "professionals").length, urls };
};
const ahead = async (ms, work) => { const now = Date.now; Date.now = () => now() + ms; try { return await work(); } finally { Date.now = now; } };
/** The copy of the minute, begun long enough after the last change. */
const minutes = async () => { await ahead(2 * 60_000, copyAll); for (const a of ["chat", "solicitudes", "personas"]) set("fresh_at", Date.now(), a); sql().exec("delete from chat_unread_marks"); };

test("the columns are the same in the three places, and only what the list already shows is copied", async () => {
  await on(); const spec = Object.keys(app.TABLES.chat_people).sort();
  assert.deepEqual((await many("select column_name c from information_schema.columns where table_name='chat_people'")).map((r) => r.c).sort(), [...spec, ...app.WITHDRAWN_COLUMNS.chat_people].sort());
  // Neither the name nor the number leaves the database.
  assert.deepEqual((await many("select cols from area_sync_tables where tbl='chat_people'"))[0].cols.toSorted(), spec); assert.ok(!/Ana|Beto|Carla|full_name|whatsapp/.test(JSON.stringify(sql().prepare("select * from chat_people").all().map((r) => ({ ...r, business_name: null, slug: null })))));
  assert.deepEqual(sql().prepare("select name from pragma_table_info('chat_people')").all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), spec);
  const same = async () => assert.deepEqual(sorted(sql().prepare("select * from chat_people").all().map((r) => app.decodeRow("chat_people", r))), sorted((await many("select to_jsonb(t) j from chat_people t")).map((r) => sinLoRetirado(app.WITHDRAWN_COLUMNS, "chat_people", r.j))));
  await same(); assert.equal(sql().prepare("select count(*) n from chat_people").get().n, 3); assert.ok(!/secreto|T\d\d:/.test(JSON.stringify(sql().prepare("select * from chat_people").all())));
  // Without a conversation, nothing of that account travels; with the first one, it does.
  const D = uid(4); await admin(`insert into auth.users values('${D}');insert into profiles(id,full_name) values('${D}','Dora')`); await copyAll(); await same(); assert.equal(sql().prepare("select count(*) n from chat_people").get().n, 3);
  await admin(`insert into direct_conversations(id,client_id,professional_id,professional_profile_id) values('${uid(103)}','${D}','${PRO_BETO}','${BETO}')`); await copyAll(); await same(); assert.equal(sql().prepare("select count(*) n from chat_people").get().n, 4);
  const E = uid(6); await admin(`insert into auth.users values('${E}');insert into profiles(id,full_name) values('${E}','Eva');insert into professionals(id,profile_id) values('${uid(16)}','${E}')`); await copyAll(); await admin(`insert into direct_conversations(client_id,professional_id,professional_profile_id) values('${ANA}','${uid(16)}','${E}')`); await copyAll(); await same();
  await admin(`update professionals set public_business_name_only=true where id='${PRO_BETO}';update professionals set profile_id='${D}' where id='${PRO_CARLA}';update user_push_tokens set is_active=false where user_id='${BETO}';delete from user_push_tokens where user_id='${ANA}'`); await copyAll(); await same();
  await admin(`delete from auth.users where id='${D}'`); await copyAll(); await same();
});

test("off, in every way of being off: the same questions and the same answer as today, and D1 is not read for the list", async () => {
  const today = []; for (const who of EVERYONE) today.push(await list(who)); await on();
  for (const off of [() => { process.env.CHAT_UNREAD_D1 = "0"; }, () => { process.env.PEOPLE_D1_READ = "0"; }, () => { process.env.PEOPLE_D1_SYNC = "0"; }, () => { process.env.REQUESTS_D1_SYNC = "0"; }, () => scope("off"), () => { process.env.CHAT_D1_READ = "0"; }]) {
    off(); for (const [i, who] of EVERYONE.entries()) { const r = await list(who); assert.deepEqual(canon(r.rows), canon(today[i].rows)); assert.ok(r.asked.includes(QUEUE)); }
    [...V, "CHAT_D1_READ"].forEach((k) => { process.env[k] = "1"; }); scope("all"); assert.ok(!(await list(CARLA)).asked.includes(QUEUE), "and back");
  }
});

test("an hour with the list open: what it asks today and from D1", async () => {
  await many("update direct_messages set delivered_at=now()");
  const hour = async (who) => { let n = 0; for (let i = 0; i < 30; i++) { await call(who, "chat", "GET", {}); } n = asked.length; asked.length = 0; return n; };
  asked.length = 0; const today = await hour(ANA); await on(); assert.equal(await right("start"), 6); asked.length = 0; const now = await hour(ANA);
  if (process.env.LIST_COUNT) process.stdout.write(`${JSON.stringify({ today, now })}\n`);
  let kept = 0; for (let i = 0; i < 30; i++) kept += (await poll(ANA, "", i > 0)).asked.length; if (process.env.LIST_COUNT) process.stdout.write(`${JSON.stringify({ kept })}\n`); assert.equal(kept, 62, "the names only when it opens");
  asked.length = 0; await call(ANA, "chat", "GET", {}); assert.deepEqual([...new Set(asked)], ["profiles", "professionals"], "whether the account is open, and how these people are called"); assert.deepEqual([today, now], [210, 120]);
});

test("of the moment: after each change of anybody, both lists of each person are the ones of Supabase at that instant", async () => {
  await on(); assert.equal(await right("start"), 6);
  const patch = (who, body) => call(who, "chat", "PATCH", { body: { conversationId: C1, ...body } }), last = async (b) => (await many("select id from direct_messages where body=$1", [b]))[0].id;
  const edit = async (route, who, body) => { globalThis.__who = { id: who }; const r = await mod[route].PATCH(new Request("https://site.test/x", { method: "PATCH", body: JSON.stringify(body) })); await settle(); return r; };
  const steps = {
    "a message": () => send(ANA, { conversationId: C1, message: "uno" }), "an answer": () => send(BETO, { conversationId: C1, message: "dos" }), "opened": () => thread(ANA, C1, false), "in the other one": () => send(CARLA, { conversationId: C2, message: "arriba" }),
    "edited": async () => call(BETO, "message", "PATCH", { body: { messageId: await last("dos"), body: "dos bien" } }), "taken back": async () => call(BETO, "message", "DELETE", { body: { messageId: await last("dos bien"), scope: "everyone" } }),
    "marked as unread": () => patch(ANA, { read: false }), "marked as read": () => patch(ANA, { read: true }), "archived": () => patch(ANA, { status: "archived" }), "archived by the other": () => patch(BETO, { status: "archived" }), "out": () => patch(ANA, { status: "open" }),
    "deleted": () => call(ANA, "chat", "DELETE", { body: { conversationId: C1 } }), "back from the profile": () => call(ANA, "chat", "POST", { body: { professionalId: PRO_BETO, openConversation: true } }), "with another subject": () => call(ANA, "chat", "POST", { body: { professionalId: PRO_BETO, openConversation: true, contextTitle: "Otro tema" } }),
    "deleted by the other": () => call(BETO, "chat", "DELETE", { body: { conversationId: C1 } }), "back with a message": () => send(ANA, { conversationId: C1, message: "otra vez" }),
    "blocked": () => patch(BETO, { action: "block_and_report", reason: "abuso" }), "unblocked": () => patch(BETO, { action: "unblock" }), "blocked from the profile": () => call(ANA, "block", "POST", { body: { profileId: BETO, reason: "x" } }), "unblocked from the profile": () => call(ANA, "block", "DELETE", { query: `?profileId=${BETO}` }), "opened again": () => patch(ANA, { action: "unblock" }).then(() => ({ status: 200 })),
    "a new one, with nothing written": () => call(BETO, "chat", "POST", { body: { professionalId: PRO_CARLA, openConversation: true } }), "and its first message": async () => send(BETO, { conversationId: (await many(`select id from direct_conversations where client_id='${BETO}'`))[0].id, message: "primero" }),
    "from a request": async () => { const c = await mod.ensureProjectConversation(client("admin"), { clientId: ANA, professionalId: PRO_CARLA, professionalProfileId: CARLA, projectId: P2, title: "Pintar" }); await right("the request"); await mod.postCardMessage(client("admin"), { conversationId: c.id, senderId: CARLA, body: "Propuesta", card: { type: "proposal" } }); return { status: 200 }; },
    "a name and a photo": () => edit("profile", ANA, { full_name: "Ana Mora", avatar_url: "https://x.test/a.png" }), "only the name": () => edit("profile", ANA, { full_name: "Ana M." }), "the business": () => edit("professional", BETO, { id: PRO_BETO, values: { business_name: "Taller B" } }), "its WhatsApp": () => edit("professional", BETO, { id: PRO_BETO, values: { whatsapp: "8888-1111" } }),
  };
  // The tabs that were open all along say the same, and show a change of a name as soon as it is saved.
  const open = async (what) => { for (const who of EVERYONE) for (const query of ["", ARCHIVE]) assert.deepEqual(canon((await poll(who, query)).rows.map(shown(who))), canon((await real(who, query)).map(shown(who))), `${what}, open: ${who.slice(-1)} ${query}`); };
  for (const [name, step] of Object.entries(steps)) { await open("before"); assert.equal((await step()).status, 200, name); await open(name); await right(name); await copyAll(); await right(`${name}, a copy later`); await minutes(); assert.equal(await right(`${name}, minutes later`), 6, name); }
});

test("what only the database changes arrives with the copy of the minute: names, requests, the app, a deleted account", async () => {
  await on(); for (const change of [`update profiles set full_name='Carla R' where id='${CARLA}'`, `update professionals set public_business_name_only=true,business_name='Solo Carla' where id='${PRO_CARLA}'`, `update projects set status='done',title='Otra' where id='${P1}'`, `update proposals set status='accepted' where id='${T1}'`, `delete from projects where id='${P2}'`, `insert into user_push_tokens(user_id) values('${CARLA}')`, `update user_push_tokens set is_active=false where user_id='${BETO}'`, `delete from auth.users where id='${CARLA}'`]) { await admin(change); await minutes(); assert.equal(await right(change), 6, change); }
  // With only the business name chosen, the name of the person never reaches the other side.
  await admin(`update professionals set public_business_name_only=true where id='${PRO_BETO}'`); await minutes(); const [c] = (await list(ANA)).rows; assert.deepEqual([c.professionals.profiles.full_name, c.professionals.public_business_name_only], ["Taller Beto", undefined]);
});

test("while a change is on its way Supabase answers those two; the new conversation is noted before it exists", async () => {
  await on(); await mod.avisarCambio([ANA, BETO]); assert.deepEqual([(await list(ANA)).asked.includes(QUEUE), (await list(BETO)).asked.includes(QUEUE), (await list(CARLA)).asked.includes(QUEUE)], [true, true, false]); await minutes();
  const db = globalThis.__db; let at = null; globalThis.__db = { ...db, from: (t) => { const q = db.from(t); if (t === QUEUE) { const i = q.insert; q.insert = (v) => { at = sql().prepare("select person from chat_unread_marks").all().map((r) => r.person).sort(); return i(v); }; } return q; } };
  assert.equal((await call(BETO, "chat", "POST", { body: { professionalId: PRO_CARLA, openConversation: true } })).created, true); globalThis.__db = db; assert.deepEqual(at, [BETO, CARLA]); await right("new");
});

test("many at once with the lists read in between: never without a message that was already saved", async () => {
  await on(); let saved = 0, seen = 0, stop = false;
  const work = Array.from({ length: 12 }, (_, i) => mod.avisarCambio([ANA, BETO]).then(async (a) => { await rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: BETO, p_body: `m${i}`, p_attachment_urls: [] }); saved++; await mod.cambioHecho(a, true); }));
  const start = Number((await many(`select client_unread_count n from ${QUEUE} where id='${C1}'`))[0].n) - saved;
  const watch = (async () => { while (!stop) { const before = saved, l = await mod.listaDeLaCopia(globalThis.__db, ANA, false); if (l) { seen++; assert.ok(Number(l.conversaciones.find((c) => c.id === C1).client_unread_count) >= start + before); } await new Promise((r) => setTimeout(r, 1)); } })();
  await Promise.all(work); await settle(); for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 1)); stop = true; await watch; assert.ok(seen > 0); assert.equal(await right("end"), 6);
});

test("what arrived is marked as delivered once, only where something is unread, and the others are told", async () => {
  await many(`update direct_messages set delivered_at=null`); await many(`update direct_conversations set client_unread_count=0 where id='${C2}'`); await on();
  const left = (c) => count(`select count(*) n from direct_messages where delivered_at is null and sender_id<>'${ANA}' and conversation_id='${c}'`);
  assert.deepEqual((await list(ANA)).asked, ["direct_messages"]); assert.deepEqual([await left(C1), await left(C2)], [0, 1], "as today"); await minutes(); assert.deepEqual((await list(ANA)).asked, []); assert.equal(await count(`select count(*) n from direct_messages where delivered_at is null and sender_id='${ANA}'`), 2, "never their own");
});

test("any doubt is for Supabase: an area old, incomplete, held or of another database; somebody missing; the day of the limit; D1 down", async () => {
  await on(); const doubt = async (name, make, undo) => { await make(); const truth = await real(ANA), r = await list(ANA); assert.deepEqual(canon(r.rows), canon(truth), name); assert.ok(r.asked.includes(QUEUE), name); await undo(); assert.ok(!(await list(ANA)).asked.includes(QUEUE), `${name}, and back`); };
  for (const a of ["chat", "personas", "solicitudes"]) for (const [k, bad, good] of [["fresh_at", Date.now() - 3 * 60_000 - 2000, Date.now()], ["complete", 0, 1], ["hold", 5, 0], ["source", "other.supabase.co", HOST]]) await doubt(`${a} ${k}`, () => set(k, bad, a), () => set(k, good, a));
  const person = (text) => sql().prepare(`update chat_people set ${text}`).run();
  const row = sql().prepare("select * from chat_people where id=?").get(BETO), day = row.seen_on, limit = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  await doubt("the day of the limit", () => person(`seen_on='${limit}' where id='${BETO}'`), () => person(`seen_on='${day}' where id='${BETO}'`)); await doubt("too long", () => person(`whole=0 where id='${BETO}'`), () => person(`whole=1 where id='${BETO}'`));
  for (const who of [ANA, BETO]) await doubt(`missing ${who.slice(-1)}`, () => person(`id='x${who}',professional_id=professional_id where id='${who}'`), () => person(`id='${who}' where id='x${who}'`));
  await doubt("the professional profile is of another", () => person(`professional_id='${uid(99)}' where id='${BETO}'`), () => person(`professional_id='${PRO_BETO}' where id='${BETO}'`));
  sql().exec("alter table chat_unread_marks rename to gone"); assert.ok((await list(CARLA)).asked.includes(QUEUE)); const batch = globalThis.__d1.batch; globalThis.__d1.batch = async () => { throw new Error("D1 down"); }; assert.deepEqual(canon((await list(CARLA)).rows), canon(await real(CARLA))); globalThis.__d1.batch = batch;
});

test("a change of a name does not stay without its note; writing, registering and opening the app never fail because of one", async () => {
  await on(); await admin("alter table area_sync_log add constraint no check(area<>'personas') not valid"); const tried = async (q) => admin(q).then(() => true, () => false);
  assert.equal(await tried(`update profiles set full_name='x' where id='${ANA}'`), false); assert.equal(await tried(`update professionals set public_business_name_only=true where id='${PRO_BETO}'`), false); assert.equal(await tried(`update professionals set verification='x'`), false);
  assert.equal(await tried(`insert into user_push_tokens(user_id) values('${CARLA}')`), true); assert.equal(await tried(`insert into auth.users values('${uid(5)}');insert into profiles(id) values('${uid(5)}');insert into professionals(id,profile_id) values('${uid(15)}','${uid(5)}');insert into direct_conversations(client_id,professional_id,professional_profile_id) values('${ANA}','${uid(15)}','${uid(5)}')`), true);
  assert.equal(await tried(`update profiles set confirmaciones_de_lectura=false where id='${ANA}'`), true, "nothing of the list changes");
});

test("suspended, the conversation goes on as it was, without the WhatsApp of the professional, from the copy, from Supabase and when it is opened", async () => {
  await on(); await many("update direct_messages set delivered_at=now()"); await minutes(); const its = async () => { const rows = [...(await list(ANA)).rows, ...await real(ANA), (await call(ANA, "chat", "GET", { query: `?id=${C1}` })).conversation].filter((c) => c.professional_id === PRO_BETO); assert.ok(rows.length >= 3); assert.ok(!/is_banned/.test(JSON.stringify(rows))); return rows; };
  await its(); /* opening it marks what was read */ const before = await its(), questions = asked.length; assert.ok(before.every((c) => c.professional_whatsapp)); await admin(`update professionals set is_banned=true where id='${PRO_BETO}'`);
  const now = await its(); assert.equal(asked.length, questions, "not one question more"); assert.deepEqual(now.map((c) => ({ ...c, professional_whatsapp: null })), before.map((c) => ({ ...c, professional_whatsapp: null }))); assert.ok(now.every((c) => c.professional_whatsapp === null));
});

test("with the account of the professional closed, the conversation goes on as it was, without the WhatsApp of the professional, from the copy, from Supabase and when it is opened", async () => {
  await on(); await many("update direct_messages set delivered_at=now()"); await minutes(); const its = async () => { const rows = [...(await list(ANA)).rows, ...await real(ANA), (await call(ANA, "chat", "GET", { query: `?id=${C1}` })).conversation].filter((c) => c.professional_id === PRO_BETO); assert.ok(rows.length >= 3); assert.ok(!/is_banned|is_disabled/.test(JSON.stringify(rows))); return rows; };
  await its(); /* opening it marks what was read */ const before = await its(), questions = asked.length; assert.ok(before.every((c) => c.professional_whatsapp)); await admin(`update profiles set is_disabled=true where id=(select profile_id from professionals where id='${PRO_BETO}')`);
  const now = await its(); assert.equal(asked.length, questions, "not one question more"); assert.deepEqual(now.map((c) => ({ ...c, professional_whatsapp: null })), before.map((c) => ({ ...c, professional_whatsapp: null }))); assert.ok(now.every((c) => c.professional_whatsapp === null));
  await admin(`update profiles set is_disabled=false where id=(select profile_id from professionals where id='${PRO_BETO}')`); assert.deepEqual(await its(), before);
});

test("the names are read again when somebody of the list changes or is another, and only then; what is sent of them is of nobody else", async () => {
  await on(); await many("update direct_messages set delivered_at=now()"); await minutes(); tabs.clear(); const first = await poll(ANA); assert.equal(first.names, 4); assert.ok(first.rows.some((c) => c.professional_whatsapp)); const again = await poll(ANA); assert.equal(again.names, 2); assert.deepEqual(again.rows, first.rows); assert.equal((await poll(ANA, "", false)).names, 4, "opened again");
  const mark = /nombres=(\w+)/.exec(again.urls[0])[1], raw = async (who, m) => (await call(who, "chat", "GET", { query: `?nombres=${m}` }));
  // Without the names, and never with them inside; the mark of another, or an invented one, is worth nothing.
  const lean = await raw(ANA, mark); assert.equal(lean.mismos, true); assert.ok(lean.conversations.every((c) => c.professional_whatsapp == null && c.client_profile?.full_name == null)); assert.ok(!/Ana|Beto|Carla R|8888/.test(JSON.stringify(sql().prepare("select id,avatar_url,_at,_h from chat_people").all())));
  for (const [who, m] of [[BETO, mark], [CARLA, mark], [ANA, "0".repeat(32)], [ANA, "' or 1=1"]]) { const r = await raw(who, m); assert.equal(r.mismos, undefined); assert.deepEqual(canon(r.conversations.map(shown(who))), canon((await real(who)).map(shown(who)))); }
  // Each change of a person, from the database alone: with the copy of the minute, like the rest of the row before.
  for (const change of [`update profiles set full_name='Beto Nuevo' where id='${BETO}'`, `update professionals set whatsapp='7000-0000' where id='${PRO_BETO}'`, `update professionals set public_business_name_only=true where id='${PRO_BETO}'`, `update professionals set public_business_name_only=false where id='${PRO_BETO}'`]) {
    await admin(change); await minutes(); const r = await poll(ANA); assert.equal(r.names, 4, change); assert.deepEqual(canon(r.rows.map(shown(ANA))), canon((await real(ANA)).map(shown(ANA))), change); assert.equal((await poll(ANA)).names, 2);
  }
  // A name that changes while the list is being read comes, and the next one asks again: the old mark never stays with a name that is older.
  await admin(`update profiles set full_name='Beto Tres' where id='${BETO}'`); await poll(ANA, "", false); await minutes(); assert.equal((await poll(ANA)).names, 4);
  // D1 gone in the middle: Supabase answers all, and nothing that was held is mixed in.
  scope("off"); assert.deepEqual(canon((await poll(ANA)).rows), canon(await real(ANA))); scope("all"); assert.equal((await poll(ANA)).names, 4); assert.equal((await poll(ANA)).names, 2);
  // Two at once, and a tab that lost one: everything is asked again, once.
  const two = await Promise.all([poll(ANA), poll(ANA)]); assert.deepEqual(two[0].rows, two[1].rows);
  // The mark is of one person, also when the two of a conversation see exactly the same; and a conversation more between the same people is another one.
  const markOf = async (who) => (await call(who, "chat", "GET", {})).nombres, pair = (id, client, pro, account) => admin(`insert into direct_conversations(id,client_id,professional_id,professional_profile_id,last_message_at) values('${id}','${client}','${pro}','${account}',now())`);
  await admin(`update direct_conversations set client_archived_at=now() where id='${C2}'`); await minutes(); assert.deepEqual((await list(ANA)).rows.map((c) => c.id), (await list(BETO)).rows.map((c) => c.id)); assert.notEqual(await markOf(ANA), await markOf(BETO));
  await admin(`delete from direct_conversations where id in('${C1}','${C2}')`); await pair(uid(301), BETO, PRO_CARLA, CARLA); await minutes(); await pair(uid(302), CARLA, PRO_BETO, BETO); await minutes(); assert.equal((await list(BETO)).rows.length, 2); const both = await markOf(BETO); await admin(`update direct_conversations set client_archived_at=now() where id='${uid(301)}'`); await minutes(); assert.equal((await list(BETO)).rows.length, 1); assert.notEqual(await markOf(BETO), both);
  (await tab(ANA)).olvidarNombres(); assert.equal((await poll(ANA)).urls[0].includes("nombres"), false);
  const { pedirLista } = await bundle("export * from './src/lib/direct-chat/nombres-cliente';/*lost*/"), answers = [{ conversations: [{ id: "a" }], nombres: "m" }, { conversations: [{ id: "b" }], mismos: true, nombres: "m" }, { conversations: [{ id: "b", professional_whatsapp: "1" }], nombres: "n" }], urls = [];
  const ask = (quiet) => pedirLista("/x?copia=1", "open", quiet, async (u) => { urls.push(u); const j = answers.shift(); return { ok: true, json: async () => j }; }); await ask(false); assert.equal((await ask(true)).json.conversations[0].professional_whatsapp, "1"); assert.deepEqual(urls, ["/x?copia=1", "/x?copia=1&nombres=m", "/x?copia=1"]);
});

test("another account cannot: each list is of the session; nobody, a closed account and a missing second factor get none", async () => {
  await on(); const mine = (await list(CARLA)).rows.map((c) => c.id); assert.deepEqual(mine, [C2]);
  for (const k of ["userId", "user", "client_id", "id_cliente"]) assert.deepEqual((await list(CARLA, `?${k}=${ANA}`)).rows.map((c) => c.id), mine);
  assert.equal((await call(null, "chat", "GET", {})).status, 401); assert.equal((await call({ id: ANA, totp: true, aal: "aal1" }, "chat", "GET", {})).status, 403); await many("update profiles set is_disabled=true where id=$1", [ANA]).catch(() => {}); assert.equal((await call(ANA, "chat", "GET", {})).status, 401);
  assert.equal(await mod.listaDeLaCopia(globalThis.__db, "x' or 1=1--", false), null); assert.deepEqual((await mod.listaDeLaCopia(globalThis.__db, uid(77), false)).conversaciones, []);
});

test("the latest 50 in the same order; and 853 goes back whole", async () => {
  await admin(Array.from({ length: 60 }, (_, i) => `insert into auth.users values('${uid(1000 + i)}');insert into profiles(id,full_name) values('${uid(1000 + i)}','P');insert into professionals values('${uid(2000 + i)}','${uid(1000 + i)}','p${i}','P',false,null);insert into direct_conversations(id,client_id,professional_id,professional_profile_id,last_message_at,created_at) values('${uid(3000 + i)}','${ANA}','${uid(2000 + i)}','${uid(1000 + i)}',${i % 7 ? `now()-interval '${i} minutes'` : "null"},now()-interval '${i} hours');`).join(""));
  await on(); const truth = await real(ANA), r = await list(ANA); assert.equal(r.rows.length, 50); assert.ok(!r.asked.includes(QUEUE)); assert.deepEqual(r.rows.map((c) => c.id), truth.map((c) => c.id));
  await admin(read("docs/infra/rollback/853_chat_people_copies.sql")); assert.equal(await count("select count(*) n from pg_trigger where tgname like 'area_sync_people%'"), 0); assert.equal(await count("select count(*) n from area_sync_state where area='personas'"), 0); await admin(read("supabase/migrations/853_chat_people_copies.sql"));
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /PEOPLE_D1_READ: \$\{\{ vars\.PEOPLE_D1_READ \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"PEOPLE"/);
});
void SOURCE;
