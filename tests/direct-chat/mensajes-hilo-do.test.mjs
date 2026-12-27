// Run: node --test tests/direct-chat/mensajes-hilo-do.test.mjs      (HILO_COUNT=1 prints what an hour asks)
// An open conversation read again from its Durable Object (docs/infra/mensajes-do.md, section 11): the real object in workerd, the real chat routes, the
// real functions of the database on an in-memory Postgres and the real tables of D1. After every change of anybody, with the calls cut anywhere, what
// each person reads must be what the database has at that instant. Nothing leaves this machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, C1, C2, CARLA, HOST, PATH, PRO_BETO, STUBS, asked, bundle, call, client, count, many, minute, on as copyOn, read, rpc, send, settle, uid } from "./_chat.mjs";

STUBS["@/lib/moderation/files"] = "export const quarantinedPaths=async(db,b,paths)=>{globalThis.__extra.push('moderation_files');return new Set(paths.filter((p)=>globalThis.__quarantined.includes(p)));};";
STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push([k,...a]);};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje'),avisarMensajePorId=say('mensaje');";
const codigo = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import worker, { Conversacion as Base } from "./cloudflare-worker-mensajes.js";
  export class Conversacion extends Base {
    ahora() { return Date.now() + (this.adelanto ?? 0); }
    async guarda() { const t = this.sql("select name from sqlite_master where type='table' and name in('hilo','hilo_texto','hilo_cambios','datos','mensajes') order by name").toArray().map((x) => x.name);
      return { tablas: t, partes: t.includes("hilo") ? this.sql("select texto from hilo_texto").toArray().map((x) => x.texto.length) : [], cambios: t.includes("hilo") ? this.sql("select * from hilo_cambios").toArray().length : 0, alarma: await this.ctx.storage.getAlarm() }; }
    correr(ms) { this.adelanto = ms; }
    todo() { return this.sql("select name from sqlite_master where type='table' and name not glob '_cf*' and name not glob 'sqlite*' order by name").toArray(); }
    filasDe(tabla) { return this.sql("select * from " + tabla).toArray(); }
    async despierta(ms) { this.adelanto = ms; await this.alarm(); this.adelanto = 0; }
    morir() { this.ctx.abort("test"); }
  }
  export default worker;` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: codigo, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id = C1) => real.get(real.idFromName(id)), plano = (x) => JSON.parse(JSON.stringify(x));
const mod = await bundle("export * from './src/lib/direct-chat/hilo-objeto';export * from './src/lib/direct-chat/objeto';export * from './src/lib/projects/project-conversation';export {hiloPara} from './src/lib/direct-chat/objeto-reglas';");

let cortes = {}, llamadas = [];
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => {
  llamadas.push(metodo); const corte = cortes[metodo];
  if (corte === "antes") throw new Error("cut");
  if (corte === "tarde") await new Promise((r) => setTimeout(r, 1_500));
  const r = await real.get(id)[metodo](...a);
  if (corte === "despues") throw new Error("cut");
  return plano(r ?? null);
} }) };
const sql = () => globalThis.__d1.sql, alcance = (v) => sql().prepare("update message_object_state set v=? where k='read'").run(v), fila = (id = C1) => sql().prepare("select * from message_objects where conversation_id=?").get(id);
beforeEach(async () => {
  for (const k of ["MENSAJES_DO_READ", "MENSAJES_DO", "CHAT_LEAN_REREAD"]) delete process.env[k];
  cortes = {}; llamadas = []; Object.assign(globalThis, { __env: { MENSAJES: enlace }, __extra: [], __signals: [], __realtime: false });
  for (const id of [C1, C2]) { await de(id).correr(0); await de(id).borrar(); }
});
const V = () => { process.env.MENSAJES_DO_READ = "1"; }, NO = () => { process.env.MENSAJES_DO_READ = "0"; };
/** With everything it needs, and nothing left to mark. */
const encender = async (alc = "all") => {
  await copyOn(); for (const m of ["0029_message_objects", "0035_chat_reread", "0038_message_objects_read"]) sql().exec(read(`cloudflare/d1/datos/migrations/${m}.sql`));
  process.env.CHAT_LEAN_REREAD = "1"; sql().exec("update chat_reread_state set v='all'"); V(); alcance(alc);
};
const releer = async (quien, id = C1, mas = "") => { asked.length = 0; globalThis.__extra.length = 0; const r = await call(quien, "chat", "GET", { query: `?id=${id}&fila=0${mas}` }); return { r, pidio: [...asked.filter((t) => !t.startsWith("session:")), ...globalThis.__extra] }; };
/** Read as many times as it takes to have it in the object. */
const calentar = async (id = C1, a = ANA, b = BETO) => { for (let i = 0; i < 3; i++) for (const q of [a, b]) await releer(q, id); };
const delObjeto = (x) => !x.pidio.includes("direct_messages") && !x.pidio.includes("direct_conversations");
/** What this person reads now is what the database had when they asked: the messages and their ticks. */
const verdad = async (quien, id = C1) => {
  const c = (await many("select * from direct_conversations where id=$1", [id]))[0], otra = c.client_id === quien ? c.professional_profile_id : c.client_id;
  const conf = await count(`select count(*) n from profiles where id in('${quien}','${otra}') and confirmaciones_de_lectura`) === 2;
  return { vistos: conf, m: (await many("select id,body,sender_id s,read_at is not null r,delivered_at is not null d,edited_at is not null e,deleted_at is not null x,reply_to_id q from direct_messages where conversation_id=$1 and not hidden_for @> array[$2]::uuid[] order by created_at,id", [id, quien])).map((m) => ({ ...m, r: m.r && (conf || m.s !== quien) })) };
};
const visto = (r) => ({ vistos: r.vistos, m: [...r.messages].sort((a, b) => (`${a.created_at} ${a.id}` < `${b.created_at} ${b.id}` ? -1 : 1)).map((m) => ({ id: m.id, body: m.body, s: m.sender_id, r: !!m.read_at, d: !!m.delivered_at, e: !!m.edited_at, x: !!m.deleted_at, q: m.reply_to_id ?? null })) });
const igual = async (que, id = C1, quienes = [ANA, BETO]) => { let objeto = 0; for (const q of quienes) { const hay = await verdad(q, id), x = await releer(q, id); assert.equal(x.r.status, 200, `${que}: ${JSON.stringify(x.r)}`); assert.deepEqual(visto(x.r), hay, `${que}: ${q.slice(-1)}`); if (delObjeto(x)) objeto++; } return objeto; };

/** Both read it from the object, and it is right. On a busy machine a call may go over its time: that is one more read of the database, so it is tried again. */
const guardado = async (que, id = C1) => { for (let i = 0; ; i++) { await calentar(id); if (await igual(que, id) === 2) return; assert.ok(i < 5, `${que}: not kept`); sql().exec("update message_objects set read_hold=0"); await de(id).correr(61_000); } };

test("off, in every way of being off: no object is asked, and the same reads and answers", async () => {
  await encender(); await calentar(); NO(); const hoy = await releer(ANA); assert.ok(hoy.pidio.includes("direct_messages"));
  for (const apagar of [() => { delete process.env.MENSAJES_DO_READ; }, () => { V(); alcance("off"); sql().exec("update message_objects set reads=1"); }, () => { sql().exec("update message_objects set reads=null"); alcance("chosen"); }, () => { alcance("all"); sql().exec("update message_objects set reads=0"); }, () => { sql().exec("update message_objects set reads=null"); globalThis.__env = {}; }, () => { globalThis.__env = { MENSAJES: enlace }; process.env.CHAT_D1_READ = "0"; }]) {
    apagar(); llamadas = []; const x = await releer(ANA); assert.ok(!llamadas.includes("leer")); assert.deepEqual([visto(x.r), x.pidio.includes("direct_messages")], [visto(hoy.r), true]);
  }
  process.env.CHAT_D1_READ = "1"; alcance("chosen"); sql().prepare("update message_objects set reads=1 where conversation_id=?").run(C1); await calentar(); assert.ok(delObjeto(await releer(ANA)));
  delete process.env.MENSAJES_DO_READ; llamadas = []; await send(BETO, { conversationId: C1, message: "apagado" }); await call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: true } }); assert.deepEqual(llamadas, []);
});

test("an hour with the conversation open, nothing new: what it asks today and from the object", async () => {
  await many("update direct_messages set body='foto',attachment_urls='[]'"); await encender(); NO(); await calentar();
  const hora = async () => { let n = 0; for (let i = 0; i < 30; i++) { const reloj = Date.now, ms = i * 120_000; await de().correr(ms); Date.now = () => reloj() + ms; try { n += (await releer(ANA)).pidio.length; } finally { Date.now = reloj; } } await de().correr(0); return n; };
  const hoy = await hora(); V(); await calentar(); const x = await releer(ANA); assert.deepEqual([...new Set(x.pidio)], ["profiles"], "only whether the account is open"); const objeto = await hora();
  assert.ok(objeto <= hoy * 0.6, `${hoy} ${objeto}`); if (process.env.HILO_COUNT) process.stdout.write(`${JSON.stringify({ hoy, objeto, porLectura: x.pidio })}\n`);
});

test("of the moment: after each change of anybody both read exactly what the database has, and then from the object", async () => {
  await encender(); await guardado("start");
  const m = async (body) => (await many("select id from direct_messages where body=$1", [body]))[0].id, chat = (q, method, body) => call(q, "chat", method, { body: { conversationId: C1, ...body } }), una = (q, method, body) => call(q, "message", method, { body });
  const pasos = {
    "a message": () => send(ANA, { conversationId: C1, message: "uno" }), "an answer to it": async () => send(BETO, { conversationId: C1, message: "dos", replyToId: await m("uno") }), "edited": async () => una(ANA, "PATCH", { messageId: await m("uno"), body: "uno corregido" }),
    "deleted for everybody": async () => una(BETO, "DELETE", { messageId: await m("dos"), scope: "everyone" }), "hidden by one": async () => una(BETO, "DELETE", { messageId: await m("uno corregido"), scope: "me" }),
    "a photo": () => send(ANA, { conversationId: C1, message: "", attachmentUrls: [{ path: `${C1}/${ANA}/otra.png`, name: "otra.png", type: "image/png", size: 9 }] }), "a note of voice": () => send(BETO, { conversationId: C1, voice: { key: `${HOST}/mensajes-voz/${C1}/${uid(7)}.webm`, durationMs: 2000 } }),
    "marked as unread": () => chat(ANA, "PATCH", { read: false }), "archived": () => chat(BETO, "PATCH", { status: "archived" }), "out of the archive": () => chat(BETO, "PATCH", { status: "open" }),
    "the other one opens it whole": async () => { await send(ANA, { conversationId: C1, message: "por abrir" }); for (let i = 0; i < 3; i++) await releer(ANA); assert.ok(delObjeto(await releer(ANA)), "kept for whoever wrote"); return call(BETO, "chat", "GET", { query: `?id=${C1}` }); }, "opened whole": () => call(BETO, "chat", "GET", { query: `?id=${C1}` }), "delivered by the list": async () => { await send(ANA, { conversationId: C1, message: "sin abrir" }); for (let i = 0; i < 3; i++) await releer(ANA); assert.ok(delObjeto(await releer(ANA))); return call(BETO, "chat", "GET", { query: "" }); },
    "a card": async () => { const db = client("admin"), c = await mod.ensureProjectConversation(db, { clientId: ANA, professionalId: PRO_BETO, professionalProfileId: BETO, projectId: uid(500), title: "Pintura" }); await mod.postCardMessage(db, { conversationId: c.id, senderId: BETO, body: "Propuesta", card: { type: "proposal" } }); await settle(); return { status: 200 }; },
  };
  for (const [nombre, paso] of Object.entries(pasos)) {
    // One of the two reads right after: also with the end of the change still not told.
    assert.equal((await paso()).status, 200, nombre); await igual(nombre); await guardado(`${nombre}, kept`);
  }
  assert.equal((await releer(ANA)).r.messages.some((x) => "hidden_for" in x || "voice_key" in x), false); assert.equal((await count(`select client_unread_count n from direct_conversations where id='${C1}'`)), 0);
});

test("an answer to a message is two changes, and each one is told before it is written", async () => {
  await encender(); await calentar(); const db = globalThis.__db, orden = []; llamadas = { push: (x) => orden.push(x) };
  globalThis.__db = { ...db, rpc: async (n, a) => { if (n.startsWith("send_direct")) orden.push("save"); return db.rpc(n, a); }, from: (t) => { const q = db.from(t), u = q.update; q.update = (v) => { if ("reply_to_id" in v) orden.push("quote"); return u(v); }; return q; } };
  const [m] = await many("select id from direct_messages where body='Buenas'"); assert.equal((await send(ANA, { conversationId: C1, message: "cito", replyToId: m.id })).status, 200); globalThis.__db = db;
  assert.deepEqual(orden.filter((x) => x !== "cambiado"), ["cambiar", "save", "cambiar", "quote"]);
});

test("what somebody read before a change does not enter after it, whoever arrives first", async () => {
  await encender(); await calentar(); const o = de(), q = { conversacion: C1, persona: ANA, vuelta: "x" }, k = (n) => ({ conversacion: C1, llave: `k${n}` });
  const datos = { conversacion: C1, vuelta: "x", leido: Date.now(), partes: [ANA, BETO], estado: "open", borrada: [false, false], sinLeer: [0, 0], confirma: [true, true], mensajes: "[]" };
  let { sello } = plano(await o.leer(q)); await o.cambiar(k(1)); assert.deepEqual(plano(await o.leer(q)), {}, "on its way: nothing, not even to fill"); assert.equal(await o.llenar({ ...datos, sello }), false);
  await o.cambiado(k(1)); assert.equal(await o.llenar({ ...datos, sello }), false, "read before it"); ({ sello } = plano(await o.leer(q))); assert.equal(await o.llenar({ ...datos, sello }), true); assert.deepEqual(plano(await o.leer(q)).mensajes, []);
  // Two at once: the end of the first is not the end of the second.
  await o.cambiar(k(2)); await o.cambiar(k(3)); await o.cambiado(k(2)); assert.deepEqual(plano(await o.leer(q)), {}); await o.cambiado(k(3)); assert.ok(plano(await o.leer(q)).sello);
  // One that never ended counts a minute. If it ends after that, what was kept meanwhile goes.
  await o.cambiar(k(4)); await o.correr(59_000); assert.deepEqual(plano(await o.leer(q)), {}); await o.correr(61_000); ({ sello } = plano(await o.leer(q))); assert.equal(await o.llenar({ ...datos, sello, leido: Date.now() + 61_000 }), true); await o.cambiado(k(4)); assert.ok(plano(await o.leer(q)).sello);
  await o.correr(0); ({ sello } = plano(await o.leer(q))); await o.llenar({ ...datos, sello }); assert.ok(plano(await o.leer({ ...q, vuelta: "y" })).sello, "of an earlier round"); await o.correr(599_000); assert.ok(plano(await o.leer(q)).mensajes); await o.correr(601_000); assert.ok(plano(await o.leer(q)).sello, "ten minutes");
  await assert.rejects(de(C2).leer(q)); await assert.rejects(de(C2).cambiar(k(5)));
});

for (const metodo of ["cambiar", "cambiado", "leer", "llenar"]) for (const corte of ["antes", "despues"]) test(`${metodo} cut, ${corte}: the change is saved once, and nobody reads anything old`, async () => {
  await encender(); await calentar(); cortes = { [metodo]: corte }; const n = await count("select count(*) n from direct_messages");
  assert.equal((await send(BETO, { conversationId: C1, message: "uno" })).status, 200); assert.equal(await count("select count(*) n from direct_messages"), n + 1);
  await igual("cut"); await igual("cut, again"); const [ultimo] = await many("select id from direct_messages where body='uno'"); await call(BETO, "message", "PATCH", { body: { messageId: ultimo.id, body: "otro" } }); await igual("edited"); cortes = {}; await igual("back"); await igual("back, again");
  if (metodo === "cambiar") { sql().exec("update message_objects set read_hold=0"); }
  if (/^cambia/.test(metodo)) await de().correr(61_000);
  for (let i = 0; i < 2; i++) await igual("a minute later"); await guardado("kept again");
});

test("the object does not answer a change: D1 says it before the change; if neither does, both are told again after it", async () => {
  await encender(); await calentar(); const antes = fila(); cortes = { cambiar: "antes" }; const db = globalThis.__db; let visto1 = null;
  globalThis.__db = { ...db, rpc: async (n, a) => { if (n.startsWith("send_direct")) visto1 = fila(); return db.rpc(n, a); } }; await send(BETO, { conversationId: C1, message: "a" }); globalThis.__db = db;
  assert.equal(visto1.read_round, antes.read_round + 1); assert.ok(visto1.read_hold > Date.now() + 50_000); llamadas = []; await igual("held"); assert.ok(!llamadas.includes("leer"));
  cortes = { cambiar: "tarde" }; const t = Date.now(); await (await mod.anunciarCambio(C1))(); assert.ok(Date.now() - t < 1_400, "nor is it waited for long"); cortes = {}; await settle();
  sql().exec("update message_objects set read_hold=0"); await guardado("kept");
  // D1 down as well, exactly at that instant.
  const prepare = globalThis.__d1.prepare; cortes = { cambiar: "antes" }; globalThis.__d1.prepare = (s) => { if (/update message_objects/.test(s)) throw new Error("D1 down"); return prepare(s); };
  const fin = await mod.anunciarCambio(C1); await rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: ANA, p_body: "b", p_attachment_urls: [] }); cortes = {}; globalThis.__d1.prepare = prepare; fin(); await settle(); await igual("told after");
});

test("many at once with the reads in between: never one less than what was already saved, in order, none twice", async () => {
  await encender(); await calentar(); let listo = false, delObj = 0;
  const lee = (async () => { while (!listo) { const antes = (await many("select id from direct_messages where conversation_id=$1 order by created_at,id", [C1])).map((x) => x.id); const h = await mod.hiloDelObjeto(C1, ANA);
    if (h?.mensajes) { delObj++; const ids = h.mensajes.map((x) => x.id); assert.equal(new Set(ids).size, ids.length); assert.ok(antes.every((x) => ids.includes(x)), "something saved is missing"); }
    else if (h?.llenar) { const c = (await many("select to_jsonb(c) j from direct_conversations c where id=$1", [C1]))[0].j, mensajes = (await many("select to_jsonb(m) j from direct_messages m where conversation_id=$1 order by created_at,id", [C1])).map((x) => ({ ...x.j, read_at: "x", delivered_at: "x" })); h.llenar({ conversacion: { ...c, client_unread_count: 0, professional_unread_count: 0 }, confirma: { [ANA]: true, [BETO]: true }, mensajes }); }
    await new Promise((r) => setTimeout(r, 1)); } })();
  for (let i = 0; i < 8; i++) { await Promise.all([0, 1, 2].map((j) => mod.cambiandoHilo(C1, () => rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: j % 2 ? ANA : BETO, p_body: `${i}-${j}`, p_attachment_urls: [] })))); await new Promise((r) => setTimeout(r, 150)); }
  // On a busy machine one of the notes may have gone by D1, or its end may be missing: a minute goes by.
  sql().exec("update message_objects set read_hold=0"); await de().correr(61_000); const ya = delObj; for (let i = 0; i < 200 && delObj === ya; i++) await new Promise((r) => setTimeout(r, 10)); listo = true; await lee; await settle(); assert.ok(delObj > ya, "the object answers when they end"); await mod.cambiandoHilo(C1, async () => {}); await igual("end"); assert.equal(await count(`select count(*) n from direct_messages where conversation_id='${C1}'`), 27);
});

test("another account cannot, in any entry; nor without session, a closed account, or a second factor that is missing", async () => {
  await encender(); await calentar(); assert.ok(delObjeto(await releer(ANA))); llamadas = [];
  for (const extra of ["", "&copia=1", `&persona=${ANA}`, `&userId=${ANA}`]) { const { r } = await releer(CARLA, C1, extra); assert.deepEqual([r.status, Object.keys(r).sort()], [404, ["error", "status"]]); assert.equal((await releer(null, C1, extra)).r.status, 401); }
  assert.ok(!llamadas.includes("leer"), "not even asked"); assert.equal(await mod.hiloDelObjeto(C1, CARLA), null); assert.equal(await mod.hiloDelObjeto("x' or 1=1--", ANA), null);
  // The object checks it again by itself.
  const { general } = sql().prepare("select v general from message_object_state where k='read_round'").get(), vuelta = `${general}.${fila().read_round}`;
  assert.ok(plano(await de().leer({ conversacion: C1, persona: ANA, vuelta })).mensajes); for (const persona of [CARLA, "", undefined, PRO_BETO]) assert.equal(plano(await de().leer({ conversacion: C1, persona, vuelta })).mensajes, undefined);
  for (const [q, estado] of [[{ id: ANA, totp: true, aal: "aal1" }, 403]]) { const { r } = await releer(q); assert.equal(r.status, estado); assert.equal(r.messages, undefined); }
  await many("update profiles set is_disabled=true where id=$1", [ANA]); const { r } = await releer(ANA); assert.equal(r.status, 401); assert.equal(r.messages, undefined); await igual("the other one", C1, [BETO]);
  // Changing what is not theirs tells nothing to anybody.
  llamadas = []; assert.equal((await send(CARLA, { conversationId: C1, message: "no" })).status, 403); assert.equal((await call(CARLA, "chat", "PATCH", { body: { conversationId: C1, read: false } })).status, 404); assert.equal((await call(CARLA, "chat", "DELETE", { body: { conversationId: C1 } })).status, 404); assert.deepEqual(llamadas, []);
});

test("blocked from the chat or from the profile, unblocked, and deleted for oneself: at once, and the object gives it to nobody", async () => {
  await encender(); await calentar(); const objeto = async (q) => !!(await mod.hiloDelObjeto(C1, q))?.mensajes; assert.equal(await objeto(ANA), true);
  await call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }); for (let i = 0; i < 3; i++) { assert.equal(await objeto(ANA), false); NO(); const hoy = visto((await releer(ANA)).r); V(); assert.deepEqual(visto((await releer(ANA)).r), hoy); }
  assert.equal(await objeto(ANA), false, "never while it is blocked"); assert.equal((await send(ANA, { conversationId: C1, message: "no" })).status, 500 - 97); await call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "unblock" } }); await calentar(); assert.equal(await objeto(ANA), true);
  // The other door, which reaches the conversations between the two: also those of the other order.
  assert.equal((await call(ANA, "block", "POST", { body: { profileId: BETO, reason: "x" } })).status, 200); assert.equal(await objeto(BETO), false); assert.equal(await objeto(ANA), false); assert.ok(fila().read_hold > Date.now()); assert.equal(fila(C2)?.read_hold ?? 0, 0);
  assert.equal((await call(ANA, "block", "DELETE", { query: `?profileId=${BETO}` })).status, 200); const ronda = fila().read_round; assert.equal((await call(BETO, "block", "POST", { body: { profileId: ANA, reason: "x" } })).status, 200); assert.equal(fila().read_round, ronda + 1, "by the professional"); assert.equal((await call(BETO, "block", "DELETE", { query: `?profileId=${ANA}` })).status, 200); sql().exec("update message_objects set read_hold=0"); await calentar(); assert.equal(await objeto(ANA), true);
  await call(ANA, "chat", "DELETE", { body: { conversationId: C1 } }); for (let i = 0; i < 3; i++) { assert.equal((await releer(ANA)).r.status, 404); await releer(BETO); } assert.equal(await objeto(ANA), false); assert.equal(await objeto(BETO), true);
});

test("who turns read receipts off or on: their ticks change at once in all their conversations", async () => {
  await encender(); await calentar(); assert.equal((await releer(ANA)).r.vistos, true);
  for (const v of [false, true]) { await mod.cambiandoHilosDe(BETO, null, () => many("update profiles set confirmaciones_de_lectura=$1 where id=$2", [v, BETO])); await igual("receipts"); assert.equal((await releer(ANA)).r.vistos, v); sql().exec("update message_objects set read_hold=0"); await guardado("kept"); }
  const ruta = read("src/app/api/me/profile/route.ts"); assert.match(ruta, /"confirmaciones_de_lectura" in values \? cambiandoHilosDe\(userId, null, update\)/);
  // Not kept if they could not be asked.
  await mod.cambiandoHilo(C1, async () => {}); await settle(); const db = globalThis.__db; globalThis.__db = { ...db, from: (t) => { const q = db.from(t); if (t !== "profiles") return q; const s = q.select; q.select = (c) => (/confirmaciones/.test(c) ? { in: async () => ({ data: null, error: { message: "down" } }) } : s(c)); return q; } };
  for (let i = 0; i < 3; i++) { const { r } = await releer(ANA); assert.equal(r.vistos, false); assert.ok(r.messages.filter((m) => m.sender_id === ANA).every((m) => m.read_at === null)); } globalThis.__db = db; assert.deepEqual((await de().guarda()).partes, []);
  // Nor if one of the two is missing; and once it is known, it is kept as always.
  globalThis.__db = { ...db, from: (t) => { const q = db.from(t); if (t !== "profiles") return q; const s = q.select; q.select = (c) => (/confirmaciones/.test(c) ? { in: async (_, ids) => ({ data: [{ id: ids[0], confirmaciones_de_lectura: true }], error: null }) } : s(c)); return q; } };
  for (let i = 0; i < 3; i++) for (const quien of [ANA, BETO]) assert.equal((await releer(quien)).r.vistos, false); globalThis.__db = db; assert.deepEqual((await de().guarda()).partes, []);
  sql().exec("update message_objects set read_hold=0"); await guardado("known again"); assert.equal((await releer(ANA)).r.vistos, true);
});

test("the object gives nothing when reading would mark something, one reason at a time; nor who hid what", () => {
  const d = { partes: [ANA, BETO], estado: "open", borrada: [false, false], sinLeer: [0, 0], confirma: [true, true] }, m = { id: "1", sender_id: BETO, read_at: "x", delivered_at: "x", hidden_for: [] }, da = (datos = {}, mensaje = {}, q = ANA) => mod.hiloPara({ ...d, ...datos }, [{ ...m, ...mensaje }], q);
  assert.deepEqual(da(), { mensajes: [{ id: "1", sender_id: BETO, read_at: "x", delivered_at: "x" }], vistos: true }); assert.equal(da({ sinLeer: [1, 0] }), null); assert.ok(da({ sinLeer: [0, 1] }));
  assert.equal(da({}, { delivered_at: null }), null); assert.ok(da({}, { delivered_at: null, sender_id: ANA })); assert.equal(da({}, { read_at: null }), null); assert.ok(da({}, { read_at: null, sender_id: ANA })); assert.equal(da({ confirma: [false, true] }, { read_at: null }).vistos, false, "who sends no receipts has nothing to mark"); assert.equal(da({ confirma: [true, false] }).vistos, false);
  assert.equal(da({ estado: "blocked" }), null); assert.equal(da({ borrada: [true, false] }), null); assert.ok(da({ borrada: [false, true] })); assert.equal(da({}, {}, CARLA), null); assert.deepEqual(da({}, { hidden_for: [ANA] }).mensajes, []); assert.equal(da({}, { hidden_for: [BETO] }).mensajes.length, 1);
});

test("with the copy of the chat asked for too: the object is filled from the database, never from the copy", async () => {
  await encender(); await calentar(); await mod.cambiandoHilo(C1, async () => {}); await settle(); await minute(); NO(); assert.ok(!(await releer(ANA, C1, "&copia=1")).pidio.includes("direct_messages"), "the copy would answer"); V(); const x = await releer(ANA, C1, "&copia=1"); assert.ok(x.pidio.includes("direct_messages")); assert.ok(delObjeto(await releer(ANA, C1, "&copia=1")));
});

test("a file that the team holds back stops being shown, and comes back, also from the object", async () => {
  await encender(); await calentar(); const foto = async () => { const x = await releer(BETO); assert.ok(delObjeto(x)); assert.ok(x.pidio.includes("moderation_files")); return x.r.messages.flatMap((m) => m.attachment_urls).find((a) => a.path === PATH).url; };
  const url = await foto(); assert.ok(url); globalThis.__quarantined = [PATH]; assert.equal(await foto(), null); globalThis.__quarantined = []; assert.equal(await foto(), url);
});

test("Supabase down: the conversation is still read; D1 or the object down: as always", async () => {
  await encender(); await many("update direct_messages set body='foto',attachment_urls='[]'"); await calentar(); const db = globalThis.__db, cae = (t) => { const q = db.from(t), no = async () => ({ data: null, error: { message: "down" } }); if (/^direct_/.test(t)) q.then = (a, b) => no().then(a, b); return q; };
  globalThis.__db = { ...db, from: cae }; const x = await releer(ANA); assert.equal(x.r.status, 200); assert.equal(x.r.messages.length, 3); assert.equal((await send(ANA, { conversationId: C1, message: "no llega" })).status >= 400, true); globalThis.__db = db; await igual("Supabase back");
  await calentar(); const prepare = globalThis.__d1.prepare; globalThis.__d1.prepare = (s) => { if (/message_object/.test(s)) throw new Error("down"); return prepare(s); }; await igual("D1 down"); await send(BETO, { conversationId: C1, message: "sale" }); await igual("D1 down, a message"); globalThis.__d1.prepare = prepare; await igual("D1 back");
  cortes = { leer: "tarde" }; const t = Date.now(); await igual("slow", C1, [ANA]); assert.ok(Date.now() - t < 1_400); cortes = {}; sql().exec("drop table message_object_state"); await igual("no table");
});

test("a deleted account: the text leaves with it, also what the other one read meanwhile, and nothing enters after", async () => {
  await encender(); await calentar(); assert.ok((await de().guarda()).partes.length); const { general } = sql().prepare("select v general from message_object_state where k='read_round'").get();
  const antes = await mod.hiloDelObjeto(C1, ANA); assert.ok(antes.mensajes); await mod.cambiandoHilo(C1, async () => {}); await settle(); const tarde = await mod.hiloDelObjeto(C1, ANA); assert.ok(tarde.llenar);
  await mod.olvidarMensajes(BETO); assert.deepEqual((await de().guarda()).tablas, []); assert.equal(fila(), undefined);
  tarde.llenar({ conversacion: { client_id: ANA, professional_profile_id: BETO, status: "open" }, confirma: {}, mensajes: [{ body: "secreto" }] }); await settle(); assert.deepEqual((await de().guarda()).tablas, [], "read before the deletion"); void general;
  await guardado("again"); assert.ok((await de().guarda()).partes.length); await mod.olvidarMensajes(BETO); assert.deepEqual((await de().guarda()).tablas, []);
});

// What a busy machine did once: a call given up by whoever made it reaches the object after the deletion.
/** From now on the calls of these methods wait here; `suelta` lets them go, and says what the object answered to each. */
const retener = (...metodos) => { const cola = [], reales = enlace.get; enlace.get = (id) => { const o = reales(id); return new Proxy({}, { get: (_, m) => (metodos.includes(m) ? (...a) => new Promise((si, no) => cola.push(() => o[m](...a).then((r) => { si(r); return r; }, no))) : o[m]) }); }; return { cola, libre: () => { enlace.get = reales; }, suelta: () => Promise.all(cola.map((f) => f())) }; };
for (const metodo of ["leer", "cambiar"]) test(`a deleted account: ${metodo} that arrives after it makes nothing again`, async () => {
  await encender(); await calentar(); const r = retener(metodo);
  if (metodo === "leer") await mod.hiloDelObjeto(C1, ANA); else await mod.cambiandoHilo(C1, async () => {}); r.libre(); assert.equal(r.cola.length, 1);
  await mod.olvidarMensajes(BETO); await r.suelta(); assert.deepEqual((await de().guarda()).tablas, []);
  // A change of before may still be being written: nothing is given for the minute it counts, and what begins afterwards is kept as always.
  if (metodo === "cambiar") { await calentar(); assert.deepEqual((await de().guarda()).tablas, []); await de().correr(61_000); }
  await calentar(); assert.ok((await de().guarda()).partes.length); await de().correr(0);
  await mod.olvidarMensajes(BETO); await r.suelta(); assert.deepEqual((await de().guarda()).tablas, []);
});
test("a deleted account: a reading that crosses it brings no text back", async () => {
  await encender(); await calentar(); await mod.cambiandoHilo(C1, async () => {}); await settle();
  // It looked at D1 before the deletion and reaches the object after it, still in time to be answered.
  const r = retener("leer"), leyendo = mod.hiloDelObjeto(C1, ANA); while (!r.cola.length) await new Promise((ya) => setTimeout(ya, 5));
  await mod.olvidarMensajes(BETO); await r.suelta(); r.libre(); const x = await leyendo;
  x?.llenar?.({ conversacion: { client_id: ANA, professional_profile_id: BETO, status: "open" }, confirma: {}, mensajes: [{ body: "secreto" }] }); await settle();
  assert.deepEqual(await de().guarda().then((g) => [g.tablas, g.partes]), [[], []]);
});

test("a deleted account: the object remembers only when, opens again for what begins later, and forgets it in an hour", async () => {
  const o = de(), q = (pedida) => ({ conversacion: C1, persona: ANA, vuelta: "x", pedida }), t = Date.now(), tablas = async () => (await o.todo()).map((x) => x.name);
  await o.leer(q(t)); await o.borrar({ cuenta: true }); assert.deepEqual(await tablas(), ["cierre"]); assert.deepEqual(Object.keys((await o.filasDe("cierre"))[0]), ["uno", "desde", "cambio", "hasta"]);
  // Closed until D1 has forgotten it too, or for a minute if nobody says so.
  assert.deepEqual(plano(await o.leer(q(Date.now() + 1_000))), {}); assert.ok(plano(await o.leer(q(Date.now() + 61_000))).sello); await o.borrar({ cuenta: true }); await o.reabrir(); assert.deepEqual(plano(await o.leer(q(t))), {}); assert.deepEqual(plano(await o.leer(q(undefined))), {}, "a site of before this does not say it");
  await o.abrir({ conversacion: C1, ronda: 1, partes: [ANA, BETO], estado: "open", bloqueo: null, pedida: t }); assert.deepEqual(await tablas(), ["cierre"], "nor the shadow");
  await assert.rejects(async () => { await o.morir(); }); assert.deepEqual(plano(await de().leer(q(t))), {}, "restarted"); assert.ok((await de().guarda()).alarma);
  assert.ok(plano(await de().leer(q(Date.now() + 1_000))).sello); await de().despierta(3_599_000); assert.ok((await de().todo()).some((x) => x.name === "cierre")); await de().despierta(3_700_000); await de().despierta(3_700_000); assert.deepEqual(await de().todo(), []); assert.equal((await de().guarda()).alarma, null);
});

test("the text stays an hour at most, a restart loses nothing, a long conversation fits and one too long is not kept", async () => {
  await encender(); await calentar(); const alarma = (await de().guarda()).alarma; assert.ok(alarma <= Date.now() + 3_600_000 && alarma > Date.now() + 3_000_000);
  await de(C2).leer({ conversacion: C2, persona: ANA, vuelta: "x" }); assert.ok((await de(C2).guarda()).alarma, "also one that was only asked empties itself");
  await assert.rejects(async () => { await de().morir(); }); await guardado("restarted");
  await de().despierta(1_800_000); assert.ok((await de().guarda()).partes.length); await de().despierta(3_700_000); const g = await de().guarda(); assert.deepEqual([g.tablas, g.alarma], [[], null]); await guardado("kept again");
  const o = de(), q = { conversacion: C1, persona: ANA, vuelta: "x" }, base = { conversacion: C1, vuelta: "x", leido: Date.now(), partes: [ANA, BETO], estado: "open", borrada: [false, false], sinLeer: [0, 0], confirma: [true, true] };
  const largo = (n) => JSON.stringify([{ id: "1", sender_id: ANA, body: "ñ€".repeat(n) }]);
  assert.equal(await o.llenar({ ...base, sello: plano(await o.leer(q)).sello, mensajes: largo(1_200_000) }), true); assert.ok((await o.guarda()).partes.length > 4); assert.equal(plano(await o.leer(q)).mensajes[0].body.length, 2_400_000); await o.cambiar({ conversacion: C1, llave: "z" }); await o.cambiado({ conversacion: C1, llave: "z" }); assert.deepEqual((await o.guarda()).partes, []);
  assert.equal(await o.llenar({ ...base, sello: plano(await o.leer(q)).sello, mensajes: largo(1_600_000) }), false);
});

test("beside the shadow: each one empties itself in its time and neither takes the other away", async () => {
  await encender(); process.env.MENSAJES_DO = "1"; sql().exec("update message_object_state set v='all' where k='scope'"); await send(ANA, { conversationId: C1, message: "sombra" }); await calentar();
  assert.deepEqual((await de().guarda()).tablas, ["datos", "hilo", "hilo_cambios", "hilo_texto", "mensajes"]); await de().despierta(3_700_000); let g = await de().guarda(); assert.deepEqual(g.tablas, ["datos", "mensajes"]); assert.ok(g.alarma > Date.now() + 86_000_000);
  await guardado("both"); await de().correr(8 * 86_400_000); const o = de(), k = { conversacion: C1, llave: "z" }; await o.cambiar(k); await o.despierta(8 * 86_400_000); g = await o.guarda(); assert.deepEqual(g.tablas, ["hilo", "hilo_cambios", "hilo_texto"]); assert.equal(g.cambios, 1, "a change on its way is not forgotten");
});

test("every place that writes a message or a conversation tells it first; the deploy carries the switch", () => {
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } }; walk("src");
  const escriben = files.filter((f) => /from\("direct_(conversations|messages)"\)\s*\.(update|insert|upsert|delete)\(|rpc\("send_direct/.test(read(f))).sort();
  assert.deepEqual(escriben, ["src/app/api/block/route.ts", "src/app/api/direct-chat/mensaje/route.ts", "src/app/api/direct-chat/route.ts", "src/lib/direct-chat/bloqueo.ts", "src/lib/direct-chat/envio.ts", "src/lib/direct-chat/voz-r2.ts", "src/lib/jobs/contar-postulacion.ts", "src/lib/projects/project-conversation.ts"], "a new place must use cambiandoHilo (docs/infra/mensajes-do.md, section 11)");
  // voz-r2 only forgets where the audio of a deleted account was, which nobody is given;
  // project-conversation only brings back a deleted one, which the object never gives; its message goes through envio.ts.
  // bloqueo.ts: whoever calls it does (bloqueo.test.mjs).
  for (const f of escriben.filter((x) => !/voz-r2|project-conversation|\/bloqueo\.ts/.test(x))) assert.match(read(f), /await (cambiandoHilo(sDe)?|anunciarCambio)\(/, f);
  assert.match(read("src/lib/jobs/contar-postulacion.ts"), /cambiandoHilo\(conversationId, \(\) => db\.rpc\("send_direct_message_atomic"/);
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /MENSAJES_DO_READ: \$\{\{ vars\.MENSAJES_DO_READ \}\}/);
  const dir = mkdtempSync(join(tmpdir(), "hilo-")); for (const [v, hay] of [["1", true], ["0", false], ["", false]]) { const f = join(dir, `w${v}.jsonc`); copyFileSync("wrangler.jsonc", f); execFileSync("node", ["scripts/cloudflare/messages-binding.mjs", f], { env: { PATH: process.env.PATH, MENSAJES_WORKER: "contratacr-mensajes", MENSAJES_DO_READ: v }, stdio: "ignore" }); assert.equal(read(f).includes('"MENSAJES_DO_READ": "1"'), hay); assert.ok(read(f).includes('"MENSAJES_DO": "1"')); }
});
