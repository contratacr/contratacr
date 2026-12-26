// Run: node --test tests/direct-chat/mensajes-do.test.mjs
// Direct messages in Durable Objects, in shadow (docs/infra/mensajes-do.md): the real object in the real Workers runtime (workerd, through miniflare), the
// real chat routes, the real functions of the database on an in-memory Postgres and the real D1 tables on SQLite. Nothing leaves this machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ANA, BETO, CARLA, C1, C2, app, asked, bundle, call, client, count, many, pg, read, send, sentBy, thread, uid } from "./_chat.mjs";

const objeto = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import worker, { Conversacion as Base } from "./cloudflare-worker-mensajes.js";
  export class Conversacion extends Base {
    ahora() { return Date.now() + (this.adelanto ?? 0); }
    async ver() { return this.abierta() ? { datos: this.uno("select * from datos"), filas: this.sql("select * from mensajes order by n").toArray(), alarma: await this.ctx.storage.getAlarm() } : null; }
    async tablas() { return this.sql("select name from sqlite_master where name in ('datos','mensajes')").toArray().length; }
    desdeAhora() { this.sql("update datos set desde = ?", Date.now() - 5000); }
    romper(sql) { this.sql(sql); }
    async pasar(ms) { this.adelanto = ms; await this.alarm(); this.adelanto = 0; }
    morir() { this.ctx.abort("test"); }
  }
  export default worker;` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "mensajes", modules: true, script: objeto, compatibilityDate: "2026-07-29", durableObjects: { MENSAJES: { className: "Conversacion", useSQLite: true } } }] }));
after(() => mf.dispose());
const real = await mf.getDurableObjectNamespace("MENSAJES"), de = (id) => real.get(real.idFromName(id));
const plano = (x) => JSON.parse(JSON.stringify(x)), ver = async (id = C1) => plano(await de(id).ver());
const sitio = await bundle("export * from './src/lib/direct-chat/objeto';");

/** What the site reaches. `cortes`: method -> "antes" (never arrives) or "despues" (done, and the answer is lost). Reading happens two minutes later, so nothing is recent. */
let cortes = {}, llamadas = [];
const enlace = { idFromName: (n) => real.idFromName(n), get: (id) => new Proxy({}, { get: (_, metodo) => async (...a) => {
  llamadas.push(metodo); const corte = cortes[metodo];
  if (corte === "antes") throw new Error("cut");
  if (metodo === "comparar") a = [{ ...a[0], leido: a[0].leido + 120_000 }];
  const r = await real.get(id)[metodo](...a);
  if (corte === "despues") throw new Error("cut");
  return r;
} }) };
const sql = (texto, ...v) => globalThis.__d1.sql.prepare(texto).all(...v).map((r) => ({ ...r }));
const cuentas = () => Object.fromEntries(sql("select what,sum(n) n from message_shadow group by what").map((r) => [r.what, r.n]));
const diferencias = () => sql("select what from message_shadow_differences order by id").map((r) => r.what);
const alcance = (v) => globalThis.__d1.sql.prepare("update message_object_state set v=? where k='scope'").run(v);
const encender = (v = "all") => { process.env.MENSAJES_DO = "1"; globalThis.__env = { MENSAJES: enlace }; alcance(v); };
const K = (n) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const di = (quien, message, n, id = C1) => send(quien, { conversationId: id, message, ...(n ? { sendKey: K(n) } : {}) });
const mensaje = (quien, method, body) => call(quien, "message", method, { body });
const ronda = async (id = C1) => (await ver(id)).datos.ronda;
const m840 = read(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/840_message_sent_once.sql`).find((f) => existsSync(f))).replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "");
/** The object of the conversation already open, with everything from now on compared. */
const empezar = async (id = C1) => { encender(); await di(ANA, "primero", 900, id); await de(id).desdeAhora(); };

beforeEach(async () => {
  delete process.env.MENSAJES_DO; cortes = {}; llamadas = []; globalThis.__env = {}; Object.assign(globalThis, { __outside: [], __counted: [] });
  globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0029_message_objects.sql"));
  await pg.exec(`reset role;${m840};set role service_role`);
  for (const id of [C1, C2]) await de(id).borrar();
});

test("off, or a conversation that nobody chose: no object is called and the answer is the same", async () => {
  const antes = await di(ANA, "apagado", 1); assert.equal(antes.status, 200); assert.deepEqual(llamadas, []);
  encender("off"); assert.equal((await di(ANA, "general apagado", 2)).status, 200);
  alcance("chosen"); assert.equal((await di(ANA, "sin elegir", 3)).status, 200);
  assert.deepEqual(llamadas, []); assert.equal(await ver(), null);
  globalThis.__d1.sql.prepare("insert into message_objects(conversation_id,mode) values(?,'shadow')").run(C1);
  await di(ANA, "elegida", 4); await di(ANA, "la otra", 5, C2);
  assert.equal((await ver()).filas.length, 1); assert.equal(await ver(C2), null);
  alcance("all"); globalThis.__d1.sql.prepare("update message_objects set mode='off' where conversation_id=?").run(C1); llamadas = [];
  await di(ANA, "excluida", 6); assert.deepEqual(llamadas, []);
});

test("on: Supabase is asked for nothing more, and the answer of the route does not change", async () => {
  const forma = (r) => [r.status, Object.keys(r).sort(), Object.keys(r.message).sort()];
  await di(ANA, "calentar", 1); asked.length = sentBy.length = 0;
  const sin = forma(await di(ANA, "uno", 2)), consultas = [[...asked], [...sentBy]];
  await empezar(); asked.length = sentBy.length = 0;
  assert.deepEqual(forma(await di(ANA, "dos", 3)), sin); assert.deepEqual([[...asked], [...sentBy]], consultas);
  await thread(ANA, C1, false); process.env.MENSAJES_DO = "0"; asked.length = 0; await thread(ANA, C1, false); const abrir = [...asked];
  process.env.MENSAJES_DO = "1"; asked.length = 0; await thread(ANA, C1, false); assert.deepEqual(asked, abrir);
});

test("the object keeps no text, no name and no file: only identifiers, hours and fingerprints", async () => {
  await empezar(); await di(ANA, "palabra-secreta", 1); await di(BETO, "otra-secreta", 2);
  const todo = JSON.stringify([await ver(), sql("select * from message_objects"), sql("select * from message_shadow"), sql("select * from message_shadow_differences")]);
  for (const t of ["secreta", "Ana", "Beto", "foto"]) assert.ok(!todo.includes(t), t);
  assert.notEqual(sitio.huella(C1, { body: "hola" }), sitio.huella(C2, { body: "hola" }));
});

test("many sends at once: one number each, all of them, and no difference", async () => {
  await empezar();
  globalThis.__who = { id: ANA };
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => app.chat.POST(new Request("https://site.test/api/x", { method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify({ conversationId: C1, message: `a la vez ${i}`, sendKey: K(100 + i) }) }))));
  assert.ok(r.every((x) => x.status === 200)); await Promise.all(globalThis.__later);
  const { filas } = await ver(); assert.deepEqual(filas.map((f) => f.n), Array.from({ length: 13 }, (_, i) => i + 1)); assert.ok(filas.every((f) => f.id));
  assert.equal(new Set(filas.map((f) => f.id)).size, 13); assert.deepEqual(diferencias(), []);
  await thread(BETO, C1, false); assert.deepEqual(diferencias(), []); assert.equal(cuentas().comparadas, 1);
});

test("the order: crossed sends are only counted; one that began after the other ended is a difference", async () => {
  await empezar(); const r = await ronda(), o = de(C1), base = { ronda: r, persona: ANA };
  const llega = (n, empezo) => o.recibir({ ...base, llave: K(n), pedido: `p${n}`, huella: `h${n}`, empezo });
  const queda = async (n, creado, empezo, termino) => plano(await o.confirmar({ ...base, llave: K(n), id: uid(700 + n), huella: `h${n}`, creado, empezo, termino, cambiado: false }));
  await llega(1, 1000); await llega(2, 1100);
  await queda(1, "2027-01-01T00:00:02+00:00", 1000, 2000);
  let x = await queda(2, "2027-01-01T00:00:01+00:00", 1100, 2100); assert.deepEqual([x.diferencias, x.notas], [[], ["cruzado"]]);
  await llega(3, 5000); await queda(3, "2027-01-01T00:00:05+00:00", 5000, 5100); await llega(4, 6000);
  x = await queda(4, "2027-01-01T00:00:04+00:00", 6000, 6100); assert.deepEqual(x.diferencias.map((d) => d.que), ["orden"]);
  await llega(5, 7000); x = await queda(5, "2027-01-01T00:00:05+00:00", 7000, 7100); assert.ok(x.notas.includes("misma_hora"));
});

test("the same key again: one number; the same key with other words: refused in both", async () => {
  await empezar(); const uno = await di(ANA, "una vez", 1), dos = await di(ANA, "una vez", 1);
  assert.equal(dos.message.id, uno.message.id); assert.equal((await ver()).filas.length, 2); assert.equal(cuentas().repetidos, 1);
  assert.notEqual((await di(ANA, "otra cosa", 1)).status, 200);
  assert.equal((await ver()).filas.length, 2); assert.deepEqual(diferencias(), []); assert.equal(cuentas().rechazados, 1);
  // The key of one person says nothing about the other.
  assert.equal((await di(BETO, "una vez", 1)).status, 200); assert.equal((await ver()).filas.length, 3);
});

for (const metodo of ["recibir", "confirmar"]) for (const corte of ["antes", "despues"]) test(`cut in ${metodo}, ${corte}: the person notices nothing, and the next reading puts it right`, async () => {
  await empezar(); cortes = { [metodo]: corte };
  const r = await di(ANA, "con corte", 1); assert.equal(r.status, 200); assert.equal(await count("select count(*) n from direct_messages where body='con corte'"), 1);
  cortes = {}; await thread(ANA, C1, false);
  const { filas } = await ver(); assert.equal(filas.filter((f) => f.id === r.message.id).length, 1); assert.ok(filas.every((f) => f.id));
  const antes = diferencias().length; await thread(BETO, C1, false); assert.equal(diferencias().length, antes, "said once");
});

test("cut while opening, or D1 down: the message goes out, and the next one opens the object", async () => {
  encender();
  for (const corte of ["antes", "despues"]) { cortes = { abrir: corte }; assert.equal((await di(ANA, `corte ${corte}`)).status, 200); await de(C1).borrar(); }
  cortes = {}; const d1 = globalThis.__d1; globalThis.__d1 = { prepare() { throw new Error("down"); } };
  assert.equal((await di(ANA, "sin D1")).status, 200); globalThis.__d1 = d1;
  await di(ANA, "ya", 5); assert.equal((await ver()).filas.length, 1); assert.deepEqual(diferencias(), []);
});

test("the answer of the database is lost: the retry has the same number", async () => {
  await empezar(); const db = globalThis.__db;
  globalThis.__db = { ...db, rpc: async (n, a) => { const r = await db.rpc(n, a); return n === "send_direct_message_once" ? { data: null, error: { message: "fetch failed", code: "" } } : r; } };
  assert.equal((await di(ANA, "perdida", 1)).status, 500); globalThis.__db = db;
  assert.equal((await ver()).filas[1].id, null); assert.equal(cuentas().en_duda, 1);
  const r = await di(ANA, "perdida", 1), { filas } = await ver();
  assert.equal(filas.length, 2); assert.equal(filas[1].id, r.message.id); assert.deepEqual(diferencias(), []);
});

test("the object is restarted in the middle: what it kept is still there", async () => {
  await empezar(); await di(ANA, "antes", 1); await de(C1).morir().catch(() => {}); await di(ANA, "después", 2);
  assert.deepEqual((await ver()).filas.map((f) => f.n), [1, 2, 3]); await thread(BETO, C1, false); assert.deepEqual(diferencias(), []);
});

test("off and on again, also with sends on their way: what was sent meanwhile is no difference", async () => {
  await empezar(); await di(ANA, "encendido", 1); const antes = await ronda();
  const enCurso = di(ANA, "en curso", 2); alcance("off"); assert.equal((await enCurso).status, 200);
  llamadas = []; await di(BETO, "en pausa", 3); await thread(BETO, C1, false); assert.deepEqual(llamadas, []);
  alcance("all"); await di(ANA, "de vuelta", 4); assert.ok(await ronda() > antes); assert.equal((await ver()).filas.length, 1);
  await thread(ANA, C1, false); assert.deepEqual(diferencias(), []);
  // One conversation alone, the same.
  const r = await ronda(); for (const m of ["off", "shadow"]) globalThis.__d1.sql.prepare("update message_objects set mode=? where conversation_id=?").run(m, C1);
  await di(ANA, "otra vez", 5); assert.ok(await ronda() > r); assert.equal((await ver()).filas.length, 1);
});

test("edited, deleted, hidden, with a file: read by both, no difference", async () => {
  await empezar(); const a = await di(ANA, "con error", 1), b = await di(ANA, "se borra", 2), c = await di(BETO, "se oculta", 3);
  await many(`select send_direct_message_atomic('${C1}','${ANA}','','[{"path":"${C1}/${ANA}/x.png","name":"x.png","type":"image/png","size":10}]')`);
  assert.equal((await mensaje(ANA, "PATCH", { messageId: a.message.id, body: "corregido" })).status, 200);
  assert.equal((await mensaje(ANA, "DELETE", { messageId: b.message.id, scope: "everyone" })).status, 200);
  assert.equal((await mensaje(ANA, "DELETE", { messageId: c.message.id, scope: "me" })).status, 200);
  const { filas } = await ver(); assert.deepEqual(filas.map((f) => [f.borrado, f.ocultos]), [[0, ""], [0, ""], [1, ""], [0, ANA]]); assert.equal(filas[2].huella, "");
  await thread(ANA, C1, false); await thread(BETO, C1, false);
  // The file was sent around the site, on purpose: it is the only thing said, and once.
  assert.deepEqual(diferencias(), ["falta"]);
});

test("each kind of difference is seen, said once, and put right", async () => {
  await empezar(); const ids = []; for (let n = 1; n <= 3; n++) ids.push((await di(ANA, `m${n}`, n)).message.id);
  const o = de(C1);
  await o.romper(`update mensajes set huella = 'x' where id = '${ids[0]}'`); await o.romper(`update mensajes set borrado = 1 where id = '${ids[1]}'`); await o.romper(`delete from mensajes where id = '${ids[2]}'`);
  await o.romper(`insert into mensajes(persona, llave, pedido, huella, empezo, id, creado, cambio) select persona, 'z', '', 'z', 0, '${uid(999)}', creado, 0 from mensajes where id = '${ids[0]}'`);
  await thread(BETO, C1, false); assert.deepEqual(diferencias().sort(), ["borrado", "contenido", "falta", "sobra"]);
  await thread(BETO, C1, false); assert.equal(diferencias().length, 4);
});

test("a voice note counts by its length and its words, never by where it is kept", () => {
  const h = (x) => sitio.huella(C1, x), f = (path) => [{ path, name: "a.png", type: "image/png", size: 3 }];
  assert.equal(h({ body: " x ", files: f("1") }), h({ body: "x", files: f("2") })); assert.notEqual(h({ body: "", voiceMs: 1000 }), h({ body: "", voiceMs: 2000 }));
});

test("blocked: neither writes, in both places, and only whoever blocked takes it away", async () => {
  await empezar(); assert.equal((await call(ANA, "block", "POST", { body: { profileId: BETO } })).status, 200);
  assert.deepEqual([(await ver()).datos.estado, (await ver()).datos.bloqueo], ["blocked", ANA]);
  for (const quien of [ANA, BETO]) assert.notEqual((await di(quien, "bloqueado")).status, 200);
  assert.equal((await ver()).filas.length, 1); assert.deepEqual(diferencias(), []);
  const r = await ronda(); assert.deepEqual(plano(await de(C1).desbloquear({ ronda: r, persona: BETO })), { no: "persona" });
  assert.deepEqual(plano(await de(C1).recibir({ ronda: r, persona: BETO, llave: K(1), pedido: "p", huella: "h", empezo: 1 })).no, "cerrada");
  assert.equal((await call(ANA, "block", "DELETE", { query: `?profileId=${BETO}`, body: { profileId: BETO } })).status, 200);
  assert.equal((await ver()).datos.estado, "open"); assert.equal((await di(BETO, "de nuevo", 2)).status, 200); assert.deepEqual(diferencias(), []);
});

test("another account cannot: every entry of the object", async () => {
  await empezar(); const { message } = await di(ANA, "de Ana", 1), r = await ronda(), o = de(C1), antes = await ver();
  const x = { ronda: r, persona: CARLA, id: message.id, llave: K(1), pedido: "p", huella: "h", empezo: 1, termino: 2, creado: "2027-01-01", cambiado: false, estado: "open", bloqueo: null, leido: Date.now() + 1e6, mensajes: [] };
  for (const m of ["recibir", "confirmar", "editar", "eliminar", "ocultar", "bloquear", "desbloquear", "puede", "comparar"]) for (const persona of [CARLA, "", undefined]) assert.equal(plano(await o[m]({ ...x, persona })).no, "persona", m);
  await o.rechazar({ ...x }); assert.deepEqual(await ver(), antes);
  // The other of the two reads, but does not change what is not theirs.
  for (const m of ["editar", "eliminar"]) assert.equal(plano(await o[m]({ ...x, persona: BETO })).no, "persona", m);
  // Opened again with other people: it changes nothing. Another conversation, or the same person twice: refused.
  await o.abrir({ conversacion: C1, ronda: r, partes: [CARLA, BETO], estado: "open", bloqueo: null }); assert.deepEqual(await ver(), antes);
  await assert.rejects(o.abrir({ conversacion: C2, ronda: r + 1, partes: [CARLA, BETO], estado: "open", bloqueo: null }));
  await assert.rejects(o.abrir({ conversacion: C1, ronda: r + 1, partes: [ANA, ANA], estado: "open", bloqueo: null }));
  // No entry gives back what the object keeps.
  for (const m of ["recibir", "editar", "puede", "comparar"]) assert.ok(!JSON.stringify(plano(await o[m]({ ...x, persona: ANA })) ?? null).includes(antes.filas[1].huella), m);
});

test("another account cannot: every route, and a closed account neither", async () => {
  await empezar(); const { message } = await di(ANA, "de Ana", 1), antes = await ver(); llamadas = [];
  for (const quien of [CARLA, null]) {
    for (const r of [await di(quien, "x", 2), await thread(quien, C1, false), await mensaje(quien, "PATCH", { messageId: message.id, body: "x" }), await mensaje(quien, "DELETE", { messageId: message.id, scope: "me" }), await mensaje(quien, "DELETE", { messageId: message.id, scope: "everyone" }),
      await call(quien, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "spam" } }), await call(quien, "chat", "PATCH", { body: { conversationId: C1, action: "unblock" } })]) assert.ok(r.status >= 400, JSON.stringify(r));
  }
  for (const r of [await mensaje(BETO, "PATCH", { messageId: message.id, body: "x" }), await mensaje(BETO, "DELETE", { messageId: message.id, scope: "everyone" })]) assert.ok(r.status >= 400);
  await many(`update profiles set is_disabled=true where id='${BETO}'`);
  assert.ok((await di(BETO, "cerrada", 3)).status >= 400); assert.ok((await thread(BETO, C1, false)).status >= 400);
  assert.deepEqual(llamadas, []); assert.deepEqual(await ver(), antes);
});

test("an account that is deleted: its objects and its rows go, those of others stay, also with the shadow off", async () => {
  await empezar(); await di(ANA, "x", 1, C2); globalThis.__d1.sql.exec(`insert into message_shadow_differences(at,conversation_id,what) values(1,'${C1}','falta'),(1,'${C2}','falta')`);
  delete process.env.MENSAJES_DO; await sitio.olvidarMensajes(BETO);
  assert.equal(await ver(C1), null); assert.equal(await de(C1).tablas(), 0); assert.equal((await ver(C2)).filas.length, 1);
  for (const t of ["message_objects", "message_shadow_differences"]) assert.deepEqual(sql(`select conversation_id c from ${t}`), [{ c: C2 }]);
  cortes = { borrar: "antes" }; await assert.rejects(sitio.olvidarMensajes(CARLA)); assert.equal(sql("select 1 from message_objects").length, 1, "tried again later");
  cortes = {}; await sitio.olvidarMensajes(CARLA); assert.equal(await ver(C2), null);
  globalThis.__d1.sql.exec("drop table message_objects"); await sitio.olvidarMensajes(ANA);
});

test("a week later the object is empty; an active one keeps only the week", async () => {
  await empezar(); await di(ANA, "x", 1); await de(C1).romper(`update mensajes set cambio = 1 where n = 1`);
  await de(C1).pasar(0); assert.deepEqual((await ver()).filas.map((f) => f.n), [2]); assert.ok((await ver()).alarma > Date.now());
  await de(C1).pasar(8 * 86_400_000); assert.equal(await ver(), null); assert.equal(await de(C1).tablas(), 0);
});

test("the card of a job application, which does not go through the usual door, is followed too", async () => {
  await empezar(); const db = client("admin"), seguir = sitio.seguirEnvio(db, { conversationId: C1, senderId: ANA, body: "Postulación" });
  const { data, error } = await db.rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: ANA, p_body: "Postulación" });
  seguir({ message: data[0], error }); await Promise.all(globalThis.__later);
  assert.equal((await ver()).filas[1].id, data[0].id); assert.deepEqual(diferencias(), []);
  const ruta = read("src/app/api/jobs/applications/route.ts"); assert.ok(ruta.indexOf("seguirEnvio(db") < ruta.indexOf('rpc("send_direct_message_atomic"') && ruta.includes("seguir?.("));
  assert.equal((read("src/lib/account-deletion/process.ts").match(/await olvidarMensajes\(/g) ?? []).length, 2);
});

test("the deploy: without its Worker nothing is bound; with it, the three files, also beside other objects", () => {
  const dir = mkdtempSync(join(tmpdir(), "mensajes-")), correr = (f, worker) => execFileSync("node", ["scripts/cloudflare/messages-binding.mjs", f], { env: { PATH: process.env.PATH, ...(worker ? { MENSAJES_WORKER: worker } : {}) }, stdio: ["ignore", "pipe", "pipe"] });
  for (const n of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) {
    const f = join(dir, n); copyFileSync(n, f); correr(f); assert.equal(read(f), read(n));
    assert.throws(() => correr(f, "otro-worker")); correr(f, "contratacr-mensajes"); const t = read(f);
    assert.ok(t.includes('"MENSAJES_DO": "1"') && t.includes('"script_name":"contratacr-mensajes"')); assert.throws(() => correr(f, "contratacr-mensajes"));
  }
  const f = join(dir, "x.jsonc"); writeFileSync(f, '{ "durable_objects": {"bindings":[{"name":"PUSH_COLA"}]},\n "vars": {} }'); correr(f, "contratacr-mensajes-preview");
  assert.equal(read(f).match(/"durable_objects"/g).length, 1); assert.ok(read(f).includes("PUSH_COLA"));
});
