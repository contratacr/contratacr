// Run: node --test tests/direct-chat/lista-en-espera-d1.test.mjs      (MEDIR=1 prints what each reading asks)
// The list of Mensajes and the unread number with what waits in the objects, and taking away a message that was refused (docs/infra/mensajes-do.md, section 22): the real object in
// workerd, the real routes, the real functions of the database (826, 840, 853, 854 and 907 as shipped) on an in-memory Postgres and the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { build, transformSync } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, C1, C2, CARLA, HOST, PRO_BETO, STUBS, app, asked, bundle, call, fill, many, on as copyOn, part, pg, read, rpc, send, settle, uid } from "./_chat.mjs";

const outside = part(read("src/lib/direct-chat/outside-app-notify.ts"), /export async function usersWithFreshPush[\s\S]*?\n\}/).replace("DIAS_DE_APP_VIVA", "30");
STUBS["@/lib/direct-chat/outside-app-notify"] = `${transformSync(`type AdminDb=any;${outside}`, { loader: "ts" }).code}\nexport const notifyRecipientOutsideApp=async()=>{};`;
STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push([k,...a]);};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje'),avisarMensajePorId=say('mensaje');";
STUBS["@/lib/files"] = "export const fileBucket=()=>({remove:async(p)=>{globalThis.__removed.push(...p);return {};},createSignedUrl:async(p)=>({data:{signedUrl:`signed:${p}`}})});";
// `sinLimite`: the limits of waiting do not run out, so a busy computer is not taken for an object that does not answer.
STUBS["@/lib/promise-timeout"] = transformSync(read("src/lib/promise-timeout.ts"), { loader: "ts" }).code.replace(/,\s*timeoutMs\);/, ", globalThis.__sinLimite ? 60_000 : timeoutMs);");
const codigo = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import worker, { Conversacion as Base } from "./cloudflare-worker-mensajes.js";
  export class Conversacion extends Base { filas() { return this.uno("select 1 x from sqlite_master where name='buzon'") ? this.sql("select * from buzon order by n").toArray() : []; } }
  export default worker;` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: codigo, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id = C1) => real.get(real.idFromName(id));
const mod = await bundle("export {atenderBuzones} from './src/lib/direct-chat/buzon';export {contarMensajesDirectosSinLeer} from './src/lib/direct-chat/unread-count';");
const AREAS = ["chat", "solicitudes", "personas"], KINDS = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, d0062 = read("cloudflare/d1/datos/migrations/0062_message_list.sql"), undo = read("docs/infra/rollback/d1_0062_message_list.sql");
const V = ["PEOPLE_D1_SYNC", "PEOPLE_D1_READ", "REQUESTS_D1_SYNC", "REQUESTS_D1_READ", "CHAT_UNREAD_D1", "MENSAJES_DO_WRITE", "CHAT_CHECK_D1", "CHAT_LEAN_REREAD"];
const sql = () => globalThis.__d1.sql, pon = (k, v) => sql().prepare("update message_object_state set v=? where k=?").run(v, k), copia = (k, v, area = "chat") => sql().prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);
const admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
let llamadas = [], corte = null, base = null, tarda = {};
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => { llamadas.push(metodo); if (corte === metodo) throw new Error("cut"); if (tarda[metodo]) await new Promise((r) => setTimeout(r, tarda[metodo])); if (globalThis.__sinLimite && a[0]?.limite) a[0].limite += 60_000; return JSON.parse(JSON.stringify(await real.get(id)[metodo](...a) ?? null)); } }) };
beforeEach(async () => {
  for (const k of [...V, "MENSAJES_DO_READ", "MENSAJES_DO"]) delete process.env[k];
  llamadas = []; corte = base = null; tarda = {}; Object.assign(globalThis, { __sinLimite: false, __env: { MENSAJES: enlace }, __signals: [], __counted: [], __removed: [] });
  for (const id of [C1, C2]) await de(id).borrar();
  const more = (t) => Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `add column if not exists ${c} ${/_at$/.test(c) ? "timestamptz" : KINDS[k]}`).join(), sm = (n) => read(`supabase/migrations/${n}.sql`);
  await admin(`${app.AREAS.resenas.tables.map((t) => `create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${KINDS[k]}`)});`).join("")}`); await admin(sm("809_review_copies"));
  await admin(`alter table projects ${more("projects")};alter table proposals ${more("proposals")};create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,token text,is_active boolean default true,last_seen_at timestamptz default now());grant all on user_push_tokens to service_role;`);
  await admin(sm("826_request_copies")); await admin(part(sm("813_business_copies"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/)); await admin(part(sm("848_bar_copies"), /create or replace function public\.area_sync_pending[\s\S]*?\nend \$\$;/)); await admin(sm("853_chat_people_copies"));
  await admin(sm("840_message_sent_once").replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "")); await admin(sm("854_messages_from_their_object")); await admin(sm("907_conversation_changes_from_their_object"));
  for (const f of ["0016_requests", "0029_message_objects", "0035_chat_reread", "0037_chat_unread", "0038_message_objects_read", "0039_chat_people", "0040_message_outbox", "0046_message_changes", "0056_message_check", "0058_message_open"]) sql().exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  sql().exec(d0062); sql().exec("update chat_reread_state set v='all' where k='scope';update chat_unread_state set v='all' where k='scope'");
  const r = globalThis.__db.rpc; globalThis.__db.rpc = async (n, a) => (base && n === "save_messages_from_object" ? { data: null, error: { message: "fetch failed" } } : r(n, a));
});
const alDia = async () => { for (const a of AREAS) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST)).reason, undefined); for (const a of AREAS) copia("fresh_at", Date.now(), a); sql().exec("delete from chat_unread_marks"); };
/** `gente`: the list comes from D1; without it, from Supabase. */
const encender = async (modo = "on", gente = true) => { await copyOn(); V.forEach((k) => { process.env[k] = "1"; }); if (!gente) { process.env.PEOPLE_D1_READ = "0"; process.env.CHAT_UNREAD_D1 = "0"; } await fill("solicitudes"); await fill("personas"); copia("scope", "all", "personas"); for (const [k, v] of [["write", "all"], ["files", "on"], ["changes", "on"], ["list", modo]]) pon(k, v); await alDia(); };
let k = 0; const llave = () => uid(900_000 + ++k);
const dice = async (quien, message, id = C1) => { await new Promise((r) => setTimeout(r, 3)); const r = await send(quien, { conversationId: id, message, sendKey: llave() }); assert.equal(r.status, 200); return r.message; };
const lista = (quien, estado = "") => call(quien, "chat", "GET", { query: estado && `?status=${estado}` }), ve = async (quien, estado) => (await lista(quien, estado)).conversations.map((c) => [c.id, c.last_message]);
const conteo = async (quien) => (await call(quien, "chat", "GET", { query: "?conteo=1" })).unread, enElDiseno = (quien) => mod.contarMensajesDirectosSinLeer(globalThis.__db, quien);
const abre = (quien, id = C1) => call(quien, "chat", "GET", { query: `?id=${id}` }), pide = (quien, body) => call(quien, "chat", "PATCH", { body: { conversationId: C1, ...body } }), bloquea = (quien) => pide(quien, { action: "block_and_report", reason: "abuso" });
const borra = (quien, messageId) => call(quien, "message", "DELETE", { body: { messageId, scope: "everyone" } }), edita = (quien, messageId, body) => call(quien, "message", "PATCH", { body: { messageId, body } }), quita = (quien) => call(quien, "chat", "DELETE", { body: { conversationId: C1 } });
const retira = (quien, messageId, conversationId = C1) => call(quien, "message", "DELETE", { body: { messageId, conversationId, scope: "unsent" } });
const minuto = async () => { sql().exec("update message_outbox set next=0,at=at-60000"); const r = await mod.atenderBuzones(globalThis.__db); await settle(); return r; };
const espera = () => sql().prepare("select waits from message_outbox where conversation_id=?").get(C1)?.waits ?? null, cuenta = (q) => sql().prepare("select n from message_shadow where what=?").get(q)?.n ?? 0;
const canon = (v) => JSON.parse(JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x)));
const pregunta = async (hacer) => { asked.length = 0; const r = await hacer(); return { r: canon(r), base: [...asked] }; };
const enLosDos = (nombre, prueba) => { for (const gente of [true, false]) test(`${nombre} (the list from ${gente ? "D1" : "Supabase"})`, () => prueba(gente)); };

enLosDos("a message that waits: whoever wrote it sees it first, with its hour; the other one, nothing of it until Supabase has it", async (gente) => {
  await encender("on", gente); await abre(BETO); await dice(CARLA, "arriba", C2); await alDia(); assert.deepEqual((await ve(ANA)).map(([id]) => id), [C2, C1]);
  const antes = canon((await lista(BETO)).conversations), n = await conteo(BETO); base = "caida"; await dice(ANA, "primero"); const m = await dice(ANA, "SECRETO"); await alDia(); assert.equal(m.envio, "espera");
  const [c, otra] = (await lista(ANA)).conversations; assert.deepEqual([c.id, c.last_message, c.last_message_at, c.last_sender_id, otra.last_message], [C1, "SECRETO", m.created_at, ANA, "arriba"]);
  const suya = await lista(BETO); assert.deepEqual(canon(suya.conversations), antes); assert.equal(await conteo(BETO), n); assert.ok(!/SECRETO|primero/.test(JSON.stringify([suya, await lista(CARLA), await lista(BETO, "archived"), await lista(BETO, "blocked")])));
  base = null; await minuto(); await alDia(); assert.equal(espera(), null); assert.deepEqual(await ve(ANA), [[C1, "SECRETO"], [C2, "arriba"]]); assert.deepEqual(await ve(BETO), [[C1, "SECRETO"]]); assert.equal(await conteo(BETO), n + 2);
  // An answer that came after what the object said is the one that is shown: nothing goes back.
  base = "caida"; await dice(ANA, "vieja"); await many("update direct_conversations set last_message='mas nueva',last_message_at=now()+interval '1 minute' where id=$1", [C1]); await alDia(); assert.deepEqual((await ve(ANA))[0], [C1, "mas nueva"]);
});

test("a photo, a voice note, an archived conversation and one with nothing written yet", async () => {
  await encender(); base = "caida"; await send(ANA, { conversationId: C1, message: "", sendKey: llave(), attachmentUrls: [{ path: `${C1}/${ANA}/f.png`, name: "f.png", type: "image/png", size: 10 }] }); assert.deepEqual((await ve(ANA))[0], [C1, "Archivo adjunto"]);
  await send(ANA, { conversationId: C1, message: "", sendKey: llave(), voice: { key: `${HOST}/mensajes-voz/${C1}/${uid(1)}.webm`, durationMs: 5000 } }); assert.deepEqual((await ve(ANA))[0], [C1, "Nota de voz (0:05)"]);
  base = null; await minuto(); await pide(ANA, { status: "archived" }); await alDia(); base = "caida"; await dice(ANA, "archivada"); assert.deepEqual(await ve(ANA, "archived"), [[C1, "archivada"]]); assert.deepEqual((await ve(ANA)).map(([id]) => id), [C2]);
  const { conversationId: nueva } = await call(BETO, "chat", "POST", { body: { professionalId: uid(13), openConversation: true } }); await de(nueva).borrar(); await dice(BETO, "hola", nueva); assert.deepEqual((await ve(BETO))[0], [nueva, "hola"]); assert.deepEqual((await ve(CARLA)).find(([id]) => id === nueva), [nueva, null]);
});

enLosDos("with a full list, the one just written comes up to the first place, and the list stays at 50", async (gente) => {
  await admin(`insert into auth.users select ('00000000-0000-4000-9000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,55) i;insert into profiles(id,full_name) select id,'x' from auth.users where id::text like '%-9000-%';
    insert into direct_conversations(client_id,professional_id,professional_profile_id,last_message,last_message_at) select id,'${PRO_BETO}','${BETO}','z',now()-interval '1 hour' from profiles where id::text like '%-9000-%';update direct_conversations set last_message_at=now()-interval '2 days' where id='${C1}'`);
  await encender("on", gente); assert.ok(!(await ve(BETO)).some(([id]) => id === C1)); base = "caida"; await dice(BETO, "sube"); await alDia(); const filas = await ve(BETO); assert.equal(filas.length, 50); assert.deepEqual(filas[0], [C1, "sube"]); assert.equal(new Set(filas.map(([id]) => id)).size, 50);
  assert.ok(!(await ve(BETO, "archived")).length);
});

enLosDos("what takes something away counts for the two from that moment: a deleted message, a block, a conversation that somebody removed", async (gente) => {
  await encender("on", gente); await abre(BETO); const m = await dice(ANA, "se borra"); await dice(CARLA, "x", C2); await alDia(); const n = await conteo(BETO); assert.equal(n, 1); base = "caida"; await abre(ANA, C2);
  const suyo = await conteo(ANA); await dice(CARLA, "para Ana", C2).catch(() => {}); assert.equal((await borra(ANA, m.id)).status, 200); await alDia(); assert.equal(await conteo(ANA), suyo, "one's own deletion does not move one's own number"); for (const quien of [ANA, BETO]) assert.equal(new Map(await ve(quien)).get(C1), "Se eliminó este mensaje"); assert.deepEqual([await conteo(BETO), await enElDiseno(BETO)], [0, 0]);
  base = null; await minuto(); await alDia(); for (const quien of [ANA, BETO]) assert.equal(new Map(await ve(quien)).get(C1), "Se eliminó este mensaje"); assert.equal(await conteo(BETO), 0);
  // An earlier one, or one already read: the list and the number do not change.
  const a = await dice(ANA, "anterior"); await abre(BETO); await dice(ANA, "ultima"); await alDia(); base = "caida"; await borra(ANA, a.id); await alDia(); assert.equal(new Map(await ve(BETO)).get(C1), "ultima"); assert.equal(await conteo(BETO), 1); base = null; await minuto(); await alDia(); assert.equal(await conteo(BETO), 1);
  // Edited: whoever wrote it, now; the other one, later.
  base = "caida"; const u = (await many("select id from direct_messages where body='ultima'"))[0].id; await edita(ANA, u, "corregida"); await alDia(); assert.equal(new Map(await ve(ANA)).get(C1), "corregida"); assert.equal(new Map(await ve(BETO)).get(C1), "ultima");
  // Removed by one: only for that one.
  assert.equal((await quita(BETO)).status, 200); await alDia(); assert.deepEqual([await ve(BETO), await conteo(BETO)], [[], 0]); assert.equal((await ve(ANA)).length, 2); base = null; await minuto(); await alDia(); assert.deepEqual(await ve(BETO), []);
  await dice(ANA, "vuelve"); await alDia(); assert.deepEqual(await ve(BETO), [[C1, "vuelve"]]); assert.equal(await conteo(BETO) > 0, true);
  // Blocked: out of the two lists and of the number; in the list of blocked ones only of whoever blocked.
  base = "caida"; await dice(BETO, "no sale"); assert.equal((await bloquea(ANA)).status, 200); await alDia(); assert.deepEqual([(await ve(ANA)).map(([id]) => id), await ve(BETO), await conteo(BETO), await enElDiseno(BETO)], [[C2], [], 0, 0]);
  const bloqueadas = (await lista(ANA, "blocked")).conversations; assert.deepEqual(bloqueadas.map((c) => [c.id, c.status, c.blocked_by, c.professional_whatsapp]), [[C1, "blocked", ANA, null]]); assert.deepEqual(await ve(BETO, "blocked"), []); assert.ok(!JSON.stringify([bloqueadas, await lista(ANA)]).includes("no sale"));
  // The one who is blocked: not a question more. And if Supabase says that the other one blocked first, it is theirs.
  assert.equal((await pregunta(() => lista(BETO, "blocked"))).base.filter((t) => t === "direct_conversations").length, 1); await many("update direct_conversations set status='blocked',blocked_by=$2 where id=$1", [C1, BETO]); assert.deepEqual([await ve(ANA, "blocked"), (await ve(BETO, "blocked")).map(([id]) => id)], [[], [C1]]); await many("update direct_conversations set status='open',blocked_by=null where id=$1", [C1]);
  base = null; await minuto(); await alDia(); assert.deepEqual([(await ve(ANA)).map(([id]) => id), await ve(BETO), (await ve(ANA, "blocked")).map(([id]) => id), await ve(BETO, "blocked")], [[C2], [], [C1], []]);
});

enLosDos("the unread number of whoever reads or marks, while it waits", async (gente) => {
  await encender("on", gente); await dice(ANA, "nueva"); await alDia(); const n = await conteo(BETO); assert.ok(n > 0); base = "caida"; assert.equal((await abre(BETO)).status, 200); await alDia();
  assert.deepEqual([await conteo(BETO), await enElDiseno(BETO), (await lista(BETO)).conversations[0].professional_unread_count], [0, 0, 0]); assert.equal((await many("select professional_unread_count n from direct_conversations where id=$1", [C1]))[0].n, n, "Supabase still says the one of before");
  // One that arrived after what was read goes on being new.
  await many("update direct_conversations set last_message_at=now()+interval '1 second',professional_unread_count=1 where id=$1", [C1]); await alDia(); assert.equal(await conteo(BETO), 1);
  await pide(BETO, { read: true }); await alDia(); assert.equal(await conteo(BETO), 0); await pide(BETO, { read: false }); await alDia(); assert.deepEqual([await conteo(BETO), await enElDiseno(BETO)], [1, 1]);
});

/** One of Beto that Supabase refused, because Ana blocked while it waited. */
const rechazado = async (texto = "no llegó") => { base = "caida"; const m = await dice(BETO, texto); await bloquea(ANA); base = null; await minuto(); return m.id; };
const suyos = async (quien) => (await abre(quien)).messages.filter((m) => m.envio).map((m) => [m.id, m.envio, m.quitable ?? false]);

test("a message that was refused is taken away only by whoever wrote it, and does not come back", async () => {
  await encender(); const m = await rechazado(); assert.deepEqual(await suyos(BETO), [[m, "rechazado", true]]); assert.deepEqual(await suyos(ANA), []); assert.equal(espera(), 0);
  const guardado = JSON.stringify(await de().filas());
  for (const [quien, id, c] of [[ANA, m], [CARLA, m], [null, m], [CARLA, m, C2], [BETO, m, C2], [BETO, uid(77)], [BETO, "x"], [BETO, m, "x' or 1=1--"], [BETO, m, uid(404)]]) assert.ok((await retira(quien, id, c)).status >= 400); assert.equal(JSON.stringify(await de().filas()), guardado);
  await many("update profiles set is_disabled=true where id=$1", [BETO]); assert.equal((await retira(BETO, m)).status, 401); await many("update profiles set is_disabled=false where id=$1", [BETO]); assert.ok((await retira({ id: BETO, totp: true, aal: "aal1" }, m)).status >= 400); assert.equal(JSON.stringify(await de().filas()), guardado);
  llamadas = []; await retira(CARLA, m); await retira(null, m); assert.deepEqual(llamadas, []); corte = "quitar"; assert.equal((await retira(BETO, m)).status, 500); corte = null; assert.deepEqual(await suyos(BETO), [[m, "rechazado", true]]);
  sql().exec("update message_outbox set at=at-60000"); assert.equal((await retira(BETO, m)).status, 200); assert.deepEqual(await suyos(BETO), []); const [f] = (await de().filas()).filter((x) => x.id === m); assert.deepEqual([f.estado, f.texto, f.datos], ["dicho", "", null], "nothing of it is left"); assert.equal(espera(), null); assert.equal((await retira(BETO, m)).status, 404);
  // Two of them: the other one stays.
  await pide(ANA, { action: "unblock" }); base = "caida"; const a = await dice(BETO, "a"), b = await dice(BETO, "b"); await bloquea(ANA); base = null; await minuto(); await retira(BETO, a.id); assert.deepEqual(await suyos(BETO), [[b.id, "rechazado", true]]);
});

test("one that may still be delivered, or that Supabase has, is not taken away", async () => {
  await encender(); base = "caida"; const m = await dice(BETO, "en camino"); assert.equal((await retira(BETO, m.id)).status, 404); base = null; await minuto(); assert.equal((await retira(BETO, m.id)).status, 404); assert.equal((await many("select body from direct_messages where id=$1", [m.id]))[0].body, "en camino");
});

test("refused by a block that has not arrived: it is taken away at once, its files go later, and nothing brings it back", async () => {
  await encender(); base = "caida"; const ruta = `${C1}/${BETO}/f.png`, s = llave(), foto = () => send(BETO, { conversationId: C1, message: "", sendKey: s, attachmentUrls: [{ path: ruta, name: "f.png", type: "image/png", size: 10 }] }), m = (await foto()).message.id; await bloquea(ANA); assert.deepEqual(await suyos(BETO), [[m, "rechazado", true]]);
  assert.equal((await retira(BETO, m)).status, 200); assert.deepEqual(await suyos(BETO), []); assert.deepEqual(globalThis.__removed, []); assert.ok((await bloquea(ANA)).status < 500); assert.deepEqual(await suyos(BETO), [], "a second block says nothing of it"); assert.ok(espera() === 1);
  base = null; await minuto(); assert.deepEqual(globalThis.__removed, [ruta]); assert.deepEqual(await suyos(BETO), []); assert.equal((await de().filas()).find((x) => x.id === m).estado, "dicho"); assert.equal((await many("select count(*) n from direct_messages where id=$1", [m]))[0].n, 0);
  // It did arrive, and only its answer was lost: then it is a message like any other.
  await pide(ANA, { action: "unblock" }); const r = globalThis.__db.rpc; globalThis.__db.rpc = async (n, a) => { const x = await r(n, a); return n === "save_messages_from_object" ? { data: null, error: { message: "timeout" } } : x; }; const l = await dice(BETO, "si llegó"); globalThis.__db.rpc = r; base = "caida"; await bloquea(ANA); await retira(BETO, l.id); base = null; await minuto(); assert.equal((await abre(BETO)).messages.at(-1).body, "si llegó");
});

test("another account, no session, a closed one, one without its second step and a blocked one: no text, no number, no signal", async () => {
  await encender(); await dice(ANA, "vista"); await alDia(); const fuera = [CARLA, null, { id: ANA, totp: true, aal: "aal1" }], limpio = async (quienes) => { for (const quien of quienes) for (const q of ["", "?status=archived", "?status=blocked", "?conteo=1", `?id=${C1}`]) { const r = await call(quien, "chat", "GET", { query: q }); assert.ok(!/SECRETO/.test(JSON.stringify(r)), q); if (quien !== CARLA) assert.ok(r.status >= 400 && r.unread === undefined && !r.conversations, `${JSON.stringify(quien)} ${q}`); } };
  const n = await conteo(CARLA); base = "caida"; globalThis.__signals = []; await dice(ANA, "SECRETO"); await limpio(fuera); assert.ok(!/SECRETO/.test(JSON.stringify([await lista(BETO), await abre(BETO)]))); assert.equal(await conteo(CARLA), n); llamadas = []; await lista(CARLA); await conteo(CARLA); assert.deepEqual(llamadas, [], "the object is not even called for somebody else"); assert.ok(!JSON.stringify(globalThis.__signals).includes(CARLA)); assert.ok(!globalThis.__signals.some(([q]) => q === "mensaje"));
  await many("update profiles set is_disabled=true where id=$1", [ANA]); await limpio([ANA]); await many("update profiles set is_disabled=false where id=$1", [ANA]);
  // Whoever is blocked sees neither the conversation nor its number, and what the other one was writing never.
  await bloquea(BETO); assert.ok(!JSON.stringify([await lista(BETO), await lista(ANA)]).includes("SECRETO")); assert.ok(!(await ve(ANA)).some(([id]) => id === C1)); assert.deepEqual(await ve(ANA, "blocked"), []);
  // The object, asked by itself.
  const o = de(), plano = (x) => JSON.parse(JSON.stringify(x)); assert.equal(await o.paraLista({ conversacion: C1, persona: CARLA }), null); assert.ok(!/SECRETO/.test(JSON.stringify(await o.paraLista({ conversacion: C1, persona: BETO })))); assert.deepEqual(plano(await o.quitar({ conversacion: C1, persona: CARLA, id: (await o.filas())[0].id })), { no: "falta" });
  for (const f of [() => o.paraLista({ conversacion: C2, persona: ANA }), () => o.quitar({ conversacion: C2, persona: ANA, id: uid(1) })]) await assert.rejects(async () => { await f(); }); assert.equal(await de(C2).paraLista({ conversacion: C2, persona: ANA }), null);
  // Of what the other one changes, neither the text nor the files.
  base = null; await minuto(); await pide(BETO, { action: "unblock" }); const f = (await send(ANA, { conversationId: C1, message: "", sendKey: llave(), attachmentUrls: [{ path: `${C1}/${ANA}/p.png`, name: "p.png", type: "image/png", size: 10 }] })).message.id, t = (await dice(ANA, "t")).id; base = "caida"; await edita(ANA, t, "SECRETO"); await borra(ANA, f); const suyo = plano(await o.paraLista({ conversacion: C1, persona: BETO })); assert.deepEqual(suyo.cambios.map((x) => x.tipo), ["eliminar"]); assert.ok(!/SECRETO|p\.png/.test(JSON.stringify(suyo)));
});

const lecturas = { lista: (q) => lista(q), archivadas: (q) => lista(q, "archived"), bloqueadas: (q) => lista(q, "blocked"), conteo: (q) => call(q, "chat", "GET", { query: "?conteo=1" }), diseño: (q) => enElDiseno(q) };
enLosDos("off, in every way of being off, and with nothing waiting: the same questions and the same answer as today", async (gente) => {
  await encender("off", gente); await dice(CARLA, "x", C2); await abre(ANA, C2); await alDia(); const todo = async () => { const sale = {}; for (const [q, f] of Object.entries(lecturas)) for (const quien of [ANA, BETO]) sale[`${q} ${quien.slice(-1)}`] = await pregunta(() => f(quien)); return sale; };
  await todo(); await alDia(); process.env.MENSAJES_DO_WRITE = "0"; const hoy = await todo(); process.env.MENSAJES_DO_WRITE = "1";
  for (const modo of ["off", "compare", "on"]) { pon("list", modo); llamadas = []; assert.deepEqual(await todo(), hoy, modo); assert.deepEqual(llamadas, []); }
  // With something that waits, off is what Supabase says.
  base = "caida"; await dice(ANA, "espera"); await alDia(); process.env.MENSAJES_DO_WRITE = "0"; const conCola = await todo(); process.env.MENSAJES_DO_WRITE = "1";
  for (const apagar of [() => pon("list", "off"), () => sql().exec(undo), () => { sql().exec(d0062); pon("list", "on"); process.env.CHAT_D1_READ = "0"; }]) { apagar(); if (process.env.CHAT_D1_READ === "0") { assert.ok(!JSON.stringify(await lista(ANA)).includes("espera")); continue; } llamadas = []; assert.deepEqual(await todo(), conCola, String(apagar)); assert.deepEqual(llamadas, []); }
  process.env.CHAT_D1_READ = "1"; assert.deepEqual((await ve(ANA))[0], [C1, "espera"], "and back");
  base = null; await minuto(); const m = await rechazado(); pon("list", "off"); assert.deepEqual(await suyos(BETO), [[m, "rechazado", false]]); assert.equal((await retira(BETO, m)).status, 404);
});

test("D1 or the object do not answer: the list is the one of Supabase, and nobody waits for long", async () => {
  await encender("on", false); base = "caida"; await dice(ANA, "espera");
  corte = "paraLista"; assert.ok(!JSON.stringify(await lista(ANA)).includes("espera")); corte = null; const d1 = globalThis.__d1; globalThis.__d1 = { ...d1, prepare: (q) => (/message_outbox/.test(q) ? { bind: () => ({ all: () => new Promise(() => {}) }) } : d1.prepare(q)) };
  const t = Date.now(); assert.equal((await lista(ANA)).status, 200); assert.ok(Date.now() - t < 2_000); globalThis.__d1 = d1; globalThis.__env = {}; assert.equal((await lista(ANA)).status, 200); globalThis.__env = { MENSAJES: enlace }; assert.deepEqual((await ve(ANA))[0], [C1, "espera"]);
});

test("compare: Supabase answers; what arrived is counted, equal or not, without a text or a person", async () => {
  // What closes a delivery goes on after it: here it is always late, as on a busy computer, and what is looked at waits for it and not for a while.
  globalThis.__sinLimite = true; tarda = { entregado: 80 };
  await encender("compare"); const cuentas = () => [cuenta("lista_igual"), cuenta("dif_lista")], reloj = globalThis.setTimeout;
  /** The list of this person while something waits; it arrives, and `despues` happens, before it is looked at again. */
  const con = async (quien, hacer, despues = () => {}) => {
    base = "caida"; await hacer(); await alDia(); let primera = true;
    globalThis.setTimeout = (f, ms, ...a) => { if (ms !== 2_000 || !primera) return reloj(f, ms, ...a); primera = false; return reloj(async () => { base = null; sql().exec("update message_outbox set next=0,at=at-60000"); await mod.atenderBuzones(globalThis.__db); for (let i = 0; espera() === 1 && i < 6_000; i++) await new Promise((r) => reloj(r, 5)); await despues(); f(); }, 0); };
    try { const r = await lista(quien); await settle(); assert.equal(primera, false); return JSON.stringify(r); } finally { globalThis.setTimeout = reloj; }
  };
  assert.ok(!(await con(ANA, () => dice(ANA, "espera"))).includes("espera")); assert.deepEqual(cuentas(), [1, 0]);
  const id = (await many("select id from direct_messages where body='espera'"))[0].id; assert.ok((await con(BETO, () => borra(ANA, id))).includes("espera")); assert.deepEqual(cuentas(), [2, 0]);
  await con(BETO, () => quita(BETO)); assert.deepEqual(cuentas(), [3, 0]); await dice(ANA, "otra"); await alDia();
  // Something came after it: not counted. Different in Supabase: counted, with where to look.
  await con(ANA, () => dice(ANA, "uno"), () => many("update direct_conversations set last_message='z',last_message_at=now()+interval '1 minute' where id=$1", [C1])); assert.deepEqual(cuentas(), [3, 0]); const antes = (await many("update direct_conversations set last_message_at=date_trunc('milliseconds',now()) where id=$1 returning last_message_at::text h", [C1]))[0].h;
  // Supabase refused it: whoever wrote it is told, and it says nothing of the list.
  await con(ANA, () => dice(ANA, "rechazado"), () => many("update direct_conversations set last_message='otra cosa',last_message_at=$2 where id=$1", [C1, antes])); assert.deepEqual(cuentas(), [3, 0]);
  await con(ANA, () => dice(ANA, "dos"), () => many("update direct_conversations set last_message='distinta' where id=$1", [C1])); assert.deepEqual(cuentas(), [3, 1]); assert.deepEqual({ ...sql().prepare("select conversation_id c,message_id m,what w from message_shadow_differences where what='lista'").get() }, { c: C1, m: null, w: "lista" });
});

// MEDIR=1: requests to Supabase | D1 | objects of each reading.
if (process.env.MEDIR) test("count", async (t) => {
  const mide = async () => { const d1 = globalThis.__d1; let d = 0; const cuentaD1 = (s) => ({ ...s, bind: (...v) => cuentaD1(s.bind(...v)), all: () => { d++; return s.all(); }, run: () => { d++; return s.run(); } }); globalThis.__d1 = { sql: d1.sql, prepare: (q) => cuentaD1(d1.prepare(q)), batch: (l) => { d++; return d1.batch(l); } }; const sale = {}; for (const [q, f] of Object.entries(lecturas)) { d = 0; llamadas = []; const { base: b } = await pregunta(() => f(ANA)); sale[q] = `${b.length} | ${d} | ${llamadas.length}`; } globalThis.__d1 = d1; return sale; };
  for (const gente of [true, false]) { await encender(process.env.MEDIR === "antes" ? "off" : "on", gente); await abre(ANA); await abre(ANA, C2); await alDia(); await mide(); await alDia(); const nada = await mide(); base = "caida"; await dice(ANA, "espera"); await alDia(); const algo = await mide(); await bloquea(ANA); await alDia(); const bloqueo = await mide(); for (const q of Object.keys(nada)) t.diagnostic(`${gente ? "D1" : "Supabase"} ${q}: nothing ${nada[q]} || a message ${algo[q]} || a block ${bloqueo[q]}`); base = null; await minuto(); await pide(ANA, { action: "unblock" }); }
});
