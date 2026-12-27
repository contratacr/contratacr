// Run: node --test tests/direct-chat/mensajes-cambios-do.test.mjs
// Photos, voice notes, edits, deletions, readings, archiving and blocks saved first in the object of their conversation (docs/infra/mensajes-do.md, section 13): the
// real object in workerd, the real routes, the real function of the database (840, 854 and 907 as shipped) on an in-memory Postgres and the real tables of D1.
// Nothing leaves this machine.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test, { after, beforeEach } from "node:test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, C1, C2, CARLA, HOST, STUBS, asked, bundle, call, client, count, many, minute as copiar, on as copyOn, part, pg, read, send, settle, uid } from "./_chat.mjs";

STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push([k,...a]);};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje'),avisarMensajePorId=say('mensaje');";
STUBS["@/lib/files"] = "export const fileBucket=(d,b)=>({remove:async(p)=>{if(globalThis.__noRemove)return {error:{message:'no'}};globalThis.__removed.push(...p);return {};},createSignedUrl:async(p)=>({data:{signedUrl:`signed:${p}`}})});";
const codigo = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import worker, { Conversacion as Base } from "./cloudflare-worker-mensajes.js";
  export class Conversacion extends Base {
    ahora() { return Date.now() + (this.adelanto ?? 0); }
    filas() { return this.uno("select 1 x from sqlite_master where name='buzon'") ? this.sql("select * from buzon order by n").toArray() : []; }
    correr(ms) { this.adelanto = ms; }
    envejecer(ms) { this.sql("update buzon set creado = creado - ?", ms); }
    antigua(partes, id, persona, llave) {
      this.sql("create table buzon_de(uno integer primary key check(uno = 1), cliente text not null, profesional text not null, hora integer not null)");
      this.sql("create table buzon(n integer primary key autoincrement, id text not null unique, persona text not null, llave text not null, pedido text not null, texto text not null, responde text, creado integer not null, estado text not null default 'espera', rechazo text, cambio integer not null, unique(persona, llave))");
      this.sql("insert into buzon_de values(1, ?, ?, 0)", ...partes); this.sql("insert into buzon(id, persona, llave, pedido, texto, creado, cambio) values(?, ?, ?, 'p', 'de antes', ?, ?)", id, persona, llave, Date.now(), Date.now()); delete this.conBuzon;
    }
  }
  export default worker;` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: codigo, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id = C1) => real.get(real.idFromName(id)), plano = (x) => JSON.parse(JSON.stringify(x));
const mod = await bundle("export * from './src/lib/direct-chat/buzon';export {olvidarMensajes} from './src/lib/direct-chat/objeto';");
const m840 = read(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/840_message_sent_once.sql`).find((f) => existsSync(f))).replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "");
const RPC = "save_messages_from_object", m907 = read("supabase/migrations/907_conversation_changes_from_their_object.sql"), undo = read("docs/infra/rollback/907_conversation_changes_from_their_object.sql");

let cortes = {}, llamadas = [], base = null;
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => {
  llamadas.push(metodo); let corte = cortes[metodo]; if (typeof corte === "function") corte = corte();
  if (corte === "antes") throw new Error("cut");
  const r = await real.get(id)[metodo](...a);
  if (corte === "despues") throw new Error("cut");
  return plano(r ?? null);
} }) };
const sql = () => globalThis.__d1.sql, admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
beforeEach(async () => {
  for (const k of ["MENSAJES_DO_WRITE", "MENSAJES_DO_READ", "MENSAJES_DO", "CHAT_LEAN_REREAD", "CHAT_CHECK_D1"]) delete process.env[k];
  cortes = {}; llamadas = []; base = null; Object.assign(globalThis, { __env: { MENSAJES: enlace }, __signals: [], __counted: [], __outside: [], __pushes: 0, __removed: [], __voces: [] });
  globalThis.__r2 = { delete: async (k) => { globalThis.__voces.push(...[k].flat()); } };
  for (const id of [C1, C2]) { await de(id).correr(0); await de(id).borrar(); }
  await admin(m840); await admin(read("supabase/migrations/854_messages_from_their_object.sql")); await admin(m907);
  const r = globalThis.__db.rpc; globalThis.__db.rpc = async (name, a) => {
    if (name !== RPC) return r(name, a);
    const como = typeof base === "function" ? base(name) : base;
    if (como === "caida") return { data: null, error: { message: "fetch failed" } };
    const x = await r(name, a); return como === "perdida" ? { data: null, error: { message: "timeout" } } : x;
  };
  for (const m of ["0029_message_objects", "0035_chat_reread", "0038_message_objects_read", "0040_message_outbox"]) sql().exec(read(`cloudflare/d1/datos/migrations/${m}.sql`));
});
const pon = (k, v) => sql().prepare("update message_object_state set v=? where k=?").run(v, k), migrar = () => sql().exec(read("cloudflare/d1/datos/migrations/0046_message_changes.sql"));
const encender = () => { migrar(); process.env.MENSAJES_DO_WRITE = "1"; pon("write", "all"); pon("files", "on"); pon("changes", "on"); };
let k = 0; const llave = () => uid(900_000 + ++k), voz = (n, c = C1) => `${HOST}/mensajes-voz/${c}/${uid(n)}.webm`, archivo = (quien, n, c = C1) => ({ path: `${c}/${quien}/${n}.png`, name: `${n}.png`, type: "image/png", size: 10 });
const dice = (quien, message, mas = {}) => send(quien, { conversationId: C1, message, sendKey: llave(), ...mas });
const foto = (quien, n = "f", mas = {}) => dice(quien, "", { attachmentUrls: [archivo(quien, n)], ...mas }), nota = (quien, n = 1, mas = {}) => dice(quien, "", { voice: { key: voz(n), durationMs: 5000 }, ...mas });
const edita = (quien, messageId, body) => call(quien, "message", "PATCH", { body: { messageId, body } }), borra = (quien, messageId, scope = "everyone") => call(quien, "message", "DELETE", { body: { messageId, scope } });
const pide = (quien, body, id = C1) => call(quien, "chat", "PATCH", { body: { conversationId: id, ...body } }), bloquea = (quien) => pide(quien, { action: "block_and_report", reason: "abuso" }), desbloquea = (quien) => pide(quien, { action: "unblock" });
const quita = (quien) => call(quien, "chat", "DELETE", { body: { conversationId: C1 } }), abre = (quien, id = C1) => call(quien, "chat", "GET", { query: `?id=${id}` });
const espera = (id = C1) => sql().prepare("select waits from message_outbox where conversation_id=?").get(id)?.waits ?? 0;
const minuto = async () => { sql().exec("update message_outbox set next=0,at=at-60000"); const r = await mod.atenderBuzones(globalThis.__db); await settle(); return r; };
const mensaje = async (id) => (await many("select body,deleted_at is not null borrado,edited_at is not null editado,attachment_urls a,voice_key v,hidden_for h,read_at is not null leido from direct_messages where id=$1", [id]))[0];
const fila = async (id = C1) => (await many("select status s,blocked_by por,last_message t,client_unread_count c,professional_unread_count p,client_archived_at is not null ca,professional_archived_at is not null pa,client_deleted_at is not null cd,professional_deleted_at is not null pd from direct_conversations where id=$1", [id]))[0];
const ve = async (quien) => (await abre(quien)).messages?.slice(3).map((m) => [m.deleted_at ? "(eliminado)" : m.body, m.envio ?? null]);
const ultimo = async (quien) => (await many("select id from direct_messages where conversation_id=$1 and sender_id=$2 order by created_at desc limit 1", [C1, quien]))[0].id;

/** Everything a person can do, one after another, and what is left in Supabase after each one. */
async function pasos() {
  const estado = async () => ({ f: await fila(), m: await many("select sender_id q,body,attachment_urls a,message_type t,voice_key v,voice_duration_ms d,read_at is not null l,delivered_at is not null r,edited_at is not null e,deleted_at is not null b,hidden_for h,reply_to_id is not null cita from direct_messages where conversation_id=$1 order by created_at", [C1]),
    n: await many("select user_id u,message,read from notifications order by user_id,message"), b: await many("select blocker_id,blocked_id from user_blocks order by 1"), archivos: [...globalThis.__removed], voces: [...globalThis.__voces], fuera: globalThis.__outside.length, push: globalThis.__pushes });
  const cita = (await many("select id from direct_messages where conversation_id=$1 order by created_at limit 1", [C1]))[0].id, todo = [];
  const lista = { foto: () => foto(ANA, "f", { replyToId: cita }), voz: () => nota(BETO), texto: () => dice(ANA, "hola"), edita: async () => edita(ANA, await ultimo(ANA), "hola a todos"), "edita largo": async () => edita(ANA, await ultimo(ANA), "x".repeat(300)), "borra sin leer": async () => borra(ANA, await ultimo(ANA)),
    lee: () => abre(BETO), "borra leida": async () => { const [m] = await many("select id from direct_messages where attachment_urls::text like '%/f.png%'"); return borra(ANA, m.id); }, "borra voz": async () => borra(BETO, await ultimo(BETO)), "para mi": () => borra(BETO, cita, "me"), "lee Ana": () => abre(ANA),
    "sin leer": () => pide(BETO, { read: false }), leido: () => pide(BETO, { read: true }), archiva: () => pide(ANA, { status: "archived" }), vuelve: () => pide(ANA, { status: "open" }), quita: () => quita(BETO), otra: () => dice(ANA, "de nuevo"), bloquea: () => bloquea(ANA), "bloqueada": () => dice(BETO, "no"), "edita bloqueada": async () => edita(ANA, await ultimo(ANA), "no"), "borra bloqueada": async () => borra(ANA, await ultimo(ANA)), desbloquea: () => desbloquea(ANA) };
  for (const [que, hacer] of Object.entries(lista)) { const r = await hacer(); await settle(); todo.push([que, r.status, await estado()]); }
  return todo;
}
let hoy;
test("off, in every way of being off: the object hears nothing, and everything is as today", async () => {
  hoy = await pasos(); assert.deepEqual(hoy.map(([, s]) => s), hoy.map(([q]) => (["bloqueada", "edita bloqueada"].includes(q) ? 403 : 200)));
  process.env.MENSAJES_DO_WRITE = "1"; const todo = async () => { const m = (await foto(ANA)).message.id; for (const r of [await edita(ANA, m, "a"), await borra(ANA, m), await abre(BETO), await pide(ANA, { read: true }), await nota(ANA)]) assert.equal(r.status, 200); };
  for (const apagar of [() => pon("write", "all"), migrar, () => { pon("files", "on"); pon("changes", "on"); pon("write", "off"); }, () => { pon("write", "all"); globalThis.__env = {}; }, () => { globalThis.__env = { MENSAJES: enlace }; delete process.env.MENSAJES_DO_WRITE; }]) { apagar(); llamadas = []; await todo(); assert.deepEqual(llamadas, [], String(apagar)); }
});
test("on, Supabase ends with the same as today after each action, with its notice, its number and its files", async () => {
  encender(); const ahora = await pasos(); for (const [i, [que, estado, queda]] of ahora.entries()) assert.deepEqual([que, estado, queda], hoy[i], que);
  assert.equal(espera(), 0); assert.ok((await de().filas()).filter((f) => f.tipo === "eliminar" || f.tipo === "bloquear").length >= 4); assert.ok((await de().filas()).every((f) => f.estado !== "espera" && f.texto === "" && f.datos === null), "nothing that somebody wrote is left");
  assert.equal(sql().prepare("select count(*) n from message_shadow_differences").get().n, 0);
});

test("Supabase down: every change is accepted, seen as it should be by each one, and arrives later, once", async () => {
  encender(); await dice(BETO, "de Beto"); const suyo = await ultimo(BETO); const a = (await dice(ANA, "uno")).message.id, b = (await foto(ANA, "g")).message.id, v = (await nota(ANA, 7)).message.id; await abre(ANA); await abre(BETO); base = "caida"; globalThis.__signals = [];
  const f = await foto(ANA, "h"), n = await nota(ANA, 8); assert.deepEqual([f.message.envio, f.message.attachment_urls[0].url, n.message.envio, n.message.message_type, n.message.voice_duration_ms], ["espera", `/file/${C1}/${ANA}/h.png`, "espera", "voz", 5000]);
  for (const r of [await edita(ANA, a, "corregido"), await borra(ANA, b), await borra(ANA, v), await borra(ANA, suyo, "me")]) assert.equal(r.status, 200);
  assert.deepEqual(await ve(ANA), [["corregido", null], ["(eliminado)", null], ["(eliminado)", null], ["Archivo adjunto", "espera"], ["Nota de voz (0:05)", "espera"]]);
  assert.deepEqual(await ve(BETO), [["de Beto", null], ["uno", null], ["(eliminado)", null], ["(eliminado)", null]], "a deletion counts for the two at once; an edit, when Supabase has it"); const beto = (await abre(BETO)).messages; assert.deepEqual(beto.find((m) => m.id === b).attachment_urls, []); assert.ok(!JSON.stringify(beto).includes("corregido"));
  assert.deepEqual([globalThis.__removed, globalThis.__voces], [[], []], "the files go when Supabase has it too"); assert.equal(globalThis.__signals.filter(([q]) => q === "hilo").length, 2); assert.equal((await mensaje(b)).borrado, false);
  base = null; globalThis.__signals = []; await minuto(); assert.equal(espera(), 0); assert.deepEqual([globalThis.__removed, globalThis.__voces], [[`${C1}/${ANA}/g.png`], [voz(7)]]); assert.equal((await mensaje(a)).body, "corregido"); assert.deepEqual((await mensaje(suyo)).h, [ANA]); assert.equal((await mensaje(f.message.id)).a.length, 1); assert.equal((await mensaje(n.message.id)).v, voz(8));
  assert.deepEqual(globalThis.__signals.filter(([q]) => q === "hilo" || q === "mensaje").map(([q, , quien]) => [q, quien]).sort(), [["hilo", ANA], ["hilo", ANA], ["hilo", ANA], ["mensaje", ANA], ["mensaje", ANA]]); assert.deepEqual(await ve(BETO), [["de Beto", null], ["corregido", null], ["(eliminado)", null], ["(eliminado)", null], ["Archivo adjunto", null], ["Nota de voz (0:05)", null]]);
  // Deleted on one's side: not there any more, also while it waits.
  base = "caida"; assert.equal((await quita(BETO)).status, 200); assert.equal((await abre(BETO)).status, 404); assert.equal((await abre(ANA)).status, 200); base = null; await minuto(); assert.equal((await fila()).pd, true);
});

test("a reading: up to what the person saw, one at most waits, and what came later is still new", async () => {
  encender(); await abre(ANA); await abre(BETO); await dice(ANA, "vista"); base = "caida"; assert.deepEqual((await abre(BETO)).messages.at(-1).body, "vista"); await abre(BETO); await abre(BETO); assert.equal((await de().filas()).filter((f) => f.tipo === "leido" && f.estado === "espera").length, 1); assert.equal((await fila()).p, 1);
  await dice(ANA, "no vista"); globalThis.__signals = []; base = null; await minuto(); assert.equal((await fila()).p, 1); assert.deepEqual((await many("select body,read_at is not null l from direct_messages where conversation_id=$1 order by created_at desc limit 2", [C1])).map((m) => [m.body, m.l]), [["no vista", false], ["vista", true]]);
  assert.deepEqual(globalThis.__signals.filter(([q]) => q === "avisar").map(([, quien, s]) => [quien, s.que]), [[ANA, "visto"]]);
  // Who does not confirm readings does not leave them written.
  await many("update profiles set confirmaciones_de_lectura=false where id=$1", [BETO]).catch(() => null); const sin = (await many("select 1 from information_schema.columns where column_name='confirmaciones_de_lectura'")).length; await abre(BETO); assert.equal((await fila()).p, 0); if (sin) assert.equal((await many("select read_at from direct_messages where body='no vista'"))[0].read_at, null);
});

test("a block counts from the moment it is accepted, for the two, and nothing that was waiting gets out", async () => {
  encender(); base = "caida"; const s = llave(); await dice(BETO, "tarde", { sendKey: s }); await nota(BETO, 21); const texto = await ultimo(BETO); await edita(BETO, texto, "cambiado tarde"); assert.equal((await bloquea(ANA)).status, 200); assert.equal((await fila()).s, "open"); assert.deepEqual(globalThis.__voces, [], "Supabase has not said yet that it does not have it");
  for (const quien of [ANA, BETO]) { const r = await abre(quien); assert.deepEqual([r.conversation.status, r.conversation.blocked_by], ["blocked", ANA]); for (const x of [await dice(quien, "no"), await foto(quien), await nota(quien, 22), await edita(quien, await ultimo(quien), "no")]) assert.ok(x.status >= 400); }
  assert.equal((await desbloquea(ANA)).status, 500, "it has not arrived yet"); assert.equal((await call(ANA, "block", "DELETE", { query: `?profileId=${BETO}` })).status, 500); pon("write", "off"); assert.ok((await dice(BETO, "apagado")).status >= 400); pon("write", "all");
  base = null; await minuto(); assert.deepEqual([(await fila()).s, (await fila()).por], ["blocked", ANA]); assert.deepEqual(globalThis.__voces.filter((x) => x === voz(21)), [voz(21)]); assert.equal(await count(`select count(*) n from user_blocks where blocker_id='${ANA}' and blocked_id='${BETO}'`), 1); assert.equal(await count(`select count(*) n from direct_messages where conversation_id='${C1}'`), 3); assert.notEqual((await mensaje(texto)).body, "cambiado tarde"); assert.equal((await ve(BETO))[0][1], "rechazado"); assert.deepEqual(await ve(ANA), []);
  // Only the person who blocked opens it again, and a second block does not change whose it is.
  await bloquea(BETO); assert.equal((await fila()).por, ANA); assert.equal((await desbloquea(BETO)).status, 403); await call(BETO, "block", "DELETE", { query: `?profileId=${ANA}` }); assert.equal((await fila()).s, "blocked"); assert.equal((await desbloquea(ANA)).status, 200); assert.equal((await fila()).s, "open"); assert.equal((await dice(BETO, "tarde", { sendKey: s })).status, 200);
  // The report cannot be saved: the person knows that the block was, and that the report was not.
  await admin("alter table reports rename to reports_x"); let r = await bloquea(ANA); assert.equal(r.status, 503); assert.match(r.error, /ya quedó bloqueada/); assert.equal((await fila()).s, "blocked"); await admin("alter table reports_x rename to reports"); assert.equal((await bloquea(ANA)).status, 200);
  // Without the object it is written directly, at once, with whatever waits.
  await desbloquea(ANA); base = "caida"; await dice(BETO, "espera"); cortes = { escribir: "antes" }; assert.equal((await bloquea(ANA)).status, 200); assert.equal((await fila()).s, "blocked"); cortes = {}; base = null; await minuto(); assert.equal(await count("select count(*) n from direct_messages where body='espera'"), 0);
});

test("a block does not take the audio of a voice note that Supabase already has", async () => {
  encender();
  // Lost: the answer of Supabase, or the word to the object. In both the object still believes that it waits.
  for (const [n, perder] of [[61, () => { base = "perdida"; }], [62, () => { cortes = { entregado: "antes" }; }]]) {
    const s = llave(); perder(); const { message } = await nota(BETO, n, { sendKey: s }); await settle(); base = "caida"; cortes = {}; assert.equal((await mensaje(message.id)).v, voz(n)); assert.equal((await de().filas()).find((x) => x.id === message.id).estado, "espera");
    assert.equal((await bloquea(ANA)).status, 200); await settle();
    // The same one tried again: refused, and its audio stays; one uploaded again goes.
    assert.ok((await nota(BETO, n, { sendKey: s })).status >= 400); assert.ok((await nota(BETO, n + 100, { sendKey: s })).status >= 400); await settle(); assert.deepEqual(globalThis.__voces, [voz(n + 100)]);
    base = null; await minuto(); assert.deepEqual(globalThis.__voces, [voz(n + 100)]); assert.equal((await mensaje(message.id)).v, voz(n)); assert.equal((await ve(BETO)).at(-1)[1], null); assert.equal(espera(), 0); assert.equal((await fila()).s, "blocked");
    assert.equal((await desbloquea(ANA)).status, 200); globalThis.__voces = [];
  }
});

test("a block through the object counts from now, also over a row that was left from before", async () => {
  encender(); await many("insert into user_blocks(blocker_id,blocked_id,created_at) values($1,$2,now()-interval '9 days')", [ANA, BETO]);
  await bloquea(BETO); await desbloquea(BETO); assert.equal((await fila()).s, "open"); await bloquea(BETO); await bloquea(ANA); assert.equal((await fila()).por, BETO);
  assert.equal((await desbloquea(BETO)).status, 200); assert.deepEqual([(await fila()).s, (await fila()).por], ["blocked", ANA]); assert.equal((await desbloquea(ANA)).status, 200); assert.equal((await fila()).s, "open");
});

test("deleted for everyone once, whatever answer is lost: the number of the other one goes down once", async () => {
  encender(); await abre(BETO);
  for (const metodo of ["escribir", "entregado", "pendientes"]) for (const corte of ["antes", "despues"]) {
    await abre(BETO); await dice(ANA, "uno"); await dice(ANA, "dos"); await settle(); assert.equal((await fila()).p, 2); const id = await ultimo(ANA);
    cortes = { [metodo]: corte }; await borra(ANA, id); await settle(); cortes = {}; await minuto(); if (!(await mensaje(id)).borrado) await borra(ANA, id); assert.equal((await mensaje(id)).borrado, true); assert.equal((await fila()).p, 1, `${metodo} ${corte}`);
  }
  // The same request twice at the same time, without the object.
  pon("changes", "off"); await dice(ANA, "tres"); const id = await ultimo(ANA), antes = (await fila()).p; await Promise.all([borra(ANA, id), borra(ANA, id)]); assert.equal((await fila()).p, antes - 1);
});

test("a conversation that somebody removed opens again with what is written after, also while all of it waits", async () => {
  encender(); base = "caida"; assert.equal((await quita(BETO)).status, 200); assert.equal((await abre(BETO)).status, 404); await dice(ANA, "nuevo"); assert.equal((await dice(BETO, "yo")).status, 200); assert.equal((await abre(BETO)).status, 200); assert.equal((await abre(ANA)).status, 200);
  base = null; await minuto(); assert.equal((await abre(BETO)).status, 200); assert.equal(await count("select count(*) n from direct_messages where body in('nuevo','yo')"), 2);
  // Removed after what was written: it is not there, for that person only.
  base = "caida"; await dice(BETO, "antes"); await quita(BETO); assert.equal((await abre(BETO)).status, 404); assert.equal((await abre(ANA)).status, 200);
  // By itself: only what is later, and is not refused, brings it back.
  const h = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(), quitada = { tipo: "borrar", persona: BETO, creado: h(5) }, con = (last_message_at, mios = [], cambios = [quitada]) => !!mod.conversacionConLoQueEspera({ status: "open", last_message_at }, { mios, cambios }, BETO), m = (s, envio = "espera") => ({ created_at: h(s), envio });
  assert.deepEqual([con(h(4)), con(h(6)), con(h(4), [m(4)]), con(h(4), [m(6)]), con(h(4), [m(6, "rechazado")]), con(h(6), [], [quitada, { ...quitada, creado: h(7) }]), con(h(4), [], [{ ...quitada, persona: ANA }])], [false, true, false, true, false, false, true]);
});

test("whoever empties the queue does not take away the note of a message that is on its way", async () => {
  encender(); base = "caida"; await dice(ANA, "primero"); base = null;
  // Noted by somebody whose message has not reached the object.
  sql().prepare("update message_outbox set v='en-camino',at=?,next=?").run(Date.now(), Date.now() + 15_000);
  assert.equal(await mod.vaciar(globalThis.__db, C1), true); await settle(); assert.equal(await count("select count(*) n from direct_messages where body='primero'"), 1); assert.equal(sql().prepare("select v from message_outbox where conversation_id=?").get(C1)?.v, "en-camino"); assert.equal(espera(), 1);
  // It arrived, and nobody could deliver it: the one of every minute finds it. Later, with nothing on its way, the note goes.
  await de().escribir({ conversacion: C1, partes: [ANA, BETO], persona: BETO, llave: llave(), pedido: "p", texto: "en camino", responde: null, ultimo: 0, limite: Date.now() + 5000 }); await minuto(); await minuto(); assert.equal(await count("select count(*) n from direct_messages where body='en camino'"), 1); assert.equal(espera(), 0);
  // The note is gone and Supabase does not answer: it is written again.
  await de().escribir({ conversacion: C1, partes: [ANA, BETO], persona: BETO, llave: llave(), pedido: "p", texto: "sin nota", responde: null, ultimo: 0, limite: Date.now() + 5000 }); base = "caida"; assert.equal(await mod.vaciar(globalThis.__db, C1, true), false); await settle(); assert.equal(espera(), 1); base = null; await minuto(); assert.equal(await count("select count(*) n from direct_messages where body='sin nota'"), 1);
});

const TIPOS = { editar: { texto: "ajeno", datos: {} }, eliminar: { datos: { vista: "x" } }, ocultar: { datos: {} }, leido: { datos: { hasta: "2099-01-01T00:00:00Z", visto: true } }, marcar: { datos: { leido: true } }, archivar: { datos: { si: true } }, borrar: { datos: {} }, bloquear: { datos: {} } };
const todoLoGuardado = async () => JSON.stringify([await many("select * from direct_messages order by id"), await many("select * from direct_conversations order by id"), await many("select * from user_blocks"), await many("select * from notifications order by id")]);

test("another account cannot: read, write, edit, delete, attach, hear or be told, by any door", async () => {
  encender(); const mia = (await foto(ANA, "p")).message.id, deVoz = (await nota(ANA, 31)).message.id; const antes = await todoLoGuardado(); llamadas = []; globalThis.__signals = []; const avisos = await count(`select count(*) n from notifications where user_id='${CARLA}'`);
  for (const quien of [CARLA, null]) for (const r of [await foto(quien), await nota(quien, 32), await edita(quien, mia, "x"), await borra(quien, mia), await borra(quien, deVoz), await borra(quien, mia, "me"), await abre(quien), await pide(quien, { read: true }), await pide(quien, { status: "archived" }), await quita(quien), await bloquea(quien), await desbloquea(quien)]) assert.ok(r.status >= 400 && !r.messages, JSON.stringify(r));
  // Nor the other one of the two what is not theirs.
  for (const r of [await edita(BETO, mia, "x"), await borra(BETO, mia)]) assert.equal(r.status, 403);
  // A file of somebody else, or a voice note of another conversation, does not go in a message.
  for (const r of [await dice(BETO, "", { attachmentUrls: [archivo(ANA, "p")] }), await dice(BETO, "", { attachmentUrls: [archivo(BETO, "p", C2)] }), await dice(BETO, "", { voice: { key: voz(1, C2), durationMs: 5000 } })]) assert.equal(r.status, 400);
  assert.deepEqual(llamadas.filter((m) => !["mios", "cambios"].includes(m)), []); assert.equal(await todoLoGuardado(), antes); assert.deepEqual([globalThis.__signals, globalThis.__removed, globalThis.__voces], [[], [], []]);
  // The object, asked by itself.
  const o = de(), m = (x) => ({ conversacion: C1, partes: [ANA, BETO], persona: CARLA, llave: llave(), pedido: "p", texto: "", responde: null, ultimo: 0, limite: Date.now() + 5000, ...x }), falla = async (x) => { await assert.rejects(async () => { await x(); }); };
  base = "caida"; await borra(ANA, mia); await edita(ANA, mia, "secreto"); await nota(ANA, 33);
  for (const tipo of Object.keys(TIPOS)) assert.deepEqual(plano(await o.escribir(m({ tipo, datos: "{}" }))), { no: "persona" }, tipo);
  assert.deepEqual(plano(await o.cambios({ conversacion: C1, persona: CARLA })), []); const beto = plano(await o.cambios({ conversacion: C1, persona: BETO })); assert.deepEqual(beto.map((x) => [x.tipo, x.texto, x.mensaje, Object.keys(x).sort().join()]), [["eliminar", "", mia, "creado,mensaje,persona,texto,tipo"]]);
  for (const mal of [{ tipo: "otra" }, { tipo: "editar", datos: {} }, { tipo: "editar", datos: "x".repeat(8001) }, { tipo: "mensaje" }]) await falla(() => o.escribir(m({ persona: ANA, ...mal }))); await falla(() => o.cambios({ conversacion: C2, persona: ANA })); await falla(() => o.audios({ conversacion: C2 })); base = null; await minuto();
  // Nor does a change of one person fall on the message of the other, whatever waits.
  const suyos = [{ id: "m", sender_id: ANA, body: "a" }], cambio = (tipo, persona) => ({ mios: [], cambios: [{ tipo, persona, mensaje: "m", texto: "b", creado: "x" }] }); for (const tipo of ["editar", "eliminar"]) assert.deepEqual(mod.conLoQueEspera(suyos, cambio(tipo, BETO), BETO), suyos); assert.deepEqual(mod.conLoQueEspera(suyos, cambio("ocultar", BETO), ANA), suyos); assert.deepEqual(mod.conLoQueEspera(suyos, cambio("ocultar", BETO), BETO), []);
  // The database, whatever the object says.
  const rpc = async (x, c = C1) => (await client("admin").rpc(RPC, { p_conversation_id: c, p_messages: [{ id: crypto.randomUUID(), persona: CARLA, llave: llave(), pedido: "p", texto: "", responde: null, creado: new Date().toISOString(), ...x }] })).data[0], suya = (await dice(ANA, "de Ana")).message.id, guardado = await todoLoGuardado();
  for (const [tipo, x] of Object.entries(TIPOS)) { const y = { tipo, texto: x.texto ?? "", datos: { id: suya, ...x.datos } }; assert.equal((await rpc(y)).rechazo, "persona", tipo); assert.equal((await rpc({ ...y, persona: null })).rechazo, "persona", tipo); if (tipo === "editar" || tipo === "eliminar") assert.equal((await rpc({ ...y, persona: BETO })).rechazo, "persona", tipo); if (["editar", "eliminar", "ocultar"].includes(tipo)) assert.equal((await rpc({ ...y, persona: CARLA }, C2)).rechazo, "falta", "a message of another conversation"); }
  for (const datos of [{ archivos: [archivo(ANA, "p")] }, { archivos: [archivo(BETO, "p", C2)] }, { archivos: [{ path: `${C1}/${BETO}/../${ANA}/p.png` }] }, { archivos: [{}] }, { voz: { key: voz(1, C2), durationMs: 5 } }]) assert.equal((await rpc({ persona: BETO, texto: "x", datos })).rechazo, "archivo");
  for (const datos of [{ archivos: "x" }, { archivos: Array(4).fill(archivo(BETO, "p")) }, { archivos: [archivo(BETO, "p")], voz: { key: voz(1), durationMs: 5 } }, { voz: { key: voz(1), durationMs: 500_000 } }]) assert.equal((await rpc({ persona: BETO, texto: "x", datos })).rechazo, "dato"); assert.equal((await rpc({ persona: BETO, tipo: "otra" })).rechazo, "dato");
  assert.equal(await todoLoGuardado(), guardado); assert.equal(await count(`select count(*) n from notifications where user_id='${CARLA}'`), avisos); assert.ok(!globalThis.__signals.some((x) => JSON.stringify(x).includes(CARLA)));
  for (const rol of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${rol}`); await assert.rejects(() => pg.query("select * from direct_conversation_queue"), /permission denied/); await assert.rejects(() => pg.query(`select ${RPC}('${C1}','[]')`), /permission denied/); } await pg.exec("reset role;set role service_role");
});

test("the rules of each change are the ones of the route, also when it arrives late", async () => {
  encender(); const a = (await dice(ANA, "uno")).message.id, v = (await nota(ANA, 41)).message.id, rpc = async (tipo, datos, x = {}) => (await client("admin").rpc(RPC, { p_conversation_id: C1, p_messages: [{ id: crypto.randomUUID(), persona: ANA, llave: llave(), pedido: "p", texto: "", responde: null, creado: new Date().toISOString(), tipo, datos, ...x }] })).data[0];
  for (const [x, no] of [[{ texto: "" }, "texto"], [{ texto: "x".repeat(2001) }, "texto"], [{ texto: "b", datos: { id: v } }, "dato"], [{ texto: "b", datos: { id: "no" } }, "dato"], [{ texto: "b", datos: { id: uid(5) } }, "falta"], [{ texto: "b", creado: new Date(Date.now() + 17 * 60_000).toISOString() }, "tarde"], [{ texto: "b", creado: null }, "dato"]]) assert.equal((await rpc("editar", { id: a }, x)).rechazo, no, JSON.stringify(x).slice(0, 60));
  assert.equal((await rpc("eliminar", { id: a }, { creado: new Date(Date.now() + 17 * 60_000).toISOString() })).rechazo, "tarde"); assert.equal((await rpc("leido", {})).rechazo, "dato");
  // One that got in between what the person saw and its reading is still new, and not marked as seen.
  await abre(BETO); await dice(ANA, "se ve"); const [{ created_at: hasta }] = await many("select created_at::text from direct_messages where body='se ve'"); await dice(ANA, "se cruza"); assert.equal((await rpc("leido", { hasta, visto: true }, { persona: BETO })).repetido, false); assert.equal((await fila()).p, 1); assert.deepEqual((await many("select body,read_at is not null l,delivered_at is not null r from direct_messages where body like 'se %' order by created_at")).map((m) => [m.body, m.l, m.r]), [["se ve", true, true], ["se cruza", false, false]]);
  // Asked in time and delivered an hour later: it counts.
  base = "caida"; await edita(ANA, a, "a tiempo"); base = null; await many("update direct_messages set created_at=created_at-interval '10 minutes' where id=$1", [a]); await minuto(); assert.equal((await mensaje(a)).body, "a tiempo");
  await borra(ANA, a); assert.equal((await rpc("editar", { id: a }, { texto: "vuelve" })).rechazo, "falta"); assert.equal((await mensaje(a)).body, "");
});

test("a queue that arrives late, or twice, does not undo what came after", async () => {
  encender(); const a = (await dice(ANA, "uno")).message.id; let vieja; const rpc = globalThis.__db.rpc; globalThis.__db.rpc = (n, x) => { if (n === RPC) vieja = structuredClone(x); return rpc(n, x); };
  await edita(ANA, a, "dos"); const primera = vieja; await edita(ANA, a, "tres"); assert.equal((await rpc(RPC, primera)).data[0].repetido, true); assert.equal((await mensaje(a)).body, "tres");
  await bloquea(ANA); const bloqueo = vieja; await desbloquea(ANA); assert.equal((await rpc(RPC, bloqueo)).data[0].repetido, true); assert.equal((await fila()).s, "open"); assert.equal(await count("select count(*) n from user_blocks"), 0);
  // Its answer is lost: the files go once it is known, and nobody is told twice.
  const b = (await foto(ANA, "q")).message.id; base = "perdida"; await borra(ANA, b); assert.deepEqual(globalThis.__removed, []); base = null; await minuto(); assert.deepEqual(globalThis.__removed, [`${C1}/${ANA}/q.png`]); assert.equal(espera(), 0);
  // Switched off with something waiting: what is asked then goes after it, or is not accepted.
  base = "caida"; await edita(ANA, a, "cuatro"); pon("changes", "off"); assert.equal((await edita(ANA, a, "cinco")).status, 500); base = null; assert.equal((await edita(ANA, a, "cinco")).status, 200); assert.equal((await mensaje(a)).body, "cinco"); await minuto(); assert.equal((await mensaje(a)).body, "cinco");
});

test("an account with a restriction does not stop the conversation of the other one", async () => {
  await admin(`create function admin_can_moderate() returns boolean language sql as 'select false';create table moderation_restrictions(user_id uuid,expires_at timestamptz);${part(read("supabase/migrations/775_empleos_de_clientes.sql"), /create or replace function public\.enforce_moderation_write\(\)[\s\S]*?\$\$;/)}create trigger moderation_messages before insert on direct_messages for each row execute function enforce_moderation_write();`);
  encender(); base = "caida"; await dice(ANA, "restringida"); await dice(BETO, "libre"); base = null; await admin(`insert into moderation_restrictions values('${ANA}',now()+interval '1 day')`); await minuto(); assert.equal(espera(), 0); assert.deepEqual((await many("select body from direct_messages where conversation_id=$1 order by created_at", [C1])).slice(3).map((m) => m.body), ["libre"]); assert.deepEqual(await ve(ANA), [["libre", null], ["restringida", "rechazado"]].sort((x, y) => (x[1] ?? "").localeCompare(y[1] ?? "")));
  assert.ok((await dice(ANA, "otra")).status >= 400); assert.equal((await dice(BETO, "sigue")).status, 200);
});

test("with calls cut at random, what is left is the last thing each one was told was saved", async () => {
  encender(); const a = (await dice(ANA, "0")).message.id, b = (await dice(BETO, "0")).message.id; let semilla = 11; const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647, corte = () => { const x = azar(); return x < 0.12 ? "antes" : x < 0.24 ? "despues" : null; }, dicho = { [a]: ["0"], [b]: ["0"] };
  for (let v = 1; v <= 24; v++) {
    cortes = Object.fromEntries(["escribir", "pendientes", "entregado", "cambios", "mios"].map((m) => [m, corte])); base = () => { const x = azar(); return x < 0.2 ? "caida" : x < 0.35 ? "perdida" : null; };
    for (const [quien, id] of [[ANA, a], [BETO, b]]) { const r = await edita(quien, id, `${v}`); if (r.status === 200) dicho[id] = [`${v}`]; else dicho[id].push(`${v}`); }
    if (v % 6 === 0) { cortes = {}; base = null; await minuto(); await minuto(); assert.equal(espera(), 0); for (const id of [a, b]) { assert.ok(dicho[id].includes((await mensaje(id)).body), `${v}`); assert.equal((await abre(ANA)).messages.find((m) => m.id === id).body, (await mensaje(id)).body); } }
  }
});

test("photos and voice: the same key is one message with the files of the first time; what is not delivered leaves no audio", async () => {
  encender(); const s = llave(); await nota(ANA, 51, { sendKey: s }); const r = await nota(ANA, 52, { sendKey: s }); assert.equal(r.status, 200); assert.equal(await count("select count(*) n from direct_messages where message_type='voz'"), 1); assert.deepEqual(globalThis.__voces, [voz(52)]);
  base = "caida"; const t = llave(); await nota(ANA, 53, { sendKey: t }); await nota(ANA, 54, { sendKey: t }); assert.deepEqual(globalThis.__voces, [voz(52), voz(54)]); const f = llave(); await foto(ANA, "uno", { sendKey: f }); const otra = await foto(ANA, "uno", { sendKey: f, attachmentUrls: [{ ...archivo(ANA, "dos"), name: "uno.png" }] }); assert.equal(otra.message.attachment_urls[0].path, `${C1}/${ANA}/uno.png`);
  assert.equal((await abre(ANA)).messages.at(-2).voice_key, undefined);
  // The account is deleted while it waits: its audio goes with the object, or the deletion is tried again.
  const r2 = globalThis.__r2; globalThis.__r2 = undefined; await assert.rejects(mod.olvidarMensajes(ANA)); globalThis.__r2 = r2; await mod.olvidarMensajes(ANA); assert.ok(globalThis.__voces.includes(voz(53))); assert.deepEqual(await de().filas(), []); assert.equal(espera(), 0);
});

test("photos of a message that is not delivered: they go when Supabase says so, never before, and with the account that is deleted", async () => {
  encender(); const de1 = (quien, n) => `${C1}/${quien}/${n}.png`;
  // Refused by a block. One that Supabase already has keeps them, though the object still believes that it waits.
  base = "perdida"; const { message } = await foto(BETO, "guardada"); await settle(); base = "caida"; await foto(BETO, "rechazada"); assert.equal((await bloquea(ANA)).status, 200); await settle(); assert.deepEqual(globalThis.__removed, [], "Supabase has not said yet that it does not have it");
  base = null; await minuto(); assert.deepEqual(globalThis.__removed, [de1(BETO, "rechazada")]); assert.equal((await mensaje(message.id)).a.length, 1);
  // Whoever wrote it still sees that it was not sent, without a photo that is not there; the other one, nothing.
  const visto = (await abre(BETO)).messages.at(-1); assert.deepEqual([visto.envio, visto.attachment_urls], ["rechazado", []]); assert.ok(!(await abre(ANA)).messages.some((m) => m.envio));
  // Two people with something waiting, and one deletes the account: neither will arrive.
  assert.equal((await desbloquea(ANA)).status, 200); globalThis.__removed = []; base = "caida"; await foto(ANA, "a"); await foto(BETO, "b"); await nota(ANA, 71);
  globalThis.__noRemove = true; await assert.rejects(mod.olvidarMensajes(ANA, globalThis.__db), /Storage/); assert.ok((await de().filas()).length, "tried again later"); globalThis.__noRemove = false;
  globalThis.__removed = []; await mod.olvidarMensajes(ANA, globalThis.__db); assert.ok([de1(ANA, "a"), de1(BETO, "b")].every((p) => globalThis.__removed.includes(p))); assert.ok(!globalThis.__removed.includes(de1(BETO, "guardada"))); assert.ok(globalThis.__voces.includes(voz(71))); assert.deepEqual(await de().filas(), []);
  assert.equal((read("src/lib/account-deletion/process.ts").match(/olvidarMensajes\(request\.user_id, db\)/g) ?? []).length, 2);
});

test("files that could not be removed are tried again, for a deletion and for a message that was refused; not forever, and nobody waits for them", async () => {
  encender(); const de1 = (quien, n) => `${C1}/${quien}/${n}.png`, a = (await foto(ANA, "borrada")).message.id, v = (await nota(ANA, 81)).message.id; await settle(); const r2 = globalThis.__r2, falla = (si) => { globalThis.__noRemove = si; globalThis.__r2 = si ? { delete: async () => { throw new Error("no"); } } : r2; };
  falla(true); for (const id of [a, v]) assert.equal((await borra(ANA, id)).status, 200); await settle(); assert.deepEqual([(await mensaje(a)).borrado, (await mensaje(v)).borrado, espera()], [true, true, 1]);
  // What is written meanwhile arrives.
  assert.equal((await dice(BETO, "sigue")).message.envio, undefined); await settle();
  falla(false); await minuto(); assert.deepEqual([globalThis.__removed, globalThis.__voces, espera()], [[de1(ANA, "borrada")], [voz(81)], 0]);
  // Refused, and said at once to whoever wrote it.
  await many("update direct_conversations set status='blocked',blocked_by=$2 where id=$1", [C1, ANA]); globalThis.__removed = []; falla(true); const fila = { id: C1, client_id: ANA, professional_profile_id: BETO };
  const r = await mod.guardarPrimeroEnObjeto(globalThis.__db, { conversacion: fila, persona: BETO, llave: llave(), pedido: "p", texto: "Archivo adjunto", responde: null, lleva: { archivos: [archivo(BETO, "negada")] }, req: null }); await settle(); assert.ok(r.error);
  falla(false); await minuto(); assert.deepEqual([globalThis.__removed, espera()], [[de1(BETO, "negada")], 0]);
  // After a day it is only written down: the queue does not stop for it.
  await many("update direct_conversations set status='open',blocked_by=null where id=$1", [C1]); const c = (await foto(ANA, "vieja")).message.id; await settle(); base = "caida"; await borra(ANA, c); await settle(); await de().envejecer(25 * 3_600_000); base = null; falla(true); await minuto(); assert.equal(espera(), 0); falla(false);
});

test("the copies in D1: what was deleted or edited is not read there, and the numbers are the ones of Supabase", async () => {
  await copyOn(); encender(); const a = (await dice(ANA, "privado")).message.id; await settle(); const lee = async (quien) => { const r = await call(quien, "chat", "GET", { query: `?id=${C1}&copia=1` }); return r.messages.map((m) => m.body); }; await abre(BETO); await abre(ANA);
  assert.ok((await lee(BETO)).includes("privado")); base = "caida"; await borra(ANA, a); assert.ok(!(await lee(BETO)).includes("privado")); base = null; await minuto(); assert.ok(!(await lee(BETO)).includes("privado")); assert.equal(sql().prepare("select body from direct_messages where id=?").get(a).body, "");
  // While it is being saved, whoever reads is sent to Supabase, for every change that takes something away or rewrites it.
  const b = (await dice(ANA, "otro")).message.id, al = {}; await abre(BETO); await settle(); const estado = (k) => Number(sql().prepare("select v from copy_state where area='chat' and k=?").get(k)?.v ?? 0), fresca = () => estado("fresh_at") > estado("hold"); assert.equal(fresca(), true);
  for (const [que, hacer] of Object.entries({ editar: () => edita(ANA, b, "nuevo"), ocultar: () => borra(BETO, b, "me"), archivar: () => pide(ANA, { status: "archived" }), leido: () => pide(ANA, { read: false }), bloquear: () => bloquea(ANA) })) { base = () => { al[que] = fresca(); return null; }; assert.equal((await hacer()).status, 200); await settle(); base = null; assert.equal(fresca(), true, que); }
  assert.deepEqual(al, { editar: false, ocultar: false, archivar: false, leido: true, bloquear: false });
  delete process.env.CHAT_D1_SYNC; delete process.env.CHAT_D1_READ;
});

test("an object from before 0046 goes on with what it had; and the way back of 907 leaves the one of 854", async () => {
  encender(); const id = crypto.randomUUID(); await de().antigua([ANA, BETO], id, ANA, llave()); sql().prepare("insert into message_outbox(conversation_id,v,at,next) values(?,'v',0,0)").run(C1); await foto(BETO, "z"); assert.deepEqual((await many("select body from direct_messages where conversation_id=$1 order by created_at", [C1])).slice(3).map((m) => m.body), ["de antes", "Archivo adjunto"]);
  pon("files", "off"); pon("changes", "off"); await admin(undo); assert.equal((await dice(ANA, "solo texto")).status, 200); assert.equal((await foto(ANA, "w")).status, 200); assert.equal((await edita(ANA, await ultimo(ANA), "bien")).status, 200); assert.equal(await count("select count(*) n from information_schema.tables where table_name='direct_conversation_queue'"), 0);
  await admin("alter default privileges in schema public grant execute on functions to anon,authenticated"); await admin(m907); for (const rol of ["anon", "authenticated"]) assert.equal((await many(`select has_function_privilege('${rol}','public.${RPC}(uuid,jsonb)','execute') p`))[0].p, false);
});

// Section 16: whose a conversation is, and which message is changed, from the copy in D1.
const revisar = async (modo = "on") => { if (!sql().prepare("select 1 from message_object_state where k='files'").get()) encender(); sql().exec(read("cloudflare/d1/datos/migrations/0056_message_check.sql")); await copyOn(); process.env.CHAT_CHECK_D1 = "1"; pon("check", modo); };
/** What an action reads of the chat in Supabase before writing. */
const lee = async (hacer) => { asked.length = 0; const r = await hacer(); return [r.status, asked.filter((t) => t.startsWith("direct_"))]; };
const vivas = () => many("select to_jsonb(m) j from direct_messages m order by id"), convs = () => many("select to_jsonb(c)-'updated_at' j from direct_conversations c order by id");
const todas = (quien, m) => ({ manda: () => dice(quien, "x"), foto: () => foto(quien), edita: () => edita(quien, m, "ajeno"), elimina: () => borra(quien, m), oculta: () => borra(quien, m, "me"), marca: () => pide(quien, { read: false }), archiva: () => pide(quien, { status: "archived" }), quita: () => quita(quien), bloquea: () => bloquea(quien) });

test("whose it is, from D1: Supabase ends with the same as today after each action, and nothing of the chat is read there before writing", async () => {
  await revisar(); const ahora = await pasos(); for (const [i, [que, estado, queda]] of ahora.entries()) assert.deepEqual([que, estado, queda], hoy[i], que);
  await copiar(); const m = (await dice(ANA, "una")).message.id, otro = (await dice(BETO, "otra")).message.id; await settle();
  for (const [que, hacer] of Object.entries({ texto: () => dice(ANA, "a"), foto: () => foto(BETO), edita: () => edita(ANA, m, "dos"), oculta: () => borra(ANA, otro, "me"), elimina: () => borra(ANA, m), marca: () => pide(ANA, { read: false }), archiva: () => pide(ANA, { status: "archived" }), quita: () => quita(ANA) })) assert.deepEqual(await lee(hacer), [200, []], que);
  assert.deepEqual((await lee(() => bloquea(ANA)))[1], []);
});

test("off, in every way of being off: the same questions to Supabase as before", async () => {
  await revisar("off"); process.env.CHAT_CHECK_D1 = "0"; const m = (await dice(ANA, "una")).message.id; await settle();
  const cuesta = async () => { const r = []; for (const f of [() => dice(ANA, "a"), () => edita(ANA, m, `v${k++}`), () => pide(ANA, { read: true }), () => borra(ANA, m, "me")]) r.push(await lee(f)); return r; }, antes = await cuesta();
  assert.deepEqual(antes.map(([, t]) => t), [["direct_conversations"], ["direct_messages", "direct_conversations"], ["direct_conversations"], ["direct_messages", "direct_conversations"]]);
  for (const apagar of [() => { process.env.CHAT_CHECK_D1 = "1"; }, () => sql().exec(read("docs/infra/rollback/d1_0056_message_check.sql")), () => { sql().exec(read("cloudflare/d1/datos/migrations/0056_message_check.sql")); pon("check", "on"); process.env.CHAT_D1_READ = "0"; }]) { apagar(); assert.deepEqual(await cuesta(), antes, String(apagar)); }
  process.env.CHAT_D1_READ = "1"; process.env.CHAT_CHECK_D1 = "0"; assert.deepEqual(await cuesta(), antes, "the variable");
  // Without the object in front, D1 is not even asked.
  process.env.CHAT_CHECK_D1 = "1"; delete process.env.MENSAJES_DO_WRITE; const real = globalThis.__d1; let n = 0; globalThis.__d1 = { ...real, batch: (l) => { n++; return real.batch(l); } }; await dice(ANA, "b"); const con = n; delete process.env.CHAT_CHECK_D1; n = 0; await dice(ANA, "c"); assert.equal(n, con); globalThis.__d1 = real;
});

test("another account, nobody, a closed account: they do not write, change, mark, take away nor block a conversation that is not theirs", async () => {
  await revisar(); const m = (await dice(ANA, "privado")).message.id; await settle(); const antes = [await vivas(), await convs()]; llamadas = [];
  for (const quien of [CARLA, null]) for (const [que, hacer] of Object.entries(todas(quien, m))) { const r = await hacer(); assert.ok([401, 403, 404].includes(r.status), `${que} ${r.status}`); assert.ok(!JSON.stringify(r).includes("privado")); }
  // Of the two, but not the author.
  for (const r of [await edita(BETO, m, "ajeno"), await borra(BETO, m)]) assert.equal(r.status, 403);
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); for (const [que, hacer] of Object.entries(todas(ANA, m))) assert.equal((await hacer()).status, 401, que);
  assert.deepEqual([await vivas(), await convs()], antes); assert.deepEqual(llamadas.filter((x) => x === "escribir"), []); assert.equal(await count("select count(*) n from user_blocks"), 0);
});

test("a copy that is behind only costs a refusal: blocked, deleted or with another text in Supabase, by the object and by the way of always", async () => {
  for (const camino of ["objeto", "de siempre", "objeto caído"]) {
    await admin("update direct_conversations set status='open',blocked_by=null;delete from direct_conversation_queue"); await revisarOtra(camino); const m = (await dice(BETO, "antes")).message.id; await settle(); await copiar();
    // Blocked without the copy hearing of it.
    await many("update direct_conversations set status='blocked',blocked_by=$2 where id=$1", [C1, ANA]); const antes = await vivas();
    for (const r of [await dice(BETO, "no"), await foto(BETO), await edita(BETO, m, "no")]) assert.ok(r.status >= 400, `${camino} ${r.status}`); await settle(); await minuto(); assert.deepEqual(await vivas(), antes, camino); assert.equal((await fila()).status ?? (await fila()).s, "blocked");
    // Deleted for everyone: it does not come back.
    await many("update direct_conversations set status='open',blocked_by=null where id=$1", [C1]); await copiar(); await many("update direct_messages set body='',deleted_at=now() where id=$1", [m]); sql().prepare("update direct_messages set deleted_at=null,body='antes' where id=?").run(m); await edita(BETO, m, "vuelve"); await settle(); assert.equal((await mensaje(m)).body, "", camino);
    // The same text as the copy has, and Supabase another one: it is saved.
    const n = (await dice(BETO, "uno")).message.id; await settle(); await copiar(); await many("update direct_messages set body='dos' where id=$1", [n]); sql().prepare("update direct_messages set body='uno' where id=?").run(n); assert.equal((await edita(BETO, n, "uno")).status, 200); await settle(); assert.equal((await mensaje(n)).body, "uno", camino);
    cortes = {};
  }
});
async function revisarOtra(camino) { if (!process.env.CHAT_CHECK_D1) await revisar(); for (const q of ["files", "changes"]) pon(q, camino === "de siempre" ? "off" : "on"); pon("write", camino === "de siempre" ? "off" : "all"); cortes = camino === "objeto caído" ? { escribir: "antes" } : {}; }

test("an account that was deleted, and the copy does not know yet: the message is refused and nothing of that conversation is left", async () => {
  await revisar(); await admin(`delete from direct_conversations where id='${C1}'`); assert.ok(sql().prepare("select 1 from direct_conversations where id=?").get(C1));
  for (const r of [await dice(ANA, "¿sigue ahí?"), await foto(ANA)]) assert.ok(r.status >= 400); await settle();
  for (const t of ["message_objects", "message_outbox"]) assert.equal(sql().prepare(`select count(*) n from ${t} where conversation_id=?`).get(C1).n, 0, t); assert.deepEqual(plano(await de().filas()), []);
  // One that is refused for another reason keeps its object.
  await copiar(); const id = (await send(ANA, { conversationId: C2, message: "x", sendKey: llave() })).message.id; await settle(); await many("delete from direct_messages where id=$1", [id]); await edita(ANA, id, "y"); await settle(); assert.ok(sql().prepare("select 1 from message_objects where conversation_id=?").get(C2));
});

test("D1 failing, late, old or held back: Supabase says; and with Supabase not answering, what D1 allows is accepted and arrives later", async () => {
  await revisar(); const estado = (q, v) => sql().prepare("update copy_state set v=? where area='chat' and k=?").run(String(v), q), fresca = () => { estado("fresh_at", Date.now()); estado("hold", 0); estado("complete", 1); };
  for (const [que, romper] of Object.entries({ vieja: () => estado("fresh_at", Date.now() - 11 * 60_000), detenida: () => estado("hold", Date.now()), "a medias": () => estado("complete", 0) })) { fresca(); romper(); assert.deepEqual(await lee(() => dice(ANA, que)), [200, ["direct_conversations"]], que); }
  fresca(); const real = globalThis.__d1; globalThis.__d1 = { ...real, batch: async (l) => { await new Promise((ya) => setTimeout(ya, 900)); return real.batch(l); } }; const lenta = await lee(() => pide(ANA, { read: true })); globalThis.__d1 = real; assert.deepEqual([lenta[0], lenta[1][0]], [200, "direct_conversations"]);
  fresca(); const { from } = globalThis.__db; base = "caida"; globalThis.__db.from = (t) => (t.startsWith("direct_") ? { select: () => { const q = { eq: () => q, maybeSingle: async () => ({ data: null, error: { message: "down" } }) }; return q; } } : from(t));
  const r = await dice(ANA, "sin Supabase"); assert.deepEqual([r.status, r.message.envio], [200, "espera"]); assert.ok((await dice(CARLA, "ajena")).status >= 400); globalThis.__db.from = from; base = null; await minuto(); assert.equal(await count("select count(*) n from direct_messages where body='sin Supabase'"), 1); assert.equal(await count("select count(*) n from direct_messages where body='ajena'"), 0);
});

test("a no of the copy is not believed: Supabase is the one that says it", async () => {
  await revisar(); const m = (await dice(ANA, "una")).message.id; await settle(); const en = (tabla, cambio, id) => sql().prepare(`update ${tabla} set ${cambio} where id=?`).run(id);
  for (const [que, mal] of Object.entries({ bloqueada: () => en("direct_conversations", `status='blocked',blocked_by='${BETO}'`, C1), "de otra": () => en("direct_conversations", `client_id='${CARLA}'`, C1), "sin copiar": () => sql().prepare("delete from direct_conversations where id=?").run(C1) })) {
    for (const hacer of [() => dice(ANA, que), () => pide(ANA, { read: true }), () => edita(ANA, m, que)]) { mal(); assert.equal((await lee(hacer))[0], 200, que); await many("update direct_conversations set subject=$2 where id=$1", [C1, `${que}${k++}`]); await copiar(); }
  }
  en("direct_messages", "deleted_at='2026-01-01T00:00:00+00:00'", m); assert.equal((await edita(ANA, m, "sigue")).status, 200); await settle(); assert.equal((await mensaje(m)).body, "sigue");
  await copiar(); en("direct_messages", "deleted_at='2026-01-01T00:00:00+00:00'", m); assert.equal((await borra(ANA, m)).status, 200); await settle(); assert.equal((await mensaje(m)).borrado, true);
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /CHAT_CHECK_D1: \$\{\{ vars\.CHAT_CHECK_D1 \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"CHAT_CHECK_D1"/);
});

test("not through the object, the row is the one of Supabase: who is told outside the site, and what no longer exists", async () => {
  await revisarOtra("de siempre"); await copiar(); await many("update direct_conversations set professional_unread_count=3 where id=$1", [C1]); sql().prepare("update direct_conversations set professional_unread_count=0 where id=?").run(C1); globalThis.__outside = [];
  assert.equal((await dice(ANA, "cuarta")).status, 200); assert.deepEqual(globalThis.__outside, []);
  await admin(`delete from direct_conversations where id='${C1}'`); const m = await count("select count(*) n from reports"); for (const hacer of [() => bloquea(ANA), () => pide(ANA, { read: true }), () => pide(ANA, { status: "archived" }), () => quita(ANA)]) assert.equal((await hacer()).status, 404); assert.equal(await count("select count(*) n from reports"), m); assert.equal(await count("select count(*) n from user_blocks"), 0);
});

test("comparing: Supabase answers, and what is different is written down without a text or a person", async () => {
  await revisar("compare"); const m = (await dice(ANA, "una")).message.id; await settle(); await copiar(); const cuenta = (q) => sql().prepare("select sum(n) n from message_shadow where what=?").get(q)?.n ?? 0, antes = cuenta("copia_igual");
  assert.deepEqual(await lee(() => dice(ANA, "a")), [200, ["direct_conversations"]]); assert.deepEqual((await lee(() => edita(ANA, m, "b")))[1], ["direct_messages", "direct_conversations"]); await settle(); assert.equal(cuenta("copia_igual"), antes + 2); assert.equal(cuenta("dif_copia"), 0);
  // Said by the copy to be of somebody else: they are not allowed in, and it is counted.
  await copiar(); sql().prepare("update direct_conversations set client_id=? where id=?").run(CARLA, C1); assert.ok((await dice(CARLA, "x")).status >= 400); await settle(); assert.equal(cuenta("dif_copia"), 1);
  sql().prepare("update direct_messages set body='otro' where id=?").run(m); await borra(BETO, m); await settle(); const d = sql().prepare("select * from message_shadow_differences where what='copia'").all(); assert.equal(d.length, 2); assert.ok(d.every((x) => x.conversation_id === C1)); assert.ok(!JSON.stringify(d).includes("otro") && !JSON.stringify(d).includes(CARLA));
});

test("each send and each change is copied to D1 once, fresh for the two, and never less sure", async () => {
  encender(); sql().exec(read("cloudflare/d1/datos/migrations/0037_chat_unread.sql")); await copyOn(); process.env.CHAT_UNREAD_D1 = "1"; sql().exec("update chat_unread_state set v='all'");
  const mio = globalThis.__db.rpc; let copias = 0, roto = false; globalThis.__db.rpc = async (n, a) => { if (n === "area_sync_changes" && a.p_area === "chat") { copias++; if (roto) return { data: null, error: { message: "fetch failed" } }; } return mio(n, a); };
  const estado = (q) => Number(sql().prepare("select v from copy_state where area='chat' and k=?").get(q).v), notas = () => sql().prepare("select count(*) n from chat_unread_marks").get().n, igual = async () => { const [a] = await many("select last_message t,client_unread_count c,professional_unread_count p from direct_conversations where id=$1", [C1]), b = sql().prepare("select last_message t,client_unread_count c,professional_unread_count p from direct_conversations where id=?").get(C1); assert.deepEqual({ ...b }, a); };
  const numero = async (quien) => { asked.length = 0; const r = await call(quien, "chat", "GET", { query: "?conteo=1" }), real = Number((await many("select coalesce(sum(case when client_id=$1 then client_unread_count else professional_unread_count end),0) n from direct_conversations where client_id=$1 or professional_profile_id=$1", [quien]))[0].n); assert.equal(r.unread, real); return asked.filter((x) => x === "direct_conversations").length; };
  for (const [a, b] of [[ANA, BETO], [BETO, ANA]]) for (const [que, hacer] of Object.entries({ texto: () => dice(a, "uno"), foto: () => foto(a), voz: () => nota(a, 300 + k), editar: async () => edita(a, await ultimo(a), `otro ${k++}`).then((r) => (r.status === 200 ? r : dice(a, "z"))), eliminar: async () => borra(a, await ultimo(a)) })) {
    copias = 0; assert.equal((await hacer()).status, 200, que); assert.equal(copias, 1, que); assert.equal(notas(), 0, que); await igual(); assert.deepEqual([await numero(a), await numero(b)], [0, 0], `${que}: D1 answers the two`);
  }
  // The copy fails after a send: it is held back, and Supabase answers the two until it is copied.
  roto = true; assert.equal((await dice(ANA, "sin copia")).status, 200); assert.ok(estado("hold") > 0); assert.deepEqual([await numero(ANA), await numero(BETO)], [1, 1]);
  assert.equal((await edita(ANA, await ultimo(ANA), "sin copia 2")).status, 200); assert.ok(estado("hold") > 0); assert.deepEqual([await numero(ANA), await numero(BETO)], [1, 1]);
  // The next one is copied, and with it what was missing.
  roto = false; assert.equal((await dice(BETO, "ya")).status, 200); assert.equal(estado("hold"), 0); await igual();
  // Supabase saved it and its answer was lost: it is copied all the same.
  sql().exec("delete from chat_unread_marks"); copias = 0; base = "perdida"; assert.equal((await dice(ANA, "perdida")).status, 200); base = null; assert.equal(copias, 1); await igual();
  // The same key again, already in Supabase: one copy, and no note is left.
  const una = llave(); await dice(ANA, "igual", { sendKey: una }); await minuto(); sql().exec("delete from chat_unread_marks"); copias = 0; assert.equal((await dice(ANA, "igual", { sendKey: una })).status, 200); assert.equal(copias, 1); assert.equal(notas(), 0);
  // The object does not answer: as always, once.
  cortes = { escribir: "antes" }; copias = 0; assert.equal((await dice(ANA, "directo")).status, 200); assert.equal(copias, 1); await igual(); cortes = {};
  // The notes cannot be written: the change is made and copied.
  sql().exec("drop table chat_unread_marks"); copias = 0; assert.equal((await dice(BETO, "sin nota")).status, 200); assert.ok(copias >= 1); await igual();
  delete process.env.CHAT_UNREAD_D1; delete process.env.CHAT_D1_SYNC; delete process.env.CHAT_D1_READ;
});

// MEDIR=1: how many requests each action makes to Supabase and to D1, before and now (the table of section 13).
if (process.env.MEDIR) test("count", async (t) => {
  const mide = async () => {
    let n = 0, d = 0; const { from, rpc } = globalThis.__db, d1 = globalThis.__d1, objeto = () => llamadas.length;
    globalThis.__db.from = (...a) => { n++; return from(...a); }; const mio = globalThis.__db.rpc; globalThis.__db.rpc = (...a) => { n++; return mio(...a); };
    globalThis.__d1 = { sql: d1.sql, prepare: (q) => { const s = d1.prepare(q), envuelve = (x) => ({ ...x, bind: (...v) => envuelve(x.bind(...v)), all: () => { d++; return x.all(); }, run: () => { d++; return x.run(); } }); return envuelve(s); }, batch: (l) => { d++; return d1.batch(l); } };
    const sale = {}, uno = async (que, hacer) => { n = d = 0; llamadas = []; const r = await hacer(); assert.equal(r.status, 200, que); sale[que] = [n, d, objeto()]; };
    await uno("texto", () => dice(ANA, "a")); await uno("foto", () => foto(ANA)); await uno("voz", () => nota(ANA, 90 + k)); await uno("abrir con algo nuevo", () => abre(BETO)); const v = await ultimo(ANA); await dice(ANA, "b"); const id = await ultimo(ANA); await uno("editar", () => edita(ANA, id, "c")); await uno("eliminar para todos", () => borra(ANA, id)); await uno("eliminar para mí", () => borra(ANA, v, "me")); await uno("marcar no leído", () => pide(BETO, { read: false })); await uno("archivar", () => pide(BETO, { status: "archived" })); await uno("quitar", () => quita(BETO)); await uno("bloquear", () => bloquea(ANA)); await uno("desbloquear", () => desbloquea(ANA));
    Object.assign(globalThis.__db, { from, rpc: mio }); void rpc; globalThis.__d1 = d1; return sale;
  };
  const antes = await mide(); encender(); const ahora = await mide(); const limpia = () => admin("update direct_conversations set status='open',blocked_by=null,client_deleted_at=null,professional_deleted_at=null");
  // Section 16, with the copy of the chat on: before and now.
  await limpia(); await revisarOtra("objeto"); process.env.CHAT_CHECK_D1 = "0"; await copiar(); const conCopia = await mide(); await limpia(); await copiar(); process.env.CHAT_CHECK_D1 = "1"; const revisada = await mide();
  for (const q of Object.keys(antes)) t.diagnostic(`${q} | ${antes[q]} | ${ahora[q]} | ${conCopia[q]} | ${revisada[q]}`);
});
