// Run: node --test tests/direct-chat/sin-leer-d1.test.mjs      (UNREAD_COUNT=1 prints what each step asks)
// The number of unread messages from the copy in D1, of the moment (docs/infra/sin-leer-d1.md): the real chat routes over the real tables and
// functions of _chat.mjs, the real tables of D1 (0015, 0037). After every change of anybody the number of each person must be the one that
// Supabase has at that instant, whoever answers. Never a hosted database.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, C2, CARLA, HOST, PRO_BETO, SOURCE, STUBS, asked, bundle, call, client, count, many, minute, on as copyOn, read, rpc, send, settle, thread, uid } from "./_chat.mjs";

STUBS["@/lib/realtime/areas-server"] = "export const areaEncendida=()=>globalThis.__realtime===true;";
STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{(globalThis.__signals??=[]).push([k,...a]);};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje'),avisarMensajePorId=say('mensaje');";
const mod = await bundle("export * from './src/lib/direct-chat/sin-leer-copia';export * from './src/lib/direct-chat/unread-count';export * from './src/lib/projects/project-conversation';");
const EVERYONE = [ANA, BETO, CARLA], V = "CHAT_UNREAD_D1";
const sql = () => globalThis.__d1.sql, scope = (v) => sql().prepare("update chat_unread_state set v=? where k='scope'").run(v), notes = () => sql().prepare("select person,token,at from chat_unread_marks").all();
const state = (k) => sql().prepare("select v from copy_state where area='chat' and k=?").get(k).v, setState = (k, v) => sql().prepare("update copy_state set v=? where area='chat' and k=?").run(String(v), k);
beforeEach(() => { delete process.env[V]; delete process.env.CHAT_LEAN_REREAD; globalThis.__realtime = false; globalThis.__signals = []; sql().exec(read("cloudflare/d1/datos/migrations/0037_chat_unread.sql")); });
const begin = async () => { await copyOn(); process.env[V] = "1"; scope("all"); };
/** What Supabase has right now, as conversacionesSinLeer asks for it. */
const truth = async (who) => Number((await many(`select coalesce(sum(case when client_id=$1 then client_unread_count else professional_unread_count end),0) n from direct_conversations where (client_id=$1 or professional_profile_id=$1) and status<>'blocked'
 and case when client_id=$1 then client_archived_at is null and client_deleted_at is null else professional_archived_at is null and professional_deleted_at is null end`, [who]))[0].n);
/** The number, and what it asked of the tables of the chat. */
const number = async (who) => { asked.length = 0; const r = await call(who, "chat", "GET", { query: "?conteo=1" }); assert.equal(r.status, 200); return { n: r.unread, asked: asked.filter((t) => /^direct_/.test(t)) }; };
const right = async (what) => { let copied = 0; for (const who of EVERYONE) { const real = await truth(who), r = await number(who); assert.equal(r.n, real, `${what}: ${who.slice(-1)}`); if (!r.asked.includes("direct_conversations")) copied++; } return copied; };
/** The clock of the next copies goes on, as when that time passes. */
const later = async (ms, work) => { const now = Date.now; Date.now = () => now() + ms; try { return await work(); } finally { Date.now = now; } };

test("off, in the four ways of being off, the database answers and nothing is noted", async () => {
  const today = []; for (const who of EVERYONE) today.push(await number(who));
  assert.deepEqual(today.map((t) => [t.n, t.asked]), [[2, ["direct_conversations", "direct_messages"]], [2, ["direct_conversations", "direct_messages"]], [0, ["direct_conversations"]]]);
  await copyOn(); await many("update direct_messages set delivered_at=null");
  for (const set of [() => { delete process.env[V]; scope("all"); }, () => { process.env[V] = "0"; }, () => { process.env[V] = "1"; scope("off"); }, () => { scope("all"); process.env.CHAT_D1_READ = "0"; }]) {
    set(); const now = []; for (const who of EVERYONE) now.push(await number(who)); assert.deepEqual(now, today);
    if (process.env[V] !== "1" || process.env.CHAT_D1_READ !== "1") { await send(BETO, { conversationId: C2, message: "x" }); await call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: false } }); await call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: true } }); assert.equal(notes().length, 0); await many("update direct_conversations set client_unread_count=1 where id=$1", [C1]); process.env.CHAT_D1_READ = "1"; }
  }
});

test("on, nothing is asked of Supabase, and what arrived is marked as delivered only once", async () => {
  await begin(); globalThis.__realtime = true;
  const first = await number(ANA); assert.deepEqual([first.n, first.asked], [2, ["direct_messages"]], "what is left to mark, and nothing else");
  assert.equal(await count(`select count(*) n from direct_messages where delivered_at is null and sender_id<>'${ANA}' and conversation_id in('${C1}','${C2}')`), 0);
  assert.deepEqual(globalThis.__signals.map((s) => [s[0], s[1], s[2].que]).sort(), [["avisar", BETO, "recibido"], ["avisar", CARLA, "recibido"]]);
  await minute(); for (let i = 0; i < 3; i++) assert.deepEqual(await number(ANA), { n: 2, asked: [] });
  assert.deepEqual(await number(CARLA), { n: 0, asked: [] });
  const page = await mod.contarMensajesDirectosSinLeer(client("session"), ANA); assert.equal(page, 2); assert.ok(!asked.includes("session:direct_conversations"));
});

test("what is archived is not marked as delivered from here, as today", async () => {
  const left = () => count(`select count(*) n from direct_messages where delivered_at is null and conversation_id='${C1}' and sender_id='${BETO}'`);
  await many("update direct_conversations set client_archived_at=now() where id=$1", [C1]); const n = await left(); assert.ok(n > 0); await number(ANA); assert.equal(await left(), n);
  await many("update direct_messages set delivered_at=null"); await begin(); assert.equal((await number(ANA)).n, 1); assert.equal(await left(), n);
});

test("deleted or archived on their side, each one alone, is not counted; and one that comes back is noted before", async () => {
  await many("update direct_conversations set client_unread_count=3 where id=$1", [C1]); const all = await truth(ANA);
  for (const [i, column] of ["client_archived_at", "client_deleted_at"].entries()) { await many("update direct_conversations set client_deleted_at=null,client_archived_at=null where id=$1", [C1]); await many(`update direct_conversations set ${column}=now() where id=$1`, [C1]); if (i) await minute(); else await begin(); assert.deepEqual([(await number(ANA)).n, all], [await truth(ANA), (await truth(ANA)) + 3], column); }
  const db = globalThis.__db, at = []; globalThis.__db = { ...db, rpc: db.rpc, from: (t) => { if (t === "direct_conversations") at.push(notes().map((n) => n.person).sort().join()); return db.from(t); } };
  assert.equal((await call(ANA, "chat", "POST", { body: { professionalId: PRO_BETO, openConversation: true } })).status, 200); globalThis.__db = db;
  assert.equal(at.at(-1), [ANA, BETO].join(), "noted when it is changed"); assert.equal((await number(ANA)).n, all);
});

test("an hour with something unread: 48 today, 1 with the copy", async () => {
  await many("update direct_messages set delivered_at=now()");
  const spent = async () => { let n = 0; for (let i = 0; i < 24; i++) n += (await number(ANA)).asked.length; return n; };
  const today = await spent(); await begin(); const now = await spent(); assert.deepEqual([today, now], [48, 0]);
  if (process.env.UNREAD_COUNT) process.stdout.write(`${JSON.stringify({ today, now })}\n`);
});

test("of the moment: after each change of anybody, each number is the one of Supabase at that instant", async () => {
  await begin(); await right("start"); await minute();
  const steps = {
    "a message": () => send(ANA, { conversationId: C1, message: "uno" }), "another, back": () => send(BETO, { conversationId: C1, message: "dos" }), "opened": () => thread(ANA, C1, false), "opened again, nothing new": () => thread(ANA, C1, false),
    "marked as unread": () => call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: false } }), "marked as read": () => call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: true } }),
    "message for the archive": () => send(BETO, { conversationId: C1, message: "tres" }), "archived": () => call(ANA, "chat", "PATCH", { body: { conversationId: C1, status: "archived" } }), "out of the archive": () => call(ANA, "chat", "PATCH", { body: { conversationId: C1, status: "open" } }),
    "deleted for Ana": () => call(ANA, "chat", "DELETE", { body: { conversationId: C1 } }), "back, opened from the profile": () => call(ANA, "chat", "POST", { body: { professionalId: PRO_BETO, openConversation: true } }),
    "message taken back": async () => { await send(BETO, { conversationId: C1, message: "cuatro" }); const id = (await many("select id from direct_messages where body='cuatro'"))[0].id; await right("before"); return call(BETO, "message", "DELETE", { body: { messageId: id, scope: "everyone" } }); },
    "blocked": () => call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }), "unblocked": () => call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "unblock" } }),
    "the opened one with the short read": async () => { process.env.CHAT_LEAN_REREAD = "1"; sql().exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql")); sql().exec("update chat_reread_state set v='all'"); await send(BETO, { conversationId: C1, message: "cinco" }); return thread(ANA, C1, false); },
    "a card of a request": async () => { const db = client("admin"); await call(ANA, "chat", "DELETE", { body: { conversationId: C1 } }); await many("update direct_conversations set client_unread_count=3 where id=$1", [C1]); await minute();
      const c = await mod.ensureProjectConversation(db, { clientId: ANA, professionalId: PRO_BETO, professionalProfileId: BETO, projectId: uid(500), title: "Pintura" }); assert.equal(await right("the conversation came back"), 1); await mod.postCardMessage(db, { conversationId: c.id, senderId: BETO, body: "Propuesta", card: { type: "proposal" } }); return { status: 200 }; },
  };
  for (const [name, step] of Object.entries(steps)) {
    assert.equal((await step()).status, 200, name); await right(name); await right(`${name}, asked again`);
    await minute(); await right(`${name}, a minute later`); await later(2 * 60_000, minute); setState("fresh_at", Date.now());
  }
});

test("while the change is on its way, and until it is copied, Supabase answers those two and D1 everybody else", async () => {
  await begin(); await minute(); await right("start"); await minute();
  // Saved, and whoever had to copy it stopped halfway.
  await mod.avisarCambio([ANA, BETO]); await rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: ANA, p_body: "nuevo", p_attachment_urls: [] });
  assert.ok((await number(BETO)).asked.includes("direct_conversations")); assert.equal((await number(BETO)).n, await truth(BETO)); assert.ok((await number(ANA)).asked.includes("direct_conversations"));
  assert.deepEqual(await number(CARLA), { n: 0, asked: [] });
  // A copy that began right after does not end the note: the change might still have been on its way. One that began a minute later does.
  await minute(); assert.ok((await number(BETO)).asked.includes("direct_conversations"));
  await later(61_000, minute); assert.deepEqual((await number(BETO)).asked, []); assert.equal((await number(BETO)).n, await truth(BETO));
  // The copy after a message does not get through: the whole area is left to Supabase until the next one.
  const db = globalThis.__db; globalThis.__db = { ...db, rpc: async (name, a) => (name.startsWith("area_sync") ? { data: null, error: { message: "down" } } : db.rpc(name, a)) };
  await send(ANA, { conversationId: C1, message: "otro" }); globalThis.__db = db; assert.notEqual(state("hold"), "0"); assert.equal(await right("not copied"), 0); await later(1_000, minute); await right("copied");
  await later(61_000, minute); await later(61_500, () => mod.avisarCambio([CARLA])); assert.deepEqual(notes().map((n) => n.person), [CARLA], "old notes are swept");
});

test("noted before it is saved, and a send that is copied leaves no note", async () => {
  await begin(); const db = globalThis.__db; let at = null;
  globalThis.__db = { ...db, rpc: async (name, a) => { if (name.startsWith("send_direct")) at = notes().map((n) => n.person).sort(); return db.rpc(name, a); } };
  await send(ANA, { conversationId: C1, message: "hola" }); assert.deepEqual([at, notes().length], [[ANA, BETO], 0]);
  assert.equal(await right("copied"), 3, "D1 answers all of them again");
  // Two at once: the first one to finish does not end the note of the other.
  const mine = await mod.avisarCambio([ANA]), other = await mod.avisarCambio([ANA]); await mod.cambioHecho(mine, true); assert.deepEqual(notes().map((n) => n.token), [other.token]);
});

test("many at once, with the numbers read meanwhile: never one that Supabase did not have, and all right at the end", async () => {
  await begin(); await minute();
  const work = []; for (let i = 0; i < 12; i++) work.push(mod.avisarCambio([ANA, BETO]).then(async (a) => { await rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: i % 3 ? BETO : ANA, p_body: `m${i}`, p_attachment_urls: [] }); await mod.cambioHecho(a, true); }));
  let low = await truth(ANA); const watch = (async () => { for (let i = 0; i < 25; i++) { const before = await truth(ANA), copied = await mod.sinLeerDeLaCopia(ANA); if (copied) { const n = mod.sumarMensajesSinLeer(copied.filas, ANA); assert.ok(n >= before && n >= low, `${n} ${before}`); low = n; } await new Promise((r) => setTimeout(r, 1)); } })();
  await Promise.all([...work, watch]); await settle(); assert.equal(notes().length, 0); assert.equal(await right("end"), 3);
});

test("if it cannot be noted the change is made just the same, and it is copied at once", async () => {
  await begin(); await minute(); sql().exec("create trigger no before insert on chat_unread_marks begin select raise(abort,'D1 down');end");
  assert.equal((await send(BETO, { conversationId: C1, message: "sale" })).status, 200); await right("a message");
  assert.equal((await thread(ANA, C1, false)).status, 200); assert.equal(notes().length, 0); assert.equal(await right("opened"), 3, "copied, although an opened conversation usually waits");
  assert.equal((await call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: false } })).status, 200); assert.equal(await right("marked"), 3);
  const batch = globalThis.__d1.batch; globalThis.__d1.batch = async (l) => { await new Promise((r) => setTimeout(r, 3_000)); return batch(l); }; const begun = Date.now(); await mod.avisarCambio([ANA]); globalThis.__d1.batch = batch; assert.ok(Date.now() - begun < 1_500, "nor is it waited for long");
});

test("any doubt is for Supabase: old, incomplete, held, of another database, without 0037, D1 down", async () => {
  await begin(); await right("start"); await minute();
  const doubts = { old: () => setState("fresh_at", Date.now() - 3 * 60_000 - 1000), incomplete: () => setState("complete", 0), held: () => setState("hold", 5), other: () => setState("source", "other.supabase.co"), scope: () => scope("off") };
  for (const [name, make] of Object.entries(doubts)) {
    make(); const r = await number(BETO); assert.deepEqual([r.n, r.asked[0]], [await truth(BETO), "direct_conversations"], name);
    setState("fresh_at", Date.now()); setState("complete", 1); setState("hold", 0); setState("source", HOST); scope("all"); assert.ok(!(await number(BETO)).asked.includes("direct_conversations"), `${name}, and back`);
  }
  sql().exec("drop table chat_unread_marks"); assert.equal((await number(BETO)).n, await truth(BETO)); assert.equal((await send(ANA, { conversationId: C1, message: "igual" })).status, 200); assert.equal((await number(BETO)).n, await truth(BETO));
  globalThis.__d1.batch = async () => { throw new Error("D1 down"); }; assert.equal((await number(ANA)).n, await truth(ANA));
});

test("another account cannot: each number is of the session, a closed account and nobody get none", async () => {
  await begin(); const real = [await truth(ANA), await truth(CARLA)]; assert.notEqual(real[0], real[1]);
  for (const query of [`?conteo=1&userId=${ANA}`, `?conteo=1&user=${ANA}`, `?conteo=1&client_id=${ANA}`]) assert.equal((await call(CARLA, "chat", "GET", { query })).unread, real[1]);
  assert.equal((await call(null, "chat", "GET", { query: "?conteo=1" })).status, 401);
  assert.equal((await call({ id: ANA, totp: true, aal: "aal1" }, "chat", "GET", { query: "?conteo=1" })).status, 403);
  await many("update profiles set is_disabled=true where id=$1", [ANA]).catch(() => {}); assert.equal((await call(ANA, "chat", "GET", { query: "?conteo=1" })).status, 401);
  assert.equal(await mod.sinLeerDeLaCopia("x' or 1=1--"), null); assert.deepEqual((await mod.sinLeerDeLaCopia(uid(77))).filas, []);
  // Somebody else changing a conversation that is not theirs notes nothing.
  assert.equal((await call(CARLA, "chat", "PATCH", { body: { conversationId: C1, read: false } })).status, 404); assert.equal((await send(CARLA, { conversationId: C1, message: "no" })).status, 403); assert.equal((await thread(CARLA, C1, false)).status, 404); assert.equal(notes().length, 0);
});

test("the latest 50, in the same order as Supabase", async () => {
  for (let i = 0; i < 60; i++) { await many(`insert into profiles_seed select 1`).catch(() => {}); await many(`reset role`); await many(`insert into auth.users values('${uid(1000 + i)}')`); await many(`insert into profiles(id,full_name) values('${uid(1000 + i)}','P')`); await many(`insert into professionals values('${uid(2000 + i)}','${uid(1000 + i)}','p${i}','P',false,null)`); await many(`insert into direct_conversations(id,client_id,professional_id,professional_profile_id,client_unread_count,last_message_at,created_at) values('${uid(3000 + i)}','${ANA}','${uid(2000 + i)}','${uid(1000 + i)}',${i + 1},${i % 7 ? `now()-interval '${i} minutes'` : "null"},now()-interval '${i} hours')`); }
  await many("set role service_role"); const today = (await number(ANA)).n; await begin(); const r = await number(ANA); assert.deepEqual([r.n, r.asked.includes("direct_conversations")], [today, false]);
});

test("every place that changes a conversation says it first, or is already hidden from the copy until it is copied", () => {
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } }; walk("src");
  const writers = files.filter((f) => { const s = readFileSync(f, "utf8"); return /from\("direct_conversations"\)\s*\.(update|insert|upsert|delete)\(|rpc\("send_direct/.test(s); }).sort();
  // The two that call bloqueo.ts hide the copy first (bloqueo.test.mjs).
  assert.equal(writers.splice(writers.indexOf("src/lib/direct-chat/bloqueo.ts"), 1)[0], "src/lib/direct-chat/bloqueo.ts");
  assert.deepEqual(writers, ["src/app/api/block/route.ts", "src/app/api/direct-chat/mensaje/route.ts", "src/app/api/direct-chat/route.ts", "src/lib/direct-chat/envio.ts", "src/lib/jobs/contar-postulacion.ts", "src/lib/projects/project-conversation.ts"], "a new place must call avisarCambio (docs/infra/sin-leer-d1.md)");
  for (const f of writers.slice(0, 2)) assert.match(readFileSync(f, "utf8"), /writeArea\((\["chat"|"chat")/);
  for (const f of [writers[2], writers[4], writers[5]]) assert.match(readFileSync(f, "utf8"), /avisarCambio\(/);
  assert.deepEqual(files.filter((f) => /\bsendDirectMessage\(/.test(readFileSync(f, "utf8"))).sort(), ["src/app/api/direct-chat/route.ts", "src/lib/direct-chat/envio.ts", "src/lib/projects/project-conversation.ts"]);
  const apply = readFileSync(writers[4], "utf8"); assert.ok(apply.indexOf("await avisarCambio(") < apply.indexOf('db.rpc("send_direct_message_atomic"') && apply.indexOf("await avisarCambio(") < apply.indexOf('await db.from("direct_conversations").update('));
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /CHAT_UNREAD_D1: \$\{\{ vars\.CHAT_UNREAD_D1 \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"CHAT_UNREAD_D1"/);
});
void SOURCE;
