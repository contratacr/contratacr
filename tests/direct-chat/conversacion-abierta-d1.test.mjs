// Run: node --test tests/direct-chat/conversacion-abierta-d1.test.mjs      (MEDIR=1 prints what an hour asks)
// An open conversation that nobody changes, kept by its object for longer because the copy in D1 says the same (docs/infra/mensajes-do.md, section 23): the real object in workerd, the
// real routes, the real functions of the database on an in-memory Postgres and the real tables of D1. What each person reads must be what the database has. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, C1, C2, CARLA, HOST, PATH, STUBS, app, asked, bundle, call, count, many, on as copyOn, pg, read, rpc, send, settle } from "./_chat.mjs";

STUBS["@/lib/supabase/get-user"] = "export const safeGetUser=async()=>globalThis.__who?{id:globalThis.__who.id,email:null}:null;export const knownPerson=async()=>globalThis.__who?{id:globalThis.__who.id,...(globalThis.__sesionEnD1&&!globalThis.__who.live?{open:true}:{})}:null;";
// With the sessions in D1 the account and the second factor cost nothing (docs/infra/sesion-en-d1.md, with its own tests).
STUBS["@/lib/session/gateway"] = `export * from ${JSON.stringify(`${process.cwd()}/src/lib/session/gateway.ts`)};import{knownSession as k}from ${JSON.stringify(`${process.cwd()}/src/lib/session/gateway.ts`)};export const knownSession=async(c)=>globalThis.__sesionEnD1?{user:{id:globalThis.__who.id},open:true,role:"client",disabled:false,missing:false,enrolled:false,level:"aal1"}:k(c);`;
const codigo = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import worker, { Conversacion as Base } from "./cloudflare-worker-mensajes.js";
  export class Conversacion extends Base {
    ahora() { return Date.now() + (this.adelanto ?? 0); }
    correr(ms) { this.adelanto = ms; }
    async despierta(ms) { this.adelanto = ms; await this.alarm(); }
    guarda() { return this.tieneHilo() ? { textos: this.sql("select texto from hilo_texto").toArray().length, datos: JSON.parse(this.uno("select datos from hilo").datos ?? "null") } : null; }
  }
  export default worker;` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: codigo, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id = C1) => real.get(real.idFromName(id)), plano = (x) => JSON.parse(JSON.stringify(x ?? null));
const mod = await bundle("export * from './src/lib/direct-chat/hilo-objeto';export {olvidarMensajes} from './src/lib/direct-chat/objeto';export {huellaDelHilo} from './src/lib/direct-chat/hilo-renovar';");
const V = ["CHAT_LEAN_REREAD", "MENSAJES_DO_READ", "MENSAJES_DO_WRITE", "CHAT_CHECK_D1", "CHAT_UNREAD_D1", "OWN_ROWS_D1_SYNC", "OWN_ROWS_D1_READ"], reloj = Date.now, MIN = 60_000;
const sql = () => globalThis.__d1.sql, pon = (k, v) => sql().prepare("update message_object_state set v=? where k=?").run(v, k), copia = (k, v, area = "chat") => sql().prepare("insert into copy_state(area,k,v) values(?,?,?) on conflict(area,k) do update set v=excluded.v").run(area, k, String(v));
const marca = (quien, rev) => sql().prepare("insert into own_row_stamps(_k,_h,_at,_seen,id,rev) values(?1,'h',1,1,?1,?2) on conflict(_k) do update set rev=excluded.rev").run(quien, rev);
const admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
let llamadas = [], cortes = {}, ms = 0;
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => {
  llamadas.push([metodo, ...a]); if (cortes[metodo] === "antes") throw new Error("cut"); if (cortes[metodo] === "tarde") await new Promise((r) => setTimeout(r, 1_500));
  const r = await real.get(id)[metodo](...a); if (cortes[metodo] === "despues") throw new Error("cut"); return plano(r);
} }) };
beforeEach(async () => {
  Date.now = reloj; ms = 0; for (const k of [...V, "MENSAJES_DO"]) delete process.env[k];
  llamadas = []; cortes = {}; Object.assign(globalThis, { __env: { MENSAJES: enlace }, __counted: [], __sesionEnD1: false });
  for (const id of [C1, C2]) { await de(id).correr(0); await de(id).borrar(); }
  const sm = (n) => read(`supabase/migrations/${n}.sql`);
  await admin(sm("840_message_sent_once").replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "")); await admin(sm("854_messages_from_their_object")); await admin(sm("907_conversation_changes_from_their_object"));
  for (const f of ["0029_message_objects", "0035_chat_reread", "0037_chat_unread", "0038_message_objects_read", "0040_message_outbox", "0046_message_changes", "0056_message_check", "0058_message_open", "0061_own_rows", "0062_message_list", "0068_message_renew"]) sql().exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
});
after(() => { Date.now = reloj; });
/** The clock of the site, of the object and of the copy of the minute, all at once. `quieta`: the copy stays behind. */
const correr = async (n, quieta = false) => { ms = n; Date.now = () => reloj() + ms; for (const id of [C1, C2]) await de(id).correr(ms); if (!quieta) await alDia(); };
/** What the cron does each minute. */
const alDia = async () => { assert.equal((await app.syncArea(globalThis.__d1, rpc, "chat", HOST)).reason, undefined); copia("fresh_at", Date.now()); copia("walk_done_at", Date.now()); copia("fresh_at", Date.now(), "propia"); };
/** As test is today, by what the coordinator of the tests says, and `renew` as asked. */
const encender = async (modo = "on", marcas = true) => {
  await copyOn(); V.forEach((k) => { process.env[k] = "1"; }); sql().exec("update chat_reread_state set v='all';update chat_unread_state set v='all' where k='scope'");
  for (const [k, v] of [["read", "all"], ["write", "all"], ["files", "on"], ["changes", "on"], ["check", "on"], ["open", "on"], ["list", "compare"], ["renew", modo]]) pon(k, v);
  for (const [k, v] of [["complete", "1"], ["source", HOST], ["scope", marcas ? "all" : "off"]]) copia(k, v, "propia"); marca(ANA, "a1"); marca(BETO, "b1");
  await alDia(); await calentar();
};
const releer = async (quien, id = C1, mas = "") => { asked.length = 0; const r = await call(quien, "chat", "GET", { query: `?id=${id}&fila=0${mas}` }); return { r, pidio: asked.filter((t) => !t.startsWith("session:")) }; };
const calentar = async (id = C1, dos = [ANA, BETO]) => { for (let i = 0; i < 3; i++) { for (const q of dos) await releer(q, id); await alDia(); sql().exec("delete from chat_unread_marks"); } };
/** Read again whole, as after any change. */
const otraVez = async () => { await mod.cambiandoHilo(C1, async () => {}); await settle(); await calentar(); };
const hilo = (t) => t.startsWith("direct_"), supabase = (x) => x.pidio.some(hilo);
/** What the database has for this person, at this instant. */
const verdad = async (quien, id = C1) => {
  const c = (await many("select * from direct_conversations where id=$1", [id]))[0], otra = c.client_id === quien ? c.professional_profile_id : c.client_id, vistos = await count(`select count(*) n from profiles where id in('${quien}','${otra}') and confirmaciones_de_lectura`) === 2;
  return { vistos, m: (await many("select id,body,sender_id s,read_at is not null r,edited_at is not null e,deleted_at is not null x from direct_messages where conversation_id=$1 and not hidden_for @> array[$2]::uuid[] order by created_at,id", [id, quien])).map((m) => ({ ...m, r: m.s === quien ? m.r && vistos : null })) };
};
/** A message of the other one that this read marks says so from the next one: as today. */
const visto = (r, quien) => ({ vistos: r.vistos, m: [...r.messages].sort((a, b) => (`${a.created_at} ${a.id}` < `${b.created_at} ${b.id}` ? -1 : 1)).map((m) => ({ id: m.id, body: m.body, s: m.sender_id, r: quien && m.sender_id !== quien ? null : !!m.read_at, e: !!m.edited_at, x: !!m.deleted_at })) });
/** `sinVistos`: while the other one is reading. Their tick reaches this person a moment later, with `renew` or without it (section 18). */
const igual = async (que, quienes = [ANA, BETO], id = C1, sinVistos = false) => { const xs = []; for (const q of quienes) { const hay = await verdad(q, id), x = await releer(q, id); assert.equal(x.r.status, 200, que); const ve = (v) => (sinVistos ? { ...v, m: v.m.map((m) => ({ ...m, r: null })) } : v); assert.deepEqual(ve(visto(x.r, q)), ve(hay), `${que}: ${q.slice(-1)}`); xs.push(x); } return xs; };
const nadie = async (que, quien, id = C1) => { llamadas = []; const x = await releer(quien, id); assert.equal(x.r.status, 404, que); assert.equal("messages" in x.r, false); assert.ok(!llamadas.some(([m]) => m === "renovar"), `${que}: the object is not asked`); };
const cuenta = (q) => sql().prepare("select n from message_shadow where what=?").get(q)?.n ?? 0;

test("an hour open with nothing new: what it asks to Supabase as test is today, and with `renew`", async () => {
  await many("update direct_messages set body='foto',attachment_urls='[]'"); const hora = async (modo, enD1) => {
    await correr(0); await de().borrar(); globalThis.__sesionEnD1 = enD1; await encender(modo); const total = {};
    for (let i = 1; i <= 30; i++) { await correr(i * 2 * MIN); for (const t of (await igual(`${modo} ${i}`, [ANA]))[0].pidio) total[t] = (total[t] ?? 0) + 1; }
    return { ...total, todas: Object.values(total).reduce((a, b) => a + b, 0) };
  };
  const r = { hoy: await hora("off", true), comparar: await hora("compare", true), encendido: await hora("on", true), sesionEnSupabase: { hoy: await hora("off", false), encendido: await hora("on", false) } };
  if (process.env.MEDIR) process.stdout.write(`${JSON.stringify(r)}\n`);
  assert.deepEqual(r.hoy, { direct_conversations: 6, direct_messages: 6, profiles: 6, todas: 18 }); assert.deepEqual(r.comparar, r.hoy, "comparing asks nothing more"); assert.ok(cuenta("renovar_igual") >= 4); assert.equal(cuenta("dif_renovar") + cuenta("renovar_tarde"), 0);
  assert.deepEqual(r.encendido, { direct_conversations: 1, direct_messages: 1, profiles: 1, todas: 3 }); assert.equal(r.sesionEnSupabase.hoy.todas - r.sesionEnSupabase.encendido.todas, 15);
});

test("off, in every way of being off, Supabase answers as today", async () => {
  await encender("off"); const V11 = 11 * MIN;
  for (const apagar of [() => {}, () => sql().exec(read("docs/infra/rollback/d1_0068_message_renew.sql")), () => { sql().exec(read("cloudflare/d1/datos/migrations/0068_message_renew.sql")); pon("renew", "compare"); }, () => { pon("renew", "on"); process.env.CHAT_CHECK_D1 = "0"; }, () => { process.env.CHAT_CHECK_D1 = "1"; process.env.CHAT_UNREAD_D1 = "0"; }]) {
    await correr(ms + V11); apagar(); llamadas = []; assert.ok(supabase((await igual("off", [ANA]))[0])); assert.ok(!llamadas.some(([m]) => m === "renovar")); await correr(ms);
  }
  process.env.CHAT_UNREAD_D1 = "1"; await calentar(); await correr(ms + V11); assert.ok(!supabase((await igual("on", [ANA]))[0]));
});

test("what does not pass through the site is seen as soon as today, and never less than what the database has", async () => {
  await encender(); const [m] = await many("select id from direct_messages where conversation_id=$1 and body='Buenas'", [C1]);
  for (const [que, cambio] of Object.entries({
    text: `update direct_messages set body='por consola' where id='${m.id}'`, edited: `update direct_messages set edited_at=now() where id='${m.id}'`, card: `update direct_messages set card='{"b":1,"a":2}' where id='${m.id}'`,
    hidden: `update direct_messages set hidden_for=array['${ANA}']::uuid[] where id='${m.id}'`, "a tick": `update direct_messages set read_at=null where id='${m.id}'`, "another one": `insert into direct_messages(conversation_id,sender_id,body,read_at,delivered_at) values('${C1}','${BETO}','por consola 2',now(),now())`, deleted: `update direct_messages set body='',attachment_urls='[]',deleted_at=now() where id='${m.id}'`,
  })) {
    await many(cambio); await correr(ms + 11 * MIN); const [x] = await igual(que, [ANA]); assert.ok(supabase(x), `${que}: the copy says that it is another`); await calentar(); await correr(ms + 11 * MIN); assert.ok(!supabase((await igual(`${que}, kept`, [ANA]))[0]), `${que}, kept`);
  }
  // The copy did not have it yet: ten minutes from what the copy knew, not from when it was asked.
  const copiado = Date.now(); await correr(ms + 2 * MIN, true); await many("update direct_messages set body='tarde' where id=$1", [m.id]); await correr(ms + 6 * MIN); await correr(copiado - reloj() + 11 * MIN); assert.ok(supabase((await igual("late", [ANA]))[0]));
});

test("renewed as of what the copy knew: an old copy, one that is held or one with a change on its way does not do", async () => {
  await encender(); await correr(11 * MIN); copia("fresh_at", Date.now() - 2 * MIN); assert.ok(!supabase((await igual("two minutes", [ANA]))[0])); const { datos } = plano(await de().guarda()); assert.ok(Math.abs(datos.copiado - (Date.now() - 2 * MIN)) < 5_000);
  for (const [que, mala, buena] of [["old", () => copia("fresh_at", Date.now() - 181_000), () => {}], ["held", () => copia("hold", Date.now()), () => copia("hold", 0)], ["on its way", () => sql().prepare("insert into chat_unread_marks(person,token,at) values(?,'t',?)").run(ANA, Date.now()), () => sql().exec("delete from chat_unread_marks")]]) {
    await calentar(); await correr(ms + 11 * MIN); mala(); llamadas = []; assert.ok(supabase((await igual(que, [ANA]))[0]), que); assert.ok(!llamadas.some(([m]) => m === "renovar"), que); buena();
  }
});

test("of the moment: every change of anybody is on screen at once, one time and in order, also reconnecting after the ten minutes and with calls cut", async () => {
  await encender(); const n0 = await count(`select count(*) n from direct_messages where conversation_id='${C1}'`); let enviados = 0; const manda = async (q, message) => { assert.equal((await send(q, { conversationId: C1, message, sendKey: crypto.randomUUID() })).status, 200); enviados++; };
  await correr(11 * MIN); await igual("renewed"); await manda(BETO, "después de renovar"); await igual("a message", [ANA, BETO], C1, true); await calentar();
  for (const corte of [{}, { renovar: "antes" }, { renovar: "despues" }, { renovar: "tarde" }, { leer: "antes" }, { cambiar: "antes" }, { cambiado: "antes" }, { leer: "antes", cambiar: "antes", cambiado: "antes", renovar: "antes", escribir: "antes", llenar: "antes" }]) {
    const que = JSON.stringify(corte); await correr(ms + 11 * MIN); cortes = corte; await manda(ANA, `uno ${que}`); await manda(BETO, `dos ${que}`); for (let i = 0; i < 2; i++) await igual(que, [ANA, BETO], C1, true);
    // Whoever was away comes back: the pages read at once, the two and twice.
    cortes = {}; const xs = await Promise.all([releer(ANA), releer(ANA)]); for (const x of xs) assert.equal(new Set(x.r.messages.map((m) => m.id)).size, x.r.messages.length); await igual(`${que}, back`, [ANA, BETO], C1, true); await calentar(); await correr(ms + 11 * MIN); await igual(`${que}, later`);
  }
  assert.equal(await count(`select count(*) n from direct_messages where conversation_id='${C1}'`), n0 + enviados); assert.equal((await verdad(ANA)).m.length, n0 + enviados);
});

test("a change that arrives while it is being renewed: what was looked at before it does not enter", async () => {
  await encender(); await correr(11 * MIN); const get = enlace.get;
  enlace.get = (id) => { const o = get(id); return new Proxy({}, { get: (_, m) => (m === "renovar" ? async (...a) => { enlace.get = get; const [r] = await many("select id from direct_messages where body='Buenas'"); assert.equal((await call(BETO, "message", "PATCH", { body: { messageId: r.id, body: "Buenas tardes" } })).status, 200); globalThis.__who = { id: ANA }; return o.renovar(...a); } : o[m]) }); };
  const x = await releer(ANA); enlace.get = get; assert.ok(x.r.messages.some((m) => m.body === "Buenas tardes")); assert.ok(supabase(x)); await igual("after");
  // The object, on its own: only with the seal, the round and the fingerprint of now, and for one of the two.
  await calentar(); await correr(ms + 11 * MIN); const o = de(), { datos } = plano(await o.guarda()), { general, propia } = sql().prepare("select (select v from message_object_state where k='read_round') general,read_round propia from message_objects where conversation_id=?").get(C1);
  const vuelta = `${general}.${propia}`, l = plano(await o.leer({ conversacion: C1, persona: ANA, vuelta, pedida: Date.now() })); assert.ok(l.sello && l.renovable && !l.mensajes); const bien = { conversacion: C1, persona: ANA, sello: l.sello, vuelta, huella: datos.huella, copiado: Date.now(), marcas: null };
  for (const mal of [{ sello: "otro" }, { vuelta: "9.9" }, { huella: "otra" }, { huella: undefined }, { persona: CARLA }]) assert.deepEqual(plano(await o.renovar({ ...bien, ...mal })), {}, JSON.stringify(mal));
  await assert.rejects(async () => { await de(C2).leer({ conversacion: C2, persona: ANA, vuelta, pedida: Date.now() }); await de(C2).renovar(bien); }); await o.cambiar({ conversacion: C1, llave: "k", pedida: Date.now() }); assert.deepEqual(plano(await o.renovar(bien)), {}); await o.cambiado({ conversacion: C1, llave: "k" }); assert.deepEqual(plano(await o.renovar(bien)), {}, "the seal is another");
  await calentar(); const otro = plano(await o.guarda()); await correr(ms + 11 * MIN); const s = plano(await o.leer({ conversacion: C1, persona: ANA, vuelta, pedida: Date.now() })).sello; assert.ok(plano(await o.renovar({ ...bien, sello: s, huella: otro.datos.huella, copiado: Date.now() + 1e9 })).mensajes); assert.ok(plano(await o.guarda()).datos.copiado <= Date.now() + 1_000, "never from later than now");
});

test("another account neither reads nor learns anything; nor without session, closed, blocked, or whoever deleted it", async () => {
  await encender(); await correr(11 * MIN); await nadie("another account", CARLA); await nadie("another conversation", BETO, C2); llamadas = []; assert.equal((await releer(null)).r.status, 401); assert.equal(llamadas.length, 0);
  await many("update profiles set is_disabled=true where id=$1", [ANA]); assert.equal((await releer(ANA)).r.status, 401); assert.equal(llamadas.length, 0); await many("update profiles set is_disabled=false where id=$1", [ANA]);
  assert.notEqual((await releer({ id: ANA, totp: true, aal: "aal1" })).r.status, 200, "a second factor that is missing"); assert.equal(llamadas.length, 0);
  // What it costs is not another for a conversation of others and one that does not exist.
  const no = async (id) => { asked.length = 0; const r = await call(CARLA, "chat", "GET", { query: `?id=${id}&fila=0` }); return [r, asked.filter((t) => !t.startsWith("session:"))]; }; assert.deepEqual(await no(C1), await no("00000000-0000-4000-8000-000000000999"));
  await calentar(); assert.equal((await call(ANA, "chat", "DELETE", { body: { conversationId: C1 } })).status, 200); await alDia(); await correr(ms + 11 * MIN); await nadie("deleted for oneself", ANA); assert.ok(!llamadas.some(([m]) => m === "renovar"));
});
test("blocked by whoever: at once, and it is not kept again", async () => {
  await encender(); await correr(11 * MIN); await igual("renewed"); assert.equal((await call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } })).status, 200); await alDia();
  for (const m of [0, 11, 22]) { await correr(ms + m * MIN); llamadas = []; for (const q of [ANA, BETO]) assert.ok(supabase(await releer(q))); assert.ok(!llamadas.some(([x]) => x === "renovar")); }
});

test("who confirms readings: asked again as soon as an account changed or it is not known, and of nobody else", async () => {
  const ve = (x) => x.r.vistos, perfil = (x) => x.pidio.filter((t) => t === "profiles").length;
  globalThis.__sesionEnD1 = true; await encender(); await correr(11 * MIN); let [x] = await igual("the same marks", [ANA]); assert.deepEqual(x.pidio, []); assert.equal(ve(x), true);
  // Changed without the site: the mark is another, and only that is asked. Then it is kept.
  await many("update profiles set confirmaciones_de_lectura=false where id=$1", [BETO]); marca(BETO, "b2"); await correr(ms + 11 * MIN); [x] = await igual("off outside", [ANA]); assert.deepEqual(x.pidio, ["profiles"]); assert.equal(ve(x), false); [x] = await igual("off, again", [BETO]); assert.deepEqual(x.pidio, []); await correr(ms + 11 * MIN); [x] = await igual("off, kept", [ANA]); assert.deepEqual(x.pidio, []);
  // Without marks, or with old ones, it is asked each time.
  copia("scope", "compare", "propia"); await correr(ms + 11 * MIN); [x] = await igual("without marks", [ANA]); assert.equal(perfil(x), 1); assert.ok(!supabase(x)); copia("scope", "all", "propia"); await calentar(); await correr(ms + 11 * MIN); copia("fresh_at", Date.now() - 181_000, "propia"); [x] = await igual("old marks", [ANA]); assert.equal(perfil(x), 1);
  // It could not be asked: Supabase answers everything, and nothing is invented.
  await otraVez(); marca(ANA, "a2"); await correr(ms + 11 * MIN); const db = globalThis.__db; let n = 0; globalThis.__db = { ...db, from: (t) => { const q = db.from(t); if (t === "profiles" && !n++) q.then = (a, b) => Promise.resolve({ data: null, error: { message: "down" } }).then(a, b); return q; } }; [x] = await igual("not asked", [ANA]); assert.ok(supabase(x)); globalThis.__db = db;
});

test("the object or D1 down: Supabase answers, and nothing is lost when they are back", async () => {
  await encender(); await correr(11 * MIN); globalThis.__env = {}; assert.ok(supabase((await igual("no object", [ANA]))[0])); globalThis.__env = { MENSAJES: enlace };
  const { prepare } = globalThis.__d1; globalThis.__d1.prepare = () => { throw new Error("down"); }; assert.ok(supabase((await igual("no D1", [ANA]))[0])); globalThis.__d1.prepare = prepare; await correr(ms + 31_000); await igual("back");
  // Supabase down after the ten minutes: today it is not read, now it is.
  await calentar(); globalThis.__sesionEnD1 = true; await calentar(); await correr(ms + 11 * MIN); const db = globalThis.__db; globalThis.__db = { ...db, from: () => { throw new Error("down"); } }; const r = await call(ANA, "chat", "GET", { query: `?id=${C1}&fila=0` }); globalThis.__db = db; assert.equal(r.status, 200); assert.deepEqual(visto(r, ANA), await verdad(ANA));
});

test("the text stays an hour at most, however many times it is renewed, and leaves with the account", async () => {
  await encender(); for (let i = 1; i <= 5; i++) { await correr(i * 11 * MIN); assert.ok(!supabase((await igual(`${i}`, [ANA]))[0]), String(i)); } await correr(61 * MIN); assert.ok(supabase((await igual("an hour", [ANA]))[0]));
  await calentar(); await correr(ms + 50 * MIN); await igual("renewed"); await de().despierta(ms + 11 * MIN); assert.equal((await de().guarda())?.textos ?? 0, 0, "also with nobody reading");
  await correr(ms); await calentar(); await correr(ms + 11 * MIN); await igual("again"); await mod.olvidarMensajes(BETO); assert.equal(await de().guarda(), null); llamadas = []; assert.deepEqual(plano(await de().renovar({ conversacion: C1, persona: ANA, sello: "x", vuelta: "0.0", huella: "h", copiado: Date.now(), marcas: null })), {}); assert.equal(await de().guarda(), null, "it makes nothing again");
});

test("the fingerprint: another for anything that is given, the same whatever the order; and no text, person or file of the copy reaches the object", async () => {
  await encender(); const c = plano((await many("select to_jsonb(c) j from direct_conversations c where id=$1", [C1]))[0].j), ms1 = (await many("select to_jsonb(m) j from direct_messages m where conversation_id=$1", [C1])).map((x) => x.j), h = mod.huellaDelHilo(c, ms1);
  assert.equal(mod.huellaDelHilo(c, [...ms1].reverse().map((m) => Object.fromEntries(Object.entries(m).reverse()))), h); for (const k of ["body", "attachment_urls", "read_at", "delivered_at", "edited_at", "deleted_at", "reply_to_id", "card", "message_type", "voice_duration_ms", "sender_id", "created_at"]) assert.notEqual(mod.huellaDelHilo(c, [{ ...ms1[0], [k]: "otro" }, ...ms1.slice(1)]), h, k); assert.notEqual(mod.huellaDelHilo(c, [{ ...ms1[0], hidden_for: [ANA] }, ...ms1.slice(1)]), h);
  const con = (x) => mod.huellaDelHilo(c, [{ ...ms1[0], ...x }]); assert.equal(con({ hidden_for: null }), con({ hidden_for: [] })); assert.equal(con({ hidden_for: [ANA, BETO] }), con({ hidden_for: [BETO, ANA] })); assert.equal(con({ card: { a: 1, b: [2, { c: 3, d: 4 }] } }), con({ card: { b: [2, { d: 4, c: 3 }], a: 1 } })); assert.notEqual(con({ card: { a: 1 } }), con({ card: { a: 2 } }));
  for (const k of ["client_id", "professional_profile_id", "status", "client_deleted_at", "professional_deleted_at", "client_unread_count", "professional_unread_count"]) assert.notEqual(mod.huellaDelHilo({ ...c, [k]: "otro" }, ms1), h, k); assert.notEqual(mod.huellaDelHilo(c, ms1.slice(1)), h);
  await correr(11 * MIN); llamadas = []; await igual("renewed", [ANA]); const [, dado] = llamadas.find(([m]) => m === "renovar"); assert.deepEqual(Object.keys(dado).sort(), ["confirma", "conversacion", "copiado", "huella", "marcas", "persona", "sello", "vuelta"].sort()); assert.ok(!JSON.stringify(dado).includes(PATH) && !JSON.stringify(dado).includes("Buenas"));
  const r = (await releer(ANA)).r; assert.ok(!/hidden_for|voice_key|huella|marcas|renovable/.test(JSON.stringify(r)));
});

test("comparing: Supabase answers, and what the copy says otherwise is counted, without a text or a person", async () => {
  await encender("compare"); await correr(11 * MIN); assert.ok(supabase((await igual("the same", [ANA]))[0])); await settle(); assert.equal(cuenta("renovar_igual"), 1); assert.ok(!llamadas.some(([m]) => m === "renovar"));
  await many("update direct_messages set body='por consola' where body='Buenas'"); await correr(ms + 11 * MIN, true); copia("fresh_at", Date.now()); await igual("late", [ANA]); await settle(); assert.deepEqual([cuenta("renovar_tarde"), cuenta("dif_renovar")], [1, 0]);
  await correr(ms + 11 * MIN); sql().exec("update direct_messages set body='otra cosa' where body='por consola'"); await igual("different", [ANA]); await settle(); assert.equal(cuenta("dif_renovar"), 1); const [d] = sql().prepare("select * from message_shadow_differences").all(); assert.equal(d.what, "renovar"); assert.ok(!/consola|otra cosa/.test(JSON.stringify(d)) && !JSON.stringify(d).includes(ANA));
});
