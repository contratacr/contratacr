// Run: node --test tests/direct-chat/abrir-d1.test.mjs      (MEDIR=1 prints what each opening asks)
// A conversation with something new, opened from the copy in D1 (docs/infra/mensajes-do.md, section 18): the real object in workerd, the real routes, the real functions of the
// database (826, 840, 853, 854 and 907 as shipped) on an in-memory Postgres and the real tables of D1. Each answer, and what is left in Supabase, must be the ones of today.
// Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { build, transformSync } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, C1, C2, CARLA, HOST, PATH, STUBS, app, asked, bundle, call, fill, many, on as copyOn, part, pg, read, rpc, send, settle, uid } from "./_chat.mjs";

const outside = part(read("src/lib/direct-chat/outside-app-notify.ts"), /export async function usersWithFreshPush[\s\S]*?\n\}/).replace("DIAS_DE_APP_VIVA", "30");
STUBS["@/lib/direct-chat/outside-app-notify"] = `${transformSync(`type AdminDb=any;${outside}`, { loader: "ts" }).code}\nexport const notifyRecipientOutsideApp=async()=>{};`;
STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push([k,...a]);};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje'),avisarMensajePorId=say('mensaje');";
const codigo = (await build({ entryPoints: ["cloudflare-worker-mensajes.js"], bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: codigo, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id = C1) => real.get(real.idFromName(id));
const { atenderBuzones } = await bundle("export {atenderBuzones} from './src/lib/direct-chat/buzon';");
const AREAS = ["chat", "solicitudes", "personas"], P1 = uid(500), KINDS = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, d0058 = read("cloudflare/d1/datos/migrations/0058_message_open.sql");
const V = ["PEOPLE_D1_SYNC", "PEOPLE_D1_READ", "REQUESTS_D1_SYNC", "REQUESTS_D1_READ", "CHAT_UNREAD_D1", "MENSAJES_DO_WRITE", "CHAT_CHECK_D1", "CHAT_LEAN_REREAD"];
const sql = () => globalThis.__d1.sql, pon = (k, v) => sql().prepare("update message_object_state set v=? where k=?").run(v, k), copia = (k, v, area = "chat") => sql().prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);
const admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
let llamadas = [], corte = null, base = null;
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => { llamadas.push(metodo); if (corte === metodo) throw new Error("cut"); return JSON.parse(JSON.stringify(await real.get(id)[metodo](...a) ?? null)); } }) };
beforeEach(async () => {
  for (const k of [...V, "MENSAJES_DO_READ", "MENSAJES_DO"]) delete process.env[k];
  llamadas = []; corte = base = null; Object.assign(globalThis, { __env: { MENSAJES: enlace }, __signals: [], __counted: [] });
  for (const id of [C1, C2]) await de(id).borrar();
  const more = (t) => Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `add column if not exists ${c} ${/_at$/.test(c) ? "timestamptz" : KINDS[k]}`).join(), sm = (n) => read(`supabase/migrations/${n}.sql`);
  await admin(`${app.AREAS.resenas.tables.map((t) => `create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${KINDS[k]}`)});`).join("")}`); await admin(sm("809_review_copies"));
  await admin(`alter table projects ${more("projects")};alter table proposals ${more("proposals")};create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,token text,is_active boolean default true,last_seen_at timestamptz default now());grant all on user_push_tokens to service_role;`);
  await admin(sm("826_request_copies")); await admin(part(sm("813_business_copies"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/)); await admin(part(sm("848_bar_copies"), /create or replace function public\.area_sync_pending[\s\S]*?\nend \$\$;/)); await admin(sm("853_chat_people_copies"));
  await admin(sm("840_message_sent_once").replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "")); await admin(sm("854_messages_from_their_object")); await admin(sm("907_conversation_changes_from_their_object"));
  for (const f of ["0016_requests", "0029_message_objects", "0035_chat_reread", "0037_chat_unread", "0038_message_objects_read", "0039_chat_people", "0040_message_outbox", "0046_message_changes"]) sql().exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  sql().exec(d0058); sql().exec("update chat_reread_state set v='all' where k='scope'");
  await admin(`insert into projects(id,client_id,title,status) values('${P1}','${ANA}','Puerta nueva','open');update direct_conversations set project_id='${P1}',contexts='[{"projectId":"${P1}","title":"a"}]' where id='${C1}';insert into user_push_tokens(user_id,token) values('${BETO}','secreto');`);
  const r = globalThis.__db.rpc; globalThis.__db.rpc = async (n, a) => (base && n === "save_messages_from_object" ? { data: null, error: { message: "fetch failed" } } : r(n, a));
});
/** The copies are up to date, and nobody's change is on its way. */
const alDia = async () => { for (const a of AREAS) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST)).reason, undefined); for (const a of AREAS) copia("fresh_at", Date.now(), a); sql().exec("delete from chat_unread_marks"); };
const encender = async (modo = "on") => { await copyOn(); V.forEach((k) => { process.env[k] = "1"; }); await fill("solicitudes"); await fill("personas"); copia("scope", "all", "personas"); for (const [k, v] of [["write", "all"], ["files", "on"], ["changes", "on"], ["open", modo]]) pon(k, v); await alDia(); };
const canon = (v) => JSON.parse(JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)));
const LIST = "&fila=0", CHAT = (t) => t.startsWith("direct_");
const abre = async (quien, id = C1, fila = "") => { asked.length = 0; const r = await call(quien, "chat", "GET", { query: `?id=${id}${fila}` }); return { r: canon(r), base: asked.filter((t) => !t.startsWith("session:")) }; };
const queda = () => many("select sender_id,read_at is not null l,delivered_at is not null e from direct_messages order by created_at").then(async (m) => ({ m, c: await many("select id,client_unread_count a,professional_unread_count p from direct_conversations order by id") }));
/** What today answers and leaves, undone afterwards. */
const hoy = async (quien, id = C1, fila = "") => {
  const antes = Object.fromEntries(V.map((k) => [k, process.env[k]])), senales = globalThis.__signals; for (const k of ["CHAT_UNREAD_D1", "MENSAJES_DO_WRITE", "CHAT_CHECK_D1"]) delete process.env[k]; globalThis.__signals = [];
  await pg.exec("begin"); try { const { r } = await abre(quien, id, fila); return { r, queda: await queda(), dice: canon(globalThis.__signals.map(([q, a, b]) => [q, a, b?.que ?? b])) }; } finally { await pg.exec("rollback"); globalThis.__signals = senales; for (const [k, v] of Object.entries(antes)) { if (v !== undefined) process.env[k] = v; } }
};
const nuevo = async (quien, message = "nuevo", id = C1) => { assert.equal((await send(quien, { conversationId: id, message, sendKey: crypto.randomUUID() })).status, 200); await alDia(); };
const cuenta = (q) => sql().prepare("select n from message_shadow where what=?").get(q)?.n ?? 0;

test("on, the same answer and the same left in Supabase as today, for the two, with the row and without it; the chat is not read there", async () => {
  await encender(); await many("update direct_messages set hidden_for=array[$1]::uuid[] where sender_id=$2", [ANA, BETO]); await alDia();
  for (const [quien, otro] of [[BETO, ANA], [ANA, BETO]]) for (const fila of ["", LIST]) {
    await nuevo(otro, `para ${quien} "${fila}" ñ`); const antes = await hoy(quien, C1, fila); globalThis.__signals = [];
    const { r, base: b } = await abre(quien, C1, fila); assert.deepEqual(r, antes.r); assert.deepEqual(b.filter((t) => t !== "profiles" && t !== "professionals"), [], "only how who is in it is called"); assert.deepEqual(await queda(), antes.queda);
    assert.deepEqual(canon(globalThis.__signals.map(([q, a, x]) => [q, a, x?.que ?? x])).sort(), antes.dice.sort()); assert.ok(!/voice_key|hidden_for|secreto/.test(JSON.stringify(r)));
    if (!fila) assert.deepEqual([r.conversation.context.title, r.conversation.professional_has_app, r.conversation.professionals.business_name], ["Puerta nueva", true, "Taller Beto"]);
    // Opened again at once: Supabase answers, and there is nothing left to mark.
    const otra = await abre(quien, C1, fila); assert.ok(otra.base.some(CHAT)); assert.deepEqual(otra.r.messages.map((m) => m.id), r.messages.map((m) => m.id));
    // Also once the copy knows that it was read: nothing is written again.
    await alDia(); llamadas = []; assert.ok((await abre(quien, C1, fila)).base.some(CHAT)); assert.ok(!llamadas.includes("escribir"));
  }
});

test("off, in every way of being off: the same questions and the same answer as today", async () => {
  await encender("off"); process.env.CHAT_CHECK_D1 = "0"; await nuevo(ANA); const otraVez = async () => { await many("update direct_messages set read_at=null,delivered_at=null where sender_id=$1", [ANA]); await many("update direct_conversations set professional_unread_count=1 where id=$1", [C1]); await alDia(); };
  for (const apagar of [() => { process.env.CHAT_CHECK_D1 = "1"; }, () => sql().exec(read("docs/infra/rollback/d1_0058_message_open.sql")), () => { sql().exec(d0058); pon("open", "on"); pon("changes", "off"); }, () => { pon("changes", "on"); process.env.CHAT_UNREAD_D1 = "0"; }, () => { process.env.CHAT_UNREAD_D1 = "1"; process.env.CHAT_D1_READ = "0"; }, () => { process.env.CHAT_D1_READ = "1"; process.env.CHAT_CHECK_D1 = "0"; }]) {
    await otraVez(); apagar(); const con = process.env.CHAT_CHECK_D1; const { base: b, r } = await abre(BETO); assert.ok(b.some(CHAT));
    // The same moment, without the variable: what there was before.
    await otraVez(); delete process.env.CHAT_CHECK_D1; const antes = await abre(BETO); process.env.CHAT_CHECK_D1 = con; assert.deepEqual(b, antes.base, String(apagar)); assert.deepEqual(r, antes.r);
  }
  process.env.CHAT_CHECK_D1 = "1"; process.env.PEOPLE_D1_READ = "0"; await many("update direct_conversations set professional_unread_count=1 where id=$1", [C1]); await alDia(); assert.ok((await abre(BETO)).base.some(CHAT), "with the row it needs who is in it"); await many("update direct_conversations set professional_unread_count=1 where id=$1", [C1]); await alDia(); assert.ok(!(await abre(BETO, C1, LIST)).base.some(CHAT), "without it, it does not");
});

test("another account, nobody, a closed account, a missing second step, a deleted or blocked conversation: the same no as today", async () => {
  await encender(); await nuevo(ANA, "privado"); const antes = await queda();
  for (const [quien, s] of [[CARLA, 404], [null, 401], [{ id: BETO, totp: true, aal: "aal1" }, 403]]) for (const fila of ["", LIST]) { const { r } = await abre(quien, C1, fila); assert.equal(r.status, s); assert.ok(!JSON.stringify(r).includes("privado")); }
  await admin(`update profiles set is_disabled=true where id='${BETO}'`); assert.equal((await abre(BETO)).r.status, 401); await admin("update profiles set is_disabled=false"); assert.deepEqual(await queda(), antes); assert.deepEqual(llamadas.filter((m) => m === "escribir").length, 1, "only the message");
  // Even if the copy said that it is of the one who asks, the object does not take their reading, and Supabase answers.
  sql().prepare("update direct_conversations set client_id=?,client_unread_count=1 where id=?").run(CARLA, C1); await de().borrar(); await call(ANA, "chat", "GET", { query: `?id=${C1}` }); await nuevo(BETO, "privado dos"); await nuevo(ANA, "privado tres"); sql().prepare("update direct_conversations set client_id=?,client_unread_count=1 where id=?").run(CARLA, C1);
  const { r } = await abre(CARLA, C1, LIST); assert.equal(r.status, 404); assert.ok(!JSON.stringify(r).includes("privado")); await alDia(); await many("update direct_conversations set subject='x' where id=$1", [C1]); await alDia();
  // Deleted on their side, and blocked: as today, by Supabase.
  await many("update direct_conversations set professional_deleted_at=now(),professional_unread_count=1 where id=$1", [C1]); await alDia(); assert.equal((await abre(BETO)).r.status, 404);
  await many("update direct_conversations set professional_deleted_at=null,status='blocked',blocked_by=$2 where id=$1", [C1, ANA]); await alDia(); const b = await abre(BETO); assert.deepEqual([b.r.conversation.status, b.base.some(CHAT)], ["blocked", true]);
});

test("a block, a deletion of the conversation and a message that wait in the object count too, with Supabase not saving", async () => {
  await encender(); await nuevo(ANA, "antes"); base = "down"; const mio = await send(BETO, { conversationId: C1, message: "en espera", sendKey: crypto.randomUUID() }); assert.equal(mio.message.envio, "espera"); await alDia();
  const { r, base: b } = await abre(BETO); assert.equal(b.some(CHAT), false); assert.deepEqual(r.messages.slice(-2).map((m) => [m.body, m.envio ?? null]), [["antes", null], ["en espera", "espera"]]); const { m } = await queda(); assert.equal(m.at(-1).l, false, "the reading waits");
  await call(ANA, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }); await alDia(); const c = await abre(BETO); assert.deepEqual([c.r.conversation.status, c.base.some(CHAT)], ["blocked", true]);
  base = null; sql().exec("update message_outbox set next=0,at=at-60000"); await atenderBuzones(globalThis.__db); await settle(); assert.equal((await many("select status s from direct_conversations where id=$1", [C1]))[0].s, "blocked");
  await nuevo(ANA, "otra", C2); base = "down"; await call(CARLA, "chat", "DELETE", { body: { conversationId: C2 } }); await alDia(); assert.equal((await abre(CARLA, C2)).r.status, 404);
});

test("Supabase not saving the reading: it opens, the reading arrives later and once, and only up to what was seen", async () => {
  await encender(); await nuevo(ANA, "vista"); base = "down"; const { r, base: b } = await abre(BETO); assert.deepEqual([r.messages.at(-1).body, b.some(CHAT)], ["vista", false]); assert.equal((await queda()).c.find((x) => x.id === C1).p, 3);
  base = null; await many("select send_direct_message_atomic($1,$2,'no vista')", [C1, ANA]); globalThis.__signals = []; sql().exec("update message_outbox set next=0,at=at-60000"); await atenderBuzones(globalThis.__db); await settle();
  assert.deepEqual((await many("select body,read_at is not null l from direct_messages where conversation_id=$1 and sender_id=$2 order by created_at desc limit 2", [C1, ANA])).map((x) => [x.body, x.l]), [["no vista", false], ["vista", true]]); assert.equal(globalThis.__signals.filter(([q, a, x]) => q === "avisar" && a === ANA && x.que === "visto").length, 1);
});

test("any doubt is for Supabase: something being written, an old copy, held, incomplete, without the last message, D1 failing or slow, the object not answering", async () => {
  await encender(); const bien = async () => { await many("update direct_conversations set professional_unread_count=1 where id=$1", [C1]); await many("update direct_messages set read_at=null where conversation_id=$1 and sender_id=$2", [C1, ANA]); await alDia(); for (const a of AREAS) { copia("hold", 0, a); copia("complete", 1, a); } };
  const d1 = globalThis.__d1, casos = { "being written": () => sql().prepare("insert into chat_unread_marks values(?,?,?)").run(BETO, "x", Date.now()), old: () => copia("fresh_at", Date.now() - 4 * 60_000), held: () => copia("hold", Date.now()), incomplete: () => copia("complete", 0), "old people": () => copia("fresh_at", Date.now() - 4 * 60_000, "personas"),
    "without somebody": () => sql().prepare("delete from chat_people where id=?").run(ANA), "without the last one": () => sql().exec(`delete from direct_messages where conversation_id='${C1}' and created_at=(select max(created_at) from direct_messages where conversation_id='${C1}')`), object: () => { corte = "escribir"; },
    slow: () => { globalThis.__d1 = { ...d1, batch: async (l) => { await new Promise((ya) => setTimeout(ya, 850)); return d1.batch(l); } }; }, long: () => { const [m] = sql().prepare("select * from direct_messages where conversation_id=? order by created_at").all(C1); const i = sql().prepare(`insert into direct_messages(${Object.keys(m)}) values(${Object.keys(m).map(() => "?")})`); sql().exec("begin"); for (let n = 0; n < 1000; n++) i.run(...Object.values({ ...m, _k: `x${n}`, id: uid(5_000 + n) })); sql().exec("commit"); } };
  await bien(); assert.ok(!(await abre(BETO)).base.some(CHAT));
  for (const [que, rompe] of Object.entries(casos)) { await bien(); llamadas = []; rompe(); const { r, base: b } = await abre(BETO); assert.ok(b.includes("direct_messages"), que); assert.equal(r.messages.length, 3, que); if (que === "object") assert.equal(llamadas.filter((m) => m === "escribir").length, 1, "nobody waits for it twice"); await settle(); corte = null; globalThis.__d1 = d1; assert.equal((await queda()).c.find((x) => x.id === C1).p, 0, `${que}: marked all the same`); if (que === "long") sql().exec("delete from direct_messages where _k like 'x%'"); if (que.startsWith("without")) await many(que.endsWith("one") ? `update direct_messages set edited_at=now() where conversation_id='${C1}'` : `update profiles set full_name='Ana' where id='${ANA}'`); if (que === "without somebody") { await fillPeople(); } }
  // Who confirms readings cannot be asked: as always, all of it.
  await bien(); const { from } = globalThis.__db; let n = 0; globalThis.__db.from = (t) => { const q = from(t), s = q.select; if (t === "profiles") q.select = (c, ...x) => { if (!/confirmaciones/.test(c) || n++) return s(c, ...x); const no = { in: async () => ({ data: null, error: { message: "down" } }) }; return no; }; return q; }; assert.ok((await abre(BETO)).base.some(CHAT)); globalThis.__db.from = from; assert.ok(n >= 2);
  // D1 failing: last, because then nobody asks it for a while.
  await bien(); globalThis.__d1 = { ...d1, batch: async () => { throw new Error("down"); } }; const x = await abre(BETO); globalThis.__d1 = d1; assert.equal(x.r.messages.length, 3); assert.ok(x.base.some(CHAT));
});
const fillPeople = async () => { copia("walk_done_at", 0, "personas"); copia("complete", 0, "personas"); await fill("personas"); copia("scope", "all", "personas"); };

test("a file that the team holds back has no address; and a conversation that went with an account, unknown to the copy, is not given", async () => {
  await encender(); await nuevo(ANA); globalThis.__quarantined = [PATH]; const { r, base: b } = await abre(BETO); assert.equal(b.some(CHAT), false); assert.deepEqual(r.messages.flatMap((m) => m.attachment_urls).map((a) => a.url), [null]);
  globalThis.__quarantined = []; await nuevo(ANA); assert.equal((await abre(BETO)).r.messages[2].attachment_urls[0].url, `/file/${PATH}`); await nuevo(ANA, "adiós"); await admin(`delete from direct_conversations where id='${C1}'`); const x = await abre(BETO); assert.equal(x.r.status, 404); assert.ok(!JSON.stringify(x.r).includes("adiós"));
});

test("who does not confirm readings does not leave them written, and does not see those of the other one", async () => {
  await encender(); for (const quien of [BETO, ANA]) {
    await admin(`update profiles set confirmaciones_de_lectura=(id<>'${quien}')`); await many("update direct_messages set read_at=now() where sender_id=$1", [BETO]); await nuevo(ANA, `de ${quien}`); const antes = await hoy(BETO); const { r, base: b } = await abre(BETO); assert.equal(b.some(CHAT), false); assert.deepEqual(r, antes.r); assert.equal(r.vistos, false); assert.ok(r.messages.filter((m) => m.sender_id === BETO).every((m) => m.read_at === null)); assert.deepEqual(await queda(), antes.queda);
  }
});

test("comparing: Supabase answers; equal, late and different are counted apart, without a text or a person", async () => {
  await encender("compare"); await many("update direct_messages set hidden_for=array[$1]::uuid[] where sender_id=$1", [BETO]); await nuevo(ANA, "uno"); assert.ok((await abre(BETO)).base.some(CHAT)); await settle(); assert.deepEqual(["abrir_igual", "abrir_tarde", "dif_abrir"].map(cuenta), [1, 0, 0]);
  await nuevo(ANA, "dos"); await many("update direct_messages set body='cambiado' where body='dos'"); await abre(BETO); await settle(); assert.deepEqual(["abrir_igual", "abrir_tarde", "dif_abrir"].map(cuenta), [1, 1, 0]);
  await nuevo(ANA, "tres"); sql().exec("update direct_messages set body='otro' where body='tres'"); const { r } = await abre(BETO); assert.equal(r.messages.at(-1).body, "tres"); await settle(); assert.deepEqual(["abrir_igual", "abrir_tarde", "dif_abrir"].map(cuenta), [1, 1, 1]);
  const d = sql().prepare("select conversation_id c,message_id m,what w from message_shadow_differences").all(); assert.deepEqual(d.map((x) => ({ ...x })), [{ c: C1, m: null, w: "abrir" }]);
});

if (process.env.MEDIR) test("count", async (t) => {
  await encender("off"); for (const fila of ["", LIST]) for (const modo of ["off", "on"]) { pon("open", modo); await nuevo(ANA); let n = 0; const { from, rpc: r } = globalThis.__db; globalThis.__db.from = (x) => { n++; return from(x); }; globalThis.__db.rpc = (...a) => { n++; return r(...a); }; const { base: b } = await abre(BETO, C1, fila); Object.assign(globalThis.__db, { from, rpc: r }); t.diagnostic(`${fila || "with the row"} ${modo}: ${n} (${b})`); }
});
