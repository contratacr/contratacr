// Run: node --test tests/direct-chat/mensajes-buzon-do.test.mjs
// A text message saved first in the object of its conversation, and Supabase behind (docs/infra/mensajes-do.md, section 12): the real object in workerd, the
// real chat routes, the real functions of the database (840 and 854 as shipped) on an in-memory Postgres and the real tables of D1. With any call cut, late or
// lost and either side down, every message that was accepted is there once and in its order, and nobody else reads or writes. Nothing leaves this machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, C1, C2, CARLA, PATH, PRO_BETO, STUBS, bundle, call, client, count, many, on as copyOn, pg, read, send, settle, uid } from "./_chat.mjs";

STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push([k,...a]);};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje'),avisarMensajePorId=say('mensaje');";
// Two people at once: each request keeps its own.
STUBS["@/lib/supabase/get-user"] = "export const safeGetUser=async(s)=>{const w=s?.quien??globalThis.__who;return w?{id:w.id,email:null}:null;};export const knownPerson=safeGetUser;";
const codigo = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import worker, { Conversacion as Base } from "./cloudflare-worker-mensajes.js";
  export class Conversacion extends Base {
    ahora() { return Date.now() + (this.adelanto ?? 0); }
    async guarda() { const t = this.sql("select name from sqlite_master where type='table' and name in('hilo','buzon','buzon_de') order by name").toArray().map((x) => x.name);
      return { tablas: t, filas: t.includes("buzon") ? this.sql("select * from buzon order by n").toArray() : [], alarma: await this.ctx.storage.getAlarm() }; }
    correr(ms) { this.adelanto = ms; }
    async despierta(ms) { this.adelanto = ms; await this.alarm(); this.adelanto = 0; }
    morir() { this.ctx.abort("test"); }
  }
  export default worker;` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: codigo, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id = C1) => real.get(real.idFromName(id)), plano = (x) => JSON.parse(JSON.stringify(x));
const mod = await bundle("export * from './src/lib/direct-chat/buzon';export * from './src/lib/direct-chat/buzon-minuto';export * from './src/lib/direct-chat/objeto';export * from './src/lib/projects/project-conversation';");
const m840 = read(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/840_message_sent_once.sql`).find((f) => existsSync(f))).replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "");
const m854 = read("supabase/migrations/854_messages_from_their_object.sql"), RPC = "save_messages_from_object";

let cortes = {}, llamadas = [], base = null;
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => {
  llamadas.push(metodo); let corte = cortes[metodo]; if (typeof corte === "function") corte = corte();
  if (corte === "antes") throw new Error("cut");
  if (corte === "luego") { setTimeout(() => real.get(id)[metodo](...a).catch(() => {}), 300); throw new Error("cut"); }
  if (corte === "tarde") await new Promise((r) => setTimeout(r, 2_600));
  const r = await real.get(id)[metodo](...a);
  if (corte === "despues") throw new Error("cut");
  return plano(r ?? null);
} }) };
const sql = () => globalThis.__d1.sql, admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
beforeEach(async () => {
  for (const k of ["MENSAJES_DO_WRITE", "MENSAJES_DO_READ", "MENSAJES_DO", "CHAT_LEAN_REREAD"]) delete process.env[k];
  cortes = {}; llamadas = []; base = null; Object.assign(globalThis, { __env: { MENSAJES: enlace }, __signals: [], __counted: [], __outside: [], __pushes: 0 });
  for (const id of [C1, C2]) { await de(id).correr(0); await de(id).borrar(); }
  const sesion = globalThis.__session; globalThis.__session = () => ({ ...sesion(), quien: globalThis.__who });
  await admin(m840); await admin(m854);
  const r = globalThis.__db.rpc; globalThis.__db.rpc = async (name, a) => {
    if (name !== RPC && !name.startsWith("send_direct")) return r(name, a);
    const como = typeof base === "function" ? base(name) : base;
    if (como === "caida") return { data: null, error: { message: "fetch failed" } };
    if (como === "lenta") await new Promise((ya) => setTimeout(ya, 3_500));
    const x = await r(name, a); return como === "perdida" ? { data: null, error: { message: "timeout" } } : x;
  };
  for (const m of ["0029_message_objects", "0035_chat_reread", "0038_message_objects_read"]) sql().exec(read(`cloudflare/d1/datos/migrations/${m}.sql`));
});
const alcance = (v) => sql().prepare("update message_object_state set v=? where k='write'").run(v);
const encender = (v = "all") => { sql().exec(read("cloudflare/d1/datos/migrations/0040_message_outbox.sql")); process.env.MENSAJES_DO_WRITE = "1"; alcance(v); };
let k = 0; const llave = () => uid(900_000 + ++k);
const dice = (quien, message, mas = {}) => send(quien, { conversationId: C1, message, sendKey: llave(), ...mas });
const nota = (id = C1) => sql().prepare("select * from message_outbox where conversation_id=?").get(id);
const vence = () => sql().exec("update message_outbox set next=0,at=at-60000"), minuto = async () => { vence(); const r = await mod.atenderBuzones(globalThis.__db); await settle(); return r; };
const textos = async (id = C1) => (await many("select body from direct_messages where conversation_id=$1 order by created_at,id", [id])).map((m) => m.body);
const nuevos = async (id = C1) => (await textos(id)).slice(id === C1 ? 3 : 1);
const ve = async (quien, id = C1) => { const r = await call(quien, "chat", "GET", { query: `?id=${id}` }); return r.messages?.map((m) => [m.body, m.envio ?? null]).slice(id === C1 ? 3 : 1); };
const avisos = (quien) => count(`select count(*) n from notifications where user_id='${quien}'`), empujes = () => count("select count(*) n from notification_push_outbox");
const fila = async (id = C1) => (await many("select last_message,last_sender_id,client_unread_count c,professional_unread_count p,client_archived_at a,professional_archived_at b,client_deleted_at d,professional_deleted_at e from direct_conversations where id=$1", [id]))[0];
const bloquear = (quien = BETO) => call(quien, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }), desbloquear = (quien = BETO) => call(quien, "chat", "PATCH", { body: { conversationId: C1, action: "unblock" } });

test("off, in every way of being off: the object hears nothing and everything is saved as today", async () => {
  const casos = [() => {}, () => encender("off"), () => alcance("chosen"), () => { alcance("all"); sql().prepare("insert into message_objects(conversation_id,client_id,professional_profile_id,writes) values(?,?,?,0)").run(C1, ANA, BETO); }, () => { sql().exec("update message_objects set writes=null"); globalThis.__env = {}; }, () => { globalThis.__env = { MENSAJES: enlace }; process.env.MENSAJES_DO_WRITE = "0"; }];
  for (const [i, apagar] of casos.entries()) { apagar(); const r = await dice(ANA, `m${i}`); assert.equal(r.status, 200); assert.equal(r.message.body, `m${i}`); assert.equal(r.message.envio, undefined); }
  assert.deepEqual(llamadas, []); assert.deepEqual(await nuevos(), casos.map((_, i) => `m${i}`)); if (nota()) assert.fail("noted");
  process.env.MENSAJES_DO_WRITE = "1"; alcance("chosen"); sql().exec("update message_objects set writes=1"); await dice(ANA, "elegida"); assert.ok(llamadas.includes("escribir")); llamadas = []; await send(ANA, { conversationId: C2, message: "otra", sendKey: llave() }); assert.deepEqual(llamadas, []);
});

test("on, Supabase ends with the same as today: the message, the conversation, the notice, the push, the count and the e-mail, once", async () => {
  const pasos = async () => {
    await many("update direct_messages set read_at=now()"); await many("update direct_conversations set client_unread_count=0,professional_unread_count=0,client_archived_at=now(),professional_archived_at=now(),professional_deleted_at=now()");
    const cita = (await many("select id from direct_messages where conversation_id=$1 order by created_at limit 1", [C1]))[0].id, ajena = (await many("select id from direct_messages where conversation_id=$1", [C2]))[0].id;
    const r = [await dice(ANA, "  uno  ", { replyToId: cita }), await dice(ANA, "dos", { replyToId: ajena }), await dice(BETO, "tres")]; await send(CARLA, { conversationId: C2, message: "x".repeat(300), sendKey: llave() });
    const m = await many("select body,sender_id,reply_to_id,attachment_urls,message_type,voice_key,read_at is null r,delivered_at,edited_at from direct_messages where conversation_id=$1 order by created_at", [C1]);
    return { m, f: { ...await fila(), a: !!(await fila()).a, b: !!(await fila()).b }, avisos: [await avisos(ANA), await avisos(BETO)], push: await empujes(), directo: globalThis.__pushes, fuera: globalThis.__outside.map(([, solo]) => solo), dicho: r.map((x) => [x.status, x.message.body, x.message.reply_to_id, x.message.sender_id, x.message.attachment_urls, x.conversationId, x.created]), senales: globalThis.__signals.filter(([q]) => q === "mensaje").map(([, c, q]) => [c.id, q]), cuenta: globalThis.__counted.length };
  };
  const hoy = await pasos();
  await admin("delete from notifications;delete from direct_messages where body in('uno','dos','tres') or length(body)=300;update direct_conversations set last_message=null"); globalThis.__signals = []; globalThis.__counted = []; globalThis.__outside = []; globalThis.__pushes = 0;
  await many("delete from notification_push_outbox"); const antes = hoy.push; encender(); const ahora = await pasos(); assert.ok(antes > 0); assert.deepEqual({ ...ahora, push: 0, avisos: 0 }, { ...hoy, push: 0, avisos: 0 }); assert.deepEqual(ahora.avisos, [2, 1]); assert.ok(ahora.push >= 2);
  assert.ok(llamadas.includes("escribir")); assert.equal(nota(), undefined); assert.equal(nota(C2), undefined); assert.ok((await de().guarda()).filas.every((f) => f.estado === "guardado" && f.texto === ""), "its text leaves");
  // The first message ever of a client is counted, once.
  await admin(`delete from direct_messages where conversation_id='${C1}';update direct_conversations set last_message_at=null where id='${C1}'`); globalThis.__counted = []; const s = llave(); const a = await send(ANA, { conversationId: C1, message: "primero", sendKey: s }); assert.deepEqual(globalThis.__counted, [a.message.id]);
});

test("the same key is one message, also at once; with something else it is refused; one that Supabase had from before is found", async () => {
  const vieja = llave(); await send(ANA, { conversationId: C1, message: "de antes", sendKey: vieja }); encender();
  const s = llave(), r = await Promise.all(Array.from({ length: 6 }, () => send(ANA, { conversationId: C1, message: "una vez", sendKey: s }))); assert.deepEqual([...new Set(r.map((x) => x.status))], [200]); assert.equal(new Set(r.map((x) => x.message.id)).size, 1); assert.deepEqual(await nuevos(), ["de antes", "una vez"]);
  const otra = await send(ANA, { conversationId: C1, message: "otra cosa", sendKey: s }); assert.deepEqual([otra.status, otra.code], [409, "send-key-reused"]); const mia = await send(BETO, { conversationId: C1, message: "de Beto", sendKey: s }); assert.equal(mia.status, 200, "the key is of each person");
  const igual = await send(ANA, { conversationId: C1, message: "de antes", sendKey: vieja }); assert.equal(igual.status, 200); assert.equal((await send(ANA, { conversationId: C1, message: "cambiado", sendKey: vieja })).status, 409); assert.deepEqual(await nuevos(), ["de antes", "una vez", "de Beto"]);
  // Two days later Supabase forgot the key and the object did not; a week later, the other way.
  await admin("delete from direct_message_sends"); assert.equal((await send(ANA, { conversationId: C1, message: "una vez", sendKey: s })).message.id, r[0].message.id); assert.equal((await send(ANA, { conversationId: C1, message: "otra cosa", sendKey: s })).status, 409); assert.equal(await avisos(BETO), 1); assert.equal((await nuevos()).length, 3);
  assert.equal(globalThis.__pushes, 3, "nobody hears twice");
});

test("Supabase down: the message is accepted, only its author sees it, and it arrives later, in order and once", async () => {
  encender(); await dice(BETO, "antes"); const oidos = globalThis.__pushes; base = "caida";
  const r = [await dice(ANA, "uno"), await dice(BETO, "dos"), await dice(ANA, "tres")]; assert.deepEqual(r.map((x) => [x.status, x.message.envio]), Array(3).fill([200, "espera"])); assert.deepEqual(await nuevos(), ["antes"]); assert.equal(globalThis.__pushes, oidos); assert.equal(nota().waits, 1); assert.ok(nota().tries > 0 && nota().next > Date.now() + 50_000);
  sql().exec("update message_outbox set next=9e15"); assert.deepEqual(await ve(ANA), [["antes", null], ["uno", "espera"], ["tres", "espera"]]); assert.deepEqual(await ve(BETO), [["antes", null], ["dos", "espera"]]); assert.deepEqual(await minuto(), { atendidas: 1, quedan: 1 });
  await de().morir().catch(() => {}); base = null; globalThis.__signals = []; assert.deepEqual(await minuto(), { atendidas: 1, quedan: 0 }); assert.deepEqual(await nuevos(), ["antes", "uno", "dos", "tres"]); assert.equal(nota(), undefined); assert.equal(globalThis.__pushes, oidos + 3); assert.deepEqual(globalThis.__signals.filter(([q]) => q === "mensaje").map(([, , q]) => q), [ANA, BETO, ANA]);
  assert.deepEqual(r.map((x) => x.message.id), (await many("select id from direct_messages where conversation_id=$1 order by created_at", [C1])).slice(4).map((m) => m.id), "the identifier it was given"); assert.deepEqual(await ve(ANA), [["antes", null], ["uno", null], ["dos", null], ["tres", null]]); assert.deepEqual(await minuto(), { atendidas: 0, quedan: 0 });
  // While one waits, the object gives nobody what it kept, and nobody may fill it: Supabase does not have the whole conversation.
  base = "caida"; await dice(ANA, "tapa"); assert.deepEqual(plano(await de().leer({ conversacion: C1, persona: ANA, vuelta: "1.0" })), {}); base = null; await minuto(); assert.ok(plano(await de().leer({ conversacion: C1, persona: ANA, vuelta: "1.0" })).sello); await admin("delete from direct_messages where body='tapa'");
  // Nobody has to wait for the minute: the next message of anybody, or opening the conversation, takes them too.
  base = "caida"; await dice(ANA, "cuatro"); base = null; await dice(BETO, "cinco"); assert.deepEqual((await nuevos()).slice(4), ["cuatro", "cinco"]); base = "caida"; await dice(ANA, "seis"); base = null; vence(); await ve(BETO); assert.deepEqual((await nuevos()).slice(4), ["cuatro", "cinco", "seis"]);
});

test("Supabase slow, or its answer lost: the person does not wait for it and nothing is repeated", async () => {
  encender(); base = "lenta"; const desde = Date.now(), pide = app(ANA, { conversationId: C1, message: "lento", sendKey: llave() }), r = await pide; assert.ok(Date.now() - desde < 3_300); assert.equal((await r.json()).message.envio, "espera"); base = null; await settle(); await settle(); assert.deepEqual(await nuevos(), ["lento"]); assert.equal(nota(), undefined);
  base = "perdida"; const s = llave(); assert.equal((await send(ANA, { conversationId: C1, message: "perdido", sendKey: s })).message.envio, "espera"); assert.deepEqual(await nuevos(), ["lento", "perdido"]); assert.deepEqual((await ve(ANA)).map(([t]) => t), ["lento", "perdido"], "once on the screen"); base = null;
  assert.equal((await send(ANA, { conversationId: C1, message: "perdido", sendKey: s })).status, 200); await minuto(); assert.deepEqual(await nuevos(), ["lento", "perdido"]); assert.equal(nota(), undefined); assert.equal(await count(`select count(*) n from notifications where user_id='${BETO}'`), 1);
});
const app = (quien, body) => { globalThis.__who = { id: quien }; return import("./_chat.mjs").then((m) => m.app.chat.POST(new Request("https://site.test/api/x", { method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify(body) }))); };

test("any call to the object or to D1 cut before, after or late: accepted, once, and what waits goes first", async () => {
  encender(); let n = 0; const espero = [];
  for (const metodo of ["escribir", "pendientes", "entregado", "cambiar", "cambiado"]) for (const como of ["antes", "despues", "tarde"]) {
    if (como === "tarde" && metodo !== "escribir") continue;
    cortes = { [metodo]: como }; const t = `c${n++}`, r = await dice(n % 2 ? ANA : BETO, t); assert.equal(r.status, 200, `${metodo} ${como}`); espero.push(t); cortes = {}; const u = `c${n++}`; assert.equal((await dice(ANA, u)).status, 200); espero.push(u); await minuto(); assert.deepEqual(await nuevos(), espero, `${metodo} ${como}`); assert.deepEqual((await ve(ANA)).map(([x, e]) => [x, e]), espero.map((x) => [x, null]), `${metodo} ${como}`);
  }
  // The call fails and the message arrives a moment later: nobody has gone another way yet, so it is never twice, not even on the screen.
  cortes = { escribir: "luego" }; await dice(ANA, "luego"); cortes = {}; espero.push("luego"); assert.deepEqual(await nuevos(), espero); assert.deepEqual((await ve(ANA)).map(([x]) => x), espero); await minuto(); assert.deepEqual(await nuevos(), espero);
  // D1 does not answer: what waits is asked to the object itself; with neither of them nobody knows, and the message is not accepted.
  base = "caida"; await dice(ANA, "espera"); base = null; espero.push("espera"); const d1 = globalThis.__d1, roto = { prepare: () => { const q = { bind: () => q, all: async () => { throw new Error("D1 down"); }, run: async () => { throw new Error("D1 down"); } }; return q; }, batch: async () => { throw new Error("D1 down"); } };
  globalThis.__d1 = roto; assert.equal((await dice(BETO, "sin D1")).status, 200); espero.push("sin D1"); assert.deepEqual(await nuevos(), espero); cortes = { pendientes: "antes" }; assert.equal((await dice(BETO, "sin ninguno")).status, 500); assert.deepEqual(await nuevos(), espero); globalThis.__d1 = d1; cortes = {}; await minuto(); assert.equal(nota(), undefined);
});

test("a photo, a card or this switched off do not go ahead of what waits; they are refused, and work again after", async () => {
  encender(); const foto = () => send(ANA, { conversationId: C1, message: "", attachmentUrls: [{ path: PATH, name: "foto.png", type: "image/png", size: 10 }], sendKey: llave() }), tarjeta = () => mod.postCardMessage(globalThis.__db, { conversationId: C1, senderId: BETO, body: "tarjeta", card: { type: "x" }, key: llave() });
  base = (name) => (name === RPC ? "caida" : null); await dice(ANA, "uno"); assert.equal((await foto()).status, 500); assert.equal(await tarjeta().then((x) => x), null); alcance("off"); assert.equal((await dice(BETO, "apagado")).status, 500); assert.equal((await send(BETO, { conversationId: C1, message: "sin llave" })).status, 500); assert.deepEqual(await nuevos(), []);
  base = null; assert.equal((await dice(BETO, "dos")).status, 200); assert.equal((await foto()).status, 200); assert.ok(await tarjeta()); alcance("all"); await dice(ANA, "cinco"); assert.deepEqual(await nuevos(), ["uno", "dos", "Archivo adjunto", "tarjeta", "cinco"]); assert.match(read("src/lib/jobs/contar-postulacion.ts"), /MENSAJES_DO_WRITE === "1" && !\(await \(await import\("@\/lib\/direct-chat\/buzon"\)\)\.vaciar\(db, conversationId\)\)\) throw/);
  // The one of every minute works with everything off.
  base = "caida"; await dice(ANA, "seis"); base = null; delete process.env.MENSAJES_DO_WRITE; await minuto(); assert.equal((await nuevos()).at(-1), "seis");
});

test("a block wins over what waits: it is never delivered, whoever wrote it is told, and nobody else", async () => {
  encender(); base = "caida"; const s = llave(); await send(ANA, { conversationId: C1, message: "tarde", sendKey: s }); base = null; const antes = globalThis.__pushes; assert.equal((await bloquear()).status, 200); await minuto(); assert.deepEqual(await nuevos(), []); assert.equal(globalThis.__pushes, antes); assert.deepEqual([nota().waits], [0]);
  assert.deepEqual(await ve(ANA), [["tarde", "rechazado"]]); assert.deepEqual(await ve(BETO), []); assert.equal((await dice(ANA, "bloqueada")).status, 403); assert.deepEqual(await minuto(), { atendidas: 0, quedan: 0 });
  await desbloquear(); assert.equal((await dice(BETO, "ya")).status, 200); assert.deepEqual((await ve(ANA)).sort(), [["tarde", "rechazado"], ["ya", null]], "it is still told after another message"); assert.equal((await send(ANA, { conversationId: C1, message: "tarde", sendKey: s })).status, 200, "tried again, it goes to the end"); assert.deepEqual(await nuevos(), ["ya", "tarde"]); assert.deepEqual(await ve(ANA), [["ya", null], ["tarde", null]]); assert.equal(nota(), undefined);
  // Blocked between the reading of the route and the saving: refused in the answer, as today, and not told twice.
  base = (name) => { if (name === RPC && !ya) { ya = true; } return null; }; let ya = false; const rpc = globalThis.__db.rpc; globalThis.__db.rpc = async (name, a) => { if (name === RPC) await many("update direct_conversations set status='blocked' where id=$1", [C1]); return rpc(name, a); };
  const r = await dice(ANA, "cruce"); assert.ok(r.status >= 400); assert.equal(r.message, undefined); globalThis.__db.rpc = rpc; assert.deepEqual((await ve(ANA)).map(([t]) => t), ["ya", "tarde"]); assert.equal(nota(), undefined); assert.equal((await de().guarda()).filas.at(-1).texto, "");
});

test("another account cannot: neither write, nor read what waits, nor take the place of one of the two", async () => {
  encender(); base = "caida"; await dice(ANA, "privado"); base = null; const o = de(), m = { conversacion: C1, partes: [ANA, BETO], persona: CARLA, llave: llave(), pedido: "p", texto: "intrusa", responde: null, ultimo: 0, limite: Date.now() + 5000 };
  assert.equal((await dice(CARLA, "intrusa")).status, 403); assert.equal((await call(CARLA, "chat", "GET", { query: `?id=${C1}` })).status, 404); assert.equal((await send(null, { conversationId: C1, message: "x" })).status, 401);
  assert.deepEqual(plano(await o.escribir(m)), { no: "persona" }); assert.deepEqual(plano(await o.mios({ conversacion: C1, persona: CARLA })), []); assert.deepEqual(plano(await o.mios({ conversacion: C1, persona: BETO })), []);
  const falla = async (x) => { await assert.rejects(async () => { await x(); }); }; await falla(() => o.escribir({ ...m, partes: [ANA, CARLA] })); await falla(() => o.escribir({ ...m, conversacion: C2 })); await falla(() => o.pendientes({ conversacion: C2 })); await falla(() => o.mios({ conversacion: C2, persona: ANA })); await falla(() => o.entregado({ conversacion: C2, resultados: [] }));
  for (const mal of [{ texto: "" }, { texto: "x".repeat(4001) }, { texto: 5 }, { llave: "x" }, { responde: "x" }, { partes: [ANA, ANA] }, { partes: [ANA] }, { persona: "x" }]) await falla(() => o.escribir({ ...m, persona: ANA, ...mal }));
  assert.deepEqual(plano(await o.escribir({ ...m, persona: ANA, limite: Date.now() - 1 })), { no: "tarde" }); assert.equal((await o.guarda()).filas.length, 1); await minuto();
  // The database checks again, whatever the object says; the message of another conversation is not taken for one of this one.
  const pide = (mensajes, c = C1) => client("admin").rpc(RPC, { p_conversation_id: c, p_messages: mensajes }), uno = (x) => ({ id: uid(777), persona: ANA, llave: llave(), pedido: "p", texto: "a", responde: null, creado: new Date().toISOString(), ...x });
  assert.equal((await pide([uno({ persona: CARLA })])).data[0].rechazo, "persona"); assert.equal((await pide([uno({ persona: null })])).data[0].rechazo, "persona"); assert.equal((await pide([uno()], uid(5555))).data[0].rechazo, "falta"); const [ajeno] = await many("select id from direct_messages where conversation_id=$1", [C2]); assert.equal((await pide([uno({ id: ajeno.id })])).data[0].rechazo, "dato");
  const cruza = (await pide([uno({ responde: ajeno.id })])).data[0]; assert.equal(cruza.mensaje.reply_to_id, null); assert.ok(!("hidden_for" in cruza.mensaje) && !("read_at" in cruza.mensaje));
  for (const rol of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${rol}`); await assert.rejects(() => pg.query(`select ${RPC}('${C1}','[]')`), /permission denied/); } await pg.exec("reset role;set role service_role");
});

test("in the database: at most 50, in order, never before the last one nor in the future; one that cannot be saved does not stop the rest", async () => {
  const pide = async (mensajes) => (await client("admin").rpc(RPC, { p_conversation_id: C1, p_messages: mensajes })), uno = (texto, x = {}) => ({ id: crypto.randomUUID(), persona: ANA, llave: llave(), pedido: texto, texto, responde: null, creado: new Date().toISOString(), ...x });
  for (const mal of [[], {}, null, Array.from({ length: 51 }, () => uno("x"))]) assert.equal((await pide(mal)).error?.code, "22023");
  const lista = [uno("viejo", { creado: "2020-01-01T00:00:00Z" }), uno("futuro", { creado: "2099-01-01T00:00:00Z" }), uno("  "), uno("x".repeat(2001)), uno("mala", { creado: "no" }), uno("fin")], r = (await pide(lista)).data; assert.deepEqual(r.map((x) => x.rechazo ?? "bien"), ["bien", "bien", "texto", "texto", "dato", "bien"]); assert.deepEqual(r.map((x) => x.id), lista.map((x) => x.id));
  assert.deepEqual(await nuevos(), ["viejo", "futuro", "fin"]); const horas = await many("select extract(epoch from created_at)*1000 h from direct_messages where conversation_id=$1 order by created_at", [C1]); assert.ok(horas.every((h, i) => !i || Number(h.h) > Number(horas[i - 1].h))); assert.ok(Number(horas.at(-1).h) < Date.now() + 100);
  assert.deepEqual((await pide(lista)).data.map((x) => x.repetido ?? x.rechazo), [true, true, "texto", "texto", "dato", true]); assert.equal((await pide([uno("otra", { llave: lista[0].llave })])).data[0].rechazo, "llave"); assert.equal((await nuevos()).length, 3);
  // What it already has is given back also with the conversation blocked; an error that is not of a message saves nothing.
  await many("update direct_conversations set status='blocked' where id=$1", [C1]); assert.equal((await pide([lista[5]])).data[0].repetido, true); assert.equal((await pide([uno("no")])).data[0].rechazo, "cerrada"); await many("update direct_conversations set status='open' where id=$1", [C1]);
  await admin("create function falla() returns trigger language plpgsql as $$ begin if new.body='rompe' then raise exception 'x' using errcode='55P03';end if;return new;end $$;create trigger falla before insert on direct_messages for each row execute function falla()"); assert.ok((await pide([uno("antes"), uno("rompe")])).error); assert.equal((await nuevos()).length, 3);
  await admin(read("docs/infra/rollback/854_messages_from_their_object.sql")); assert.equal(await count(`select count(*) n from pg_proc where proname='${RPC}'`), 0);
  // As in Supabase, where a new function is given to everybody.
  await admin("alter default privileges in schema public grant execute on functions to anon,authenticated"); await admin(m854); for (const rol of ["anon", "authenticated"]) assert.equal((await many(`select has_function_privilege('${rol}','public.${RPC}(uuid,jsonb)','execute') p`))[0].p, false);
});

test("many at once from both, with everything failing at random: each accepted message once, in the order of its author", async () => {
  await copyOn(); encender(); process.env.CHAT_LEAN_REREAD = "1"; sql().exec("update chat_reread_state set v='all';update message_object_state set v='all' where k='read'"); process.env.MENSAJES_DO_READ = "1"; let semilla = 7; const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647, bien = { [ANA]: [], [BETO]: [] };
  const corte = () => { const a = azar(); return a < 0.12 ? "antes" : a < 0.24 ? "despues" : null; };
  for (let v = 0; v < 12; v++) {
    cortes = Object.fromEntries(["escribir", "pendientes", "entregado", "cambiar", "cambiado", "leer", "llenar"].map((m) => [m, corte])); base = () => { const a = azar(); return a < 0.15 ? "caida" : a < 0.3 ? "perdida" : null; };
    await Promise.all([ANA, BETO].map(async (quien) => { for (let i = 0; i < 3; i++) { const t = `${quien.slice(-1)}-${v}-${i}`, s = llave(); let r; for (let j = 0; j < 30; j++) { r = await send(quien, { conversationId: C1, message: t, sendKey: s }); if (r.status === 200) break; } assert.equal(r.status, 200); bien[quien].push(t); } }));
    if (v % 3 === 2) { cortes = {}; base = null; await minuto(); await minuto(); const hay = await nuevos(); for (const q of [ANA, BETO]) { assert.deepEqual(hay.filter((t) => t.startsWith(q.slice(-1))), bien[q], `round ${v}`); assert.deepEqual((await ve(q)).map(([t, e]) => [t, e]), hay.map((t) => [t, null])); const r = await call(q, "chat", "GET", { query: `?id=${C1}&fila=0` }); assert.deepEqual(r.messages.map((m) => m.body).slice(3), hay); } }
  }
  assert.equal(nota(), undefined); for (const q of [ANA, BETO]) assert.equal(await count(`select count(*) n from direct_messages where conversation_id='${C1}' and sender_id='${q}' and body like '${q.slice(-1)}-%'`), 36);
});

test("the note comes before, and goes only when it is sure: one on its way is not left alone", async () => {
  encender(); let vista = null; cortes = { escribir: () => { vista = nota(); return null; } }; await dice(ANA, "uno"); assert.equal(vista?.waits, 1); cortes = {};
  // Noted and not written yet: the minute that looks right then leaves the note.
  sql().prepare("insert into message_outbox(conversation_id,v,at,next) values(?,?,?,0)").run(C1, "v1", Date.now()); await mod.atenderBuzones(globalThis.__db); assert.equal(nota()?.v, "v1"); sql().exec("update message_outbox set at=1"); await mod.atenderBuzones(globalThis.__db); assert.equal(nota(), undefined);
  // A later message changes the note: whoever finishes the one before does not take it away.
  base = "caida"; await dice(ANA, "dos"); const v = nota().v; await dice(ANA, "tres"); assert.notEqual(nota().v, v); base = null; await minuto(); assert.deepEqual(await nuevos(), ["uno", "dos", "tres"]);
  // Two that take the same ones: that Supabase has it wins, whichever answer comes first.
  base = "caida"; const { message: { id } } = await dice(ANA, "cuatro"); base = null; const dicho = (rechazo) => de().entregado({ conversacion: C1, resultados: [{ id, ...(rechazo ? { rechazo } : {}) }] }), estado = async () => (await de().guarda()).filas.find((f) => f.id === id).estado;
  await dicho("cerrada"); assert.equal(await estado(), "rechazado"); await dicho(); assert.equal(await estado(), "guardado"); assert.deepEqual(plano(await dicho("cerrada")), { quedan: 0, rechazados: 0 }); assert.equal(await estado(), "guardado"); await admin("select 1"); sql().exec("delete from message_outbox");
  // Another message is noted while the one before is being closed, saved or refused: its note stays, and as one that waits.
  const cruza = () => { sql().prepare("update message_outbox set v='otra',at=?,waits=1").run(Date.now()); return null; }; cortes = { entregado: cruza }; await dice(ANA, "cinco"); assert.deepEqual([nota()?.v, nota()?.waits], ["otra", 1]); cortes = {}; await minuto(); assert.equal(nota(), undefined);
  base = "caida"; await dice(ANA, "seis"); base = null; await many("update direct_conversations set status='blocked' where id=$1", [C1]); cortes = { entregado: cruza }; await minuto(); cortes = {}; assert.deepEqual([nota().v, nota().waits], ["otra", 1]); await minuto(); assert.equal(nota().waits, 0); await many("update direct_conversations set status='open' where id=$1", [C1]);
  // With one refused and still to be told, a new one that waits is taken as any other.
  base = "caida"; await dice(ANA, "siete"); base = null; assert.equal(nota().waits, 1); await minuto(); assert.equal((await nuevos()).at(-1), "siete"); assert.equal(nota().waits, 0); await de().borrar(); sql().exec("delete from message_outbox");
  // The unread number of both is noted before Supabase has it, whoever brings it (docs/infra/sin-leer-d1.md).
  await copyOn(); sql().exec(read("cloudflare/d1/datos/migrations/0037_chat_unread.sql")); process.env.CHAT_UNREAD_D1 = "1"; base = "caida"; await dice(ANA, "anotado"); sql().exec("delete from chat_unread_marks"); let quienes = []; base = () => { quienes = sql().prepare("select person p from chat_unread_marks").all().map((m) => m.p).sort(); return null; }; await minuto(); assert.deepEqual(quienes, [ANA, BETO]); delete process.env.CHAT_UNREAD_D1; delete process.env.CHAT_D1_READ; delete process.env.CHAT_D1_SYNC; base = null; assert.equal((await nuevos()).at(-1), "anotado"); await admin("delete from direct_messages where body='anotado'");
  // More than a batch waits: all, in order.
  base = "caida"; const o = de(), pon = (i) => o.escribir({ conversacion: C1, partes: [ANA, BETO], persona: ANA, llave: llave(), pedido: `${i}`, texto: `t${i}`, responde: null, ultimo: 0, limite: Date.now() + 9e6 }); await dice(ANA, "t0"); for (let i = 1; i < 120; i++) await pon(i); base = null; await minuto(); assert.deepEqual((await nuevos()).slice(5), Array.from({ length: 120 }, (_, i) => `t${i}`)); assert.equal(nota(), undefined);
  for (let i = 0; i < 200; i++) await pon(`n${i}`); assert.deepEqual(plano(await pon("mas")), { no: "lleno" });
  assert.equal((await dice(BETO, "ultimo")).status, 200); assert.deepEqual((await nuevos()).slice(-202), ["t119", ...Array.from({ length: 200 }, (_, i) => `tn${i}`), "ultimo"]);
});

test("what the object keeps: the hour grows, one that waits never leaves by itself, and the rest in a week", async () => {
  encender(); base = "caida"; await dice(ANA, "espera"); base = null; await de().despierta(30 * 86_400_000); assert.equal((await de().guarda()).filas.length, 1); assert.ok((await de().guarda()).alarma); await minuto(); let g = await de().guarda(); assert.deepEqual(g.filas.map((f) => f.estado), ["guardado"]);
  await de().despierta(6 * 86_400_000); assert.equal((await de().guarda()).filas.length, 1); await de().despierta(8 * 86_400_000); g = await de().guarda(); assert.deepEqual(g.tablas, []); assert.equal(g.alarma, null);
  await many("update direct_conversations set last_message_at=now()+interval '1 hour' where id=$1", [C1]); base = "caida"; const a = await dice(ANA, "a"), b = await dice(ANA, "b"); assert.ok(Date.parse(a.message.created_at) > Date.now() + 3_500_000); assert.ok(b.message.created_at > a.message.created_at);
  // A deleted account: nothing of its conversations is left on either side of Cloudflare, also what was waiting.
  assert.ok(nota()); await mod.olvidarMensajes(ANA); assert.deepEqual((await de().guarda()).tablas, []); assert.equal(nota(), undefined); sql().exec("drop table message_outbox;delete from message_objects"); sql().prepare("insert into message_objects(conversation_id,client_id,professional_profile_id) values(?,?,?)").run(C1, ANA, BETO); await mod.olvidarMensajes(ANA); assert.equal(sql().prepare("select count(*) n from message_objects").get().n, 0);
  base = null; assert.equal((await dice(ANA, "sin tabla")).status, 200, "without 0040 it is as off");
});

test("a deleted account: a message on its way to the object is not left there, and goes to Supabase as always", async () => {
  encender(); await dice(ANA, "antes"); const reales = enlace.get; let suelta = null;
  enlace.get = (id) => { const o = reales(id); return new Proxy({}, { get: (_, m) => (m !== "escribir" || suelta ? o[m] : (...a) => new Promise((si, no) => { suelta = () => o[m](...a).then(si, no); })) }); };
  const enCamino = dice(BETO, "en camino"); while (!suelta) await new Promise((ya) => setTimeout(ya, 5)); assert.ok(nota(), "already noted");
  await mod.olvidarMensajes(ANA); suelta(); const r = await enCamino; enlace.get = reales; await settle();
  assert.equal(r.status, 200); assert.equal((await nuevos()).filter((t) => t === "en camino").length, 1); assert.deepEqual((await de().guarda()).tablas, []); assert.equal(nota(), undefined);
  assert.equal((await dice(BETO, "después")).status, 200); assert.equal((await nuevos()).filter((t) => t === "después").length, 1);
});

test("the one of every minute calls only when D1 has something, with its secret; and the switch travels in the deploy", async () => {
  const pedidos = [], manda = (estado = 200) => async (r) => { pedidos.push([new URL(r.url).pathname, r.headers.get("authorization"), await r.json()]); return new Response("{}", { status: estado }); }, env = (x = {}) => ({ MENSAJES: {}, DATOS_D1: globalThis.__d1, CRON_SECRET: "s", NEXT_PUBLIC_APP_URL: "https://site.test/", ...x });
  assert.equal(await mod.runMessageOutbox(manda(), env(), {}), "off", "no table"); encender(); assert.equal(await mod.runMessageOutbox(manda(), env({ MENSAJES: undefined }), {}), "off"); assert.equal(await mod.runMessageOutbox(manda(), env(), {}), "empty"); base = "caida"; await dice(ANA, "uno"); assert.equal(await mod.runMessageOutbox(manda(), env(), {}), "empty", "it waits its turn"); assert.deepEqual(pedidos, []); vence();
  assert.equal(await mod.runMessageOutbox(manda(), env(), {}), "done"); assert.deepEqual(pedidos, [["/api/internal/push/drain", "Bearer s", { mensajes: true }]]); await assert.rejects(() => mod.runMessageOutbox(manda(500), env(), {})); await assert.rejects(() => mod.runMessageOutbox(manda(), env({ CRON_SECRET: "" }), {})); sql().exec("update message_outbox set waits=0"); assert.equal(await mod.runMessageOutbox(manda(), env(), {}), "empty");
  sql().exec("update message_outbox set at=1"); await mod.atenderBuzones(globalThis.__db); assert.equal(nota(), undefined);
  assert.match(read("src/app/api/internal/push/drain/route.ts"), /status: 401[\s\S]*if \(mensajes\) return/); assert.match(read("cloudflare-worker.js"), /waiting === "done" \|\| told === "done" \|\|[^?]*\? undefined : quiet\?\.areas/); assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /MENSAJES_DO_WRITE: \$\{\{ vars\.MENSAJES_DO_WRITE \}\}/);
  for (const [v, esta] of [["1", true], ["0", false], ["", false]]) { const f = join(mkdtempSync(join(tmpdir(), "buzon-")), "w.jsonc"); copyFileSync("wrangler.jsonc", f); execFileSync("node", ["scripts/cloudflare/messages-binding.mjs", f], { env: { ...process.env, MENSAJES_WORKER: "contratacr-mensajes-preview", MENSAJES_DO_WRITE: v }, stdio: "pipe" }); assert.equal(readFileSync(f, "utf8").includes('"MENSAJES_DO_WRITE": "1"'), esta); }
});
void PRO_BETO;
