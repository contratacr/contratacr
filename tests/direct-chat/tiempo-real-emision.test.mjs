// Who tells whom (docs/infra/tiempo-real-do.md): the real chat and notices routes with an invented database and object.
// Contracts: only the two people of a conversation are told, somebody who is not in it moves nothing, reading twice tells once
// (no loop), read receipts respect the preference, and with the areas off the queries are the same and nothing is told.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

// TIEMPO_REAL_ROOT points at another copy of the sources, to compare the queries with an earlier version.
const ROOT = process.env.TIEMPO_REAL_ROOT || new URL("../..", import.meta.url).pathname, SITE = "https://sitio.test";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://p.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "s".repeat(40) });
const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p));
const nothing = ["sendNotificationPush", "drainPushOutbox", "invitarAResenaAhora", "recordServerInteraction", "borrarNotasDeVoz", "hostDelProyecto", "contactAvailability", "copiedAvailability", "requestArrivesInMessages", "onlyBlocked", "writesFromTheWeb", "projectForProfessional", "FRESH_PUSH_DAYS"].map((n) => `export const ${n} = async () => null;`).join("");
const fakes = {
  "^@opennextjs/cloudflare$": "export const getCloudflareContext = () => ({ env: globalThis.__env, ctx: { waitUntil: (p) => globalThis.__luego.push(p) } });",
  "^server-only$": "", "^react$": "export const cache = (fn) => fn;",
  "^@/lib/supabase/server$": "export const createClient = async () => globalThis.__db;",
  "^@/lib/supabase/admin$": "export const createAdminClient = () => globalThis.__db;",
  "^@/lib/supabase/get-user$": "export const safeGetUser = async () => globalThis.__persona;export const knownPerson=safeGetUser;",
  "^@/lib/session/gateway$": "export const livePerson = async () => globalThis.__persona; export const readingPerson = livePerson; export const liveSession = async () => null; export const liveSessionOf = liveSession;export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;",
  "^@/lib/auth/admin$": "export const getApiAdmin = async () => (globalThis.__admin ? globalThis.__persona : null);",
  "^@/lib/moderation/admin$": "export const getSupportAdmin = async () => (globalThis.__admin ? { ...globalThis.__persona, fullName: 'Equipo' } : null);",
  "^@/lib/support-notify$": "export const notifyUserOfReply = async () => { await globalThis.__correo?.(); };",
  "^@/lib/rate-limit$": "export const enforceRateLimit = async () => null;",
  "^@/lib/verification/documents$": "export const hasVerificationDocuments = async () => false;",
  "^@/lib/moderation/files$": "export const quarantinedPaths = async () => new Set();",
  "outside-app-notify$": "export const usersWithFreshPush = async () => new Set(); export const notifyRecipientOutsideApp = async () => {};",
  "^@/lib/push/cola-(enlace|reglas)$": "export const enlaceDePush = async () => null, envioDirecto = () => null, EN_OBJETO = 'en_objeto', CADUCA_MS = 0;",
  "^@/lib/(push/.*|notifications/invitar-ahora|analytics/server-interactions|direct-chat/voz-r2|direct-chat/availability|projects/project-access-server)$": nothing,
};
const { outputFiles } = await build({
  stdin: { resolveDir: ROOT, loader: "ts", contents: `export * as chat from "@/app/api/direct-chat/route"; export * as mensaje from "@/app/api/direct-chat/mensaje/route"; export * as avisos from "@/app/api/notifications/route"; export * as bloqueo from "@/app/api/block/route"; export * as aclaracion from "@/app/api/admin/categories/clarification/route"; export * as soporte from "@/app/api/admin/support/route"; export * as correo from "@/lib/email/outbox"; export { conAvisos } from "@/lib/realtime/observar"; export { RECIBOS } from "@/lib/realtime/avisar-escritura";` },
  bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error", external: ["next/server", "sharp"],
  plugins: [{ name: "app", setup(b) {
    for (const [name, code] of Object.entries(fakes)) { b.onResolve({ filter: new RegExp(name) }, () => ({ path: name, namespace: "fake" })); void code; }
    b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({ contents: fakes[path] }));
    b.onResolve({ filter: /^@\// }, ({ path }) => ({ path: file(join(ROOT, "src", path.slice(2))) }));
  } }],
});
const box = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(box, box.exports, createRequire(import.meta.url));
const app = box.exports;

const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const ANA = id(1), BETO = id(2), CARLA = id(3), HILO = id(100), MENSAJE = id(200);
let dichos, consultas, conversacion, mensajes, confirma;
/** A query builder that writes down what it was asked and answers by table. */
function tabla(nombre) {
  const pasos = [];
  const respuesta = () => {
    consultas.push(`${nombre} ${pasos.join(".")}`);
    if (nombre === "direct_conversations") return pasos.includes("maybeSingle") || pasos.includes("single") ? conversacion : [conversacion];
    if (nombre === "direct_messages") {
      if (pasos[0] === "update") return pasos.includes("select") ? mensajes.filter((m) => !m.delivered_at).map((m) => ({ conversation_id: HILO, sender_id: m.sender_id })) : null;
      return pasos.includes("maybeSingle") ? mensajes[0] : mensajes;
    }
    if (nombre === "profiles") return [ANA, BETO].map((p) => ({ id: p, full_name: "x", confirmaciones_de_lectura: confirma }));
    return pasos.includes("maybeSingle") ? null : [];
  };
  const q = new Proxy({}, { get: (_, paso) => (paso === "then" ? (si, no) => Promise.resolve({ data: respuesta(), error: null, count: 5 }).then(si, no) : (...a) => { pasos.push(paso); void a; return q; }) });
  return q;
}
beforeEach(() => {
  dichos = []; consultas = []; confirma = true; globalThis.__luego = [];
  Object.assign(process.env, { TIEMPO_REAL_AVISOS: "1", TIEMPO_REAL_CHAT: "1" });
  conversacion = { id: HILO, client_id: ANA, professional_id: id(50), professional_profile_id: BETO, status: "open", client_unread_count: 0, professional_unread_count: 1 };
  mensajes = [{ id: MENSAJE, conversation_id: HILO, sender_id: ANA, body: "texto privado", created_at: new Date().toISOString(), read_at: null, delivered_at: null, deleted_at: null }];
  globalThis.__env = { TIEMPO_REAL: { idFromName: (n) => n, get: (persona) => ({ avisar: async (senales) => { for (const s of senales) dichos.push([persona, s.tema, s.que]); assert.ok(!JSON.stringify(senales).includes("privado")); }, cerrar: async () => {} }) } };
  globalThis.__db = { from: tabla, rpc: async (nombre) => { consultas.push(`rpc ${nombre}`); return { data: [mensajes[0]], error: null }; } };
});
async function pedir(quien, ruta, metodo, { cuerpo, consulta = "" } = {}) {
  globalThis.__persona = quien && { id: quien, email: null };
  const r = await app[ruta][metodo](new Request(`${SITE}/api/x${consulta}`, { method: metodo, headers: { origin: SITE, "content-type": "application/json" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) }));
  for (let i = 0; i < 5; i++) { await new Promise((s) => setTimeout(s, 2)); await Promise.all(globalThis.__luego); }
  return r.status;
}
const a = (persona) => dichos.filter(([p]) => p === persona).map(([, tema, que]) => `${tema}:${que}`).sort();

test("a message tells the other person, and the sender's own list", async () => {
  assert.equal(await pedir(ANA, "chat", "POST", { cuerpo: { conversationId: HILO, message: "texto privado" } }), 200);
  assert.deepEqual(a(BETO), ["avisos:nuevo", "chat:mensaje"]); assert.deepEqual(a(ANA), ["chat:bandeja"]);
  assert.ok(dichos.every(([p]) => p === ANA || p === BETO));
});
test("somebody who is not in the conversation cannot read it, write in it nor make it tell anything", async () => {
  for (const quien of [CARLA, null]) {
    const intentos = [
      ["chat", "GET", { consulta: `?id=${HILO}` }], ["chat", "POST", { cuerpo: { conversationId: HILO, message: "hola" } }], ["chat", "POST", { cuerpo: { conversationId: HILO, openConversation: true } }],
      ["chat", "PATCH", { cuerpo: { conversationId: HILO, read: true } }], ["chat", "PATCH", { cuerpo: { conversationId: HILO, action: "unblock" } }], ["chat", "PATCH", { cuerpo: { conversationId: HILO, action: "block_and_report", reason: "abuso" } }],
      ["chat", "DELETE", { cuerpo: { conversationId: HILO } }], ["mensaje", "PATCH", { cuerpo: { messageId: MENSAJE, body: "otro" } }], ["mensaje", "DELETE", { cuerpo: { messageId: MENSAJE, scope: "everyone" } }],
    ];
    for (const [ruta, metodo, o] of intentos) assert.ok((await pedir(quien, ruta, metodo, o)) >= 400, `${metodo} ${ruta}`);
  }
  assert.deepEqual(dichos, []);
});
test("opening the thread marks it read for the other person once; opening it again tells nothing", async () => {
  await pedir(BETO, "chat", "GET", { consulta: `?id=${HILO}` });
  assert.deepEqual(a(ANA), ["chat:visto"]); assert.deepEqual(a(BETO), ["avisos:cambio", "chat:bandeja"]);
  dichos = []; conversacion.professional_unread_count = 0; Object.assign(mensajes[0], { read_at: "x", delivered_at: "x" });
  await pedir(BETO, "chat", "GET", { consulta: `?id=${HILO}` });
  await pedir(ANA, "chat", "GET", { consulta: `?id=${HILO}` });
  assert.deepEqual(dichos, []);
});
test("with read receipts off the other person learns that it arrived, not that it was read", async () => {
  confirma = false;
  await pedir(BETO, "chat", "GET", { consulta: `?id=${HILO}` });
  assert.deepEqual(a(ANA), ["chat:recibido"]);
});
test("the count and the list tell the sender that it arrived, once", async () => {
  await pedir(BETO, "chat", "GET", { consulta: "?conteo=1" }); assert.deepEqual(a(ANA), ["chat:recibido"]); assert.deepEqual(a(BETO), []);
  dichos = []; mensajes[0].delivered_at = "x";
  await pedir(BETO, "chat", "GET", { consulta: "?conteo=1" }); await pedir(BETO, "chat", "GET");
  assert.deepEqual(dichos, []);
});
test("editing and deleting tell the thread; archiving, reading and hiding are nobody else's business", async () => {
  await pedir(ANA, "mensaje", "PATCH", { cuerpo: { messageId: MENSAJE, body: "corregido" } });
  assert.ok(a(BETO).includes("chat:hilo")); dichos = [];
  await pedir(ANA, "mensaje", "DELETE", { cuerpo: { messageId: MENSAJE, scope: "everyone" } });
  assert.ok(a(BETO).includes("chat:hilo")); dichos = [];
  for (const cuerpo of [{ conversationId: HILO, status: "archived" }, { conversationId: HILO, read: true }]) assert.equal(await pedir(BETO, "chat", "PATCH", { cuerpo }), 200);
  await pedir(BETO, "chat", "DELETE", { cuerpo: { conversationId: HILO } });
  await pedir(BETO, "mensaje", "DELETE", { cuerpo: { messageId: MENSAJE, scope: "me" } });
  assert.deepEqual(a(ANA), []); assert.equal(a(BETO).filter((x) => x === "chat:bandeja").length, 4);
});
test("asking about a suggested service tells whoever suggested it, once, and only the team can ask", async (t) => {
  t.after(() => { globalThis.__admin = false; });
  let nuevas = 2; const cuerpo = { id: "servicio", question: "¿Qué incluye?", requestKey: id(300) }, de = globalThis.__db.from, buscadas = () => consultas.filter((c) => c.startsWith("service_suggestion_requests"));
  globalThis.__db.rpc = async () => ({ data: nuevas, error: null });
  globalThis.__db.from = (n) => (n === "service_suggestion_requests" ? { select: () => ({ eq: (_c, cual) => ({ not: async () => { consultas.push(`${n} ${cual}`); return { data: [{ profile_id: ANA }, { profile_id: BETO }], error: null }; } }) }) } : de(n));
  assert.equal(await pedir(CARLA, "aclaracion", "POST", { cuerpo }), 403); assert.deepEqual(dichos, []);
  globalThis.__admin = true; assert.equal(await pedir(CARLA, "aclaracion", "POST", { cuerpo }), 200);
  assert.deepEqual([a(ANA), a(BETO), a(CARLA)], [["avisos:nuevo"], ["avisos:nuevo"], []]); assert.deepEqual(buscadas(), ["service_suggestion_requests servicio"]);
  // The same request again asks nobody; and with the notices off, not even who they are is asked.
  dichos = []; nuevas = 0; assert.equal(await pedir(CARLA, "aclaracion", "POST", { cuerpo }), 200); assert.deepEqual(dichos, []);
  nuevas = 2; consultas = []; process.env.TIEMPO_REAL_AVISOS = "0"; assert.equal(await pedir(CARLA, "aclaracion", "POST", { cuerpo }), 200); assert.deepEqual([dichos, buscadas()], [[], []]);
});
test("an answer of support is heard at once by the owner of the case only, and asked again it is still one notice", async (t) => {
  t.after(() => { globalThis.__admin = false; delete globalThis.__correo; });
  const CASO = id(400), caso = { id: CASO, user_id: ANA, email: "a@ejemplo.test", name: "Ana", subject: "privado", topic: "otro", status: "open" };
  const cuerpo = { id: CASO, body: "respuesta privada", sendKey: id(401), user_id: BETO }, de = globalThis.__db.from, avisos = new Map();
  let falla = null, alCorreo = null;
  globalThis.__correo = async () => { await new Promise((s) => setTimeout(s, 10)); alCorreo = dichos.length; };
  globalThis.__db.from = (n) => (n === "support_tickets" ? { select: () => ({ eq: (_c, cual) => ({ single: async () => { consultas.push(n); return { data: cual === CASO ? caso : null, error: null }; } }) }) } : de(n));
  globalThis.__db.rpc = async (nombre, p) => {
    consultas.push(`rpc ${nombre}`); if (falla) return { data: null, error: falla };
    const replayed = avisos.has(p.p_send_key); if (!replayed) avisos.set(p.p_send_key, caso.user_id);
    return { data: { replayed, message: { id: id(402) }, status: "in_progress" }, error: null };
  };
  const contestar = (quien, o = {}) => pedir(quien, "soporte", "POST", { cuerpo: { ...cuerpo, ...o } });
  // Whoever is not of the team, the owner of the case included, moves nothing.
  for (const quien of [ANA, BETO, null]) assert.equal(await contestar(quien), 403);
  assert.deepEqual([dichos, avisos.size], [[], 0]);
  globalThis.__admin = true;
  // The person comes from the case, never from what was sent; and it does not wait for the e-mail.
  assert.equal(await contestar(CARLA), 200); assert.deepEqual(dichos, [[ANA, "avisos", "nuevo"]]); assert.equal(alCorreo, 1);
  dichos = []; assert.equal(await contestar(CARLA), 200); assert.deepEqual([dichos, avisos.size], [[[ANA, "avisos", "nuevo"]], 1]);
  // Not saved, or a case that does not exist: nobody is told.
  dichos = []; falla = { code: "XX000", message: "down" }; assert.equal(await contestar(CARLA), 500); falla = null;
  assert.equal(await contestar(CARLA, { id: id(499) }), 404); assert.deepEqual(dichos, []);
  // Somebody without an account has nobody to tell.
  caso.user_id = null; assert.equal(await contestar(CARLA, { sendKey: id(403) }), 200); assert.deepEqual(dichos, []); caso.user_id = ANA;
  // On and off ask the database the same; off, the object is not touched; broken, the answer is the same.
  consultas = []; await contestar(CARLA, { sendKey: id(404) }); const encendido = consultas;
  dichos = []; consultas = []; delete process.env.TIEMPO_REAL_AVISOS; const env = globalThis.__env;
  globalThis.__env = { get TIEMPO_REAL() { throw new Error("touched"); } };
  assert.equal(await contestar(CARLA, { sendKey: id(405) }), 200); assert.deepEqual([dichos, consultas], [[], encendido]);
  t.mock.method(console, "error", () => {}); process.env.TIEMPO_REAL_AVISOS = "1";
  globalThis.__env = { TIEMPO_REAL: { idFromName: (n) => n, get: () => ({ avisar: async () => { throw new Error("down"); } }) } };
  assert.equal(await contestar(CARLA, { sendKey: id(406) }), 200); globalThis.__env = env;
});
test("reading or deleting notices tells only their owner", async () => {
  await pedir(ANA, "avisos", "PATCH", { cuerpo: { todas: true } }); await pedir(ANA, "avisos", "DELETE", { cuerpo: { todas: true } });
  assert.deepEqual(dichos, [[ANA, "avisos", "cambio"], [ANA, "avisos", "cambio"]]);
});
test("off: the same queries as before this change, and the object is never touched", async () => {
  const recorrido = async () => {
    consultas = []; conversacion.professional_unread_count = 1; Object.assign(mensajes[0], { read_at: null, delivered_at: null, sender_id: ANA });
    for (const [quien, ruta, metodo, o] of [[BETO, "chat", "GET", { consulta: "?conteo=1" }], [BETO, "chat", "GET", {}], [BETO, "chat", "GET", { consulta: `?id=${HILO}` }], [ANA, "chat", "POST", { cuerpo: { conversationId: HILO, message: "hola" } }], [ANA, "mensaje", "PATCH", { cuerpo: { messageId: MENSAJE, body: "corregido" } }], [ANA, "avisos", "PATCH", { cuerpo: { todas: true } }], [BETO, "bloqueo", "POST", { cuerpo: { profileId: ANA } }]]) await pedir(quien, ruta, metodo, o);
    return consultas;
  };
  delete process.env.TIEMPO_REAL_AVISOS; process.env.TIEMPO_REAL_CHAT = "0";
  globalThis.__env = { get TIEMPO_REAL() { throw new Error("touched"); } };
  const apagado = await recorrido();
  assert.deepEqual(dichos, []);
  if (process.env.TIEMPO_REAL_ROOT !== undefined) console.log(`QUERIES ${JSON.stringify([...apagado].sort())}`);
  assert.ok(apagado.includes("direct_messages update.in.neq.is"), "delivered, as always: without asking for the rows");
  process.env.TIEMPO_REAL_CHAT = process.env.TIEMPO_REAL_AVISOS = "1"; globalThis.__env = {};
  const encendido = await recorrido();
  assert.deepEqual(encendido.map((c) => c.replace("update.in.neq.is.select", "update.in.neq.is")).sort(), [...apagado].sort(), "on, only that one asks for more");
});
test("without the object, or with it broken, the routes answer the same", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const env of [{}, { TIEMPO_REAL: { idFromName: (n) => n, get: () => ({ avisar: async () => { throw new Error("down"); } }) } }]) {
    globalThis.__env = env;
    assert.equal(await pedir(ANA, "chat", "POST", { cuerpo: { conversationId: HILO, message: "hola" } }), 200);
  }
});
test("deploy: the three Workers are bound next to the other objects, and without the variable nothing changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "tiempo-real-")), env = { PATH: process.env.PATH };
  const correr = (guion, f, extra = {}) => execFileSync(process.execPath, [join(ROOT, "scripts/cloudflare", guion), f], { env: { ...env, ...extra }, stdio: "pipe" });
  const leer = (f) => JSON.parse(readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, ""));
  try {
    for (const nombre of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) {
      const f = join(dir, nombre), original = join(ROOT, nombre); copyFileSync(original, f);
      correr("realtime-binding.mjs", f, { TIEMPO_REAL_CHAT: "1" }); assert.equal(readFileSync(f, "utf8"), readFileSync(original, "utf8"));
      assert.ok(!readFileSync(original, "utf8").includes("TIEMPO_REAL"));
      correr("rate-limit-binding.mjs", f, { RATE_LIMIT_DO_WORKER: "contratacr-limites-preview" });
      correr("realtime-binding.mjs", f, { TIEMPO_REAL_WORKER: "contratacr-tiempo-real-preview", TIEMPO_REAL_AVISOS: "1" });
      const w = leer(f);
      assert.deepEqual(w.durable_objects.bindings.map((b) => b.name).sort(), ["LIMITES", "TIEMPO_REAL"]);
      assert.deepEqual([w.vars.TIEMPO_REAL_AVISOS, w.vars.TIEMPO_REAL_CHAT], ["1", "0"]); assert.equal(w.migrations, undefined);
      assert.throws(() => correr("realtime-binding.mjs", f, { TIEMPO_REAL_WORKER: "contratacr-tiempo-real-preview" }), "never twice");
    }
    assert.throws(() => correr("realtime-binding.mjs", join(dir, "wrangler.jsonc"), { TIEMPO_REAL_WORKER: "otro" }));
  } finally { rmSync(dir, { recursive: true }); }
});

/** Waits for what was left for after the answer. */
async function despues() { for (let i = 0; i < 5; i++) { await new Promise((s) => setTimeout(s, 2)); await Promise.all(globalThis.__luego); } }

test("the reminder of verification tells its owner, and only when it was sent", async () => {
  const antes = globalThis.fetch; process.env.BREVO_API_KEY = "inventada";
  try {
    const enviar = async (estado, purpose = "verification", user_id = ANA) => {
      dichos = [];
      globalThis.fetch = async () => Response.json(estado === 201 ? { messageId: "m" } : { code: "x" }, { status: estado });
      globalThis.__db = { from: tabla, rpc: async (nombre) => ({ data: nombre === "claim_email_delivery" ? { id: id(300), status: "sending", attempts: 1, purpose, user_id, recipient: "a@b.cr", subject: "s", event_key: "k", payload: {}, attempt_token: id(301), campaign: null } : true, error: null }) };
      await app.correo.processEmailDelivery(id(300)); await despues();
    };
    await enviar(201);
    assert.deepEqual(a(ANA), ["avisos:nuevo"]); assert.equal(dichos.length, 1, "nobody else is told");
    for (const [estado, purpose, quien] of [[400, "verification", ANA], [500, "verification", ANA], [201, "support", ANA], [201, "verification", null]]) { await enviar(estado, purpose, quien); assert.deepEqual(dichos, [], `${estado} ${purpose}`); }
    process.env.TIEMPO_REAL_AVISOS = "0"; await enviar(201); assert.deepEqual(dichos, []);
  } finally { globalThis.fetch = antes; delete process.env.BREVO_API_KEY; }
});

test("the notices of Pro that SQL writes: whoever has a new receipt is told, and nobody else", async () => {
  const URL_RPC = "https://p.supabase.co/rest/v1/rpc/", pedidos = [];
  let recibos = [], falla = false, cuantos = { created: 1 };
  const base = async (input, init) => {
    const url = String(input); pedidos.push({ url, init });
    if (url.startsWith(URL_RPC)) return Response.json(cuantos, { status: falla ? 409 : 200 });
    // As the database: only the ones written from that moment on.
    const desde = new URL(url).searchParams.get("created_at").replace("gte.", "");
    return Response.json(recibos.filter((r) => r.created_at >= desde));
  };
  const llamar = async (funcion) => { dichos = []; pedidos.length = 0; await app.conAvisos(base)(URL_RPC + funcion, { method: "POST", body: "{}" }); await despues(); };
  const nuevo = (recipient_id, hace = 0) => ({ recipient_id, created_at: new Date(Date.now() - hace).toISOString() });
  recibos = [nuevo(BETO), nuevo(CARLA, 3_600_000)];
  await llamar("pro_appointment_mutate");
  assert.deepEqual(a(BETO), ["avisos:nuevo"]); assert.equal(dichos.length, 1, "an earlier notice is not told again, nor a third account");
  assert.ok(pedidos[1].url.startsWith("https://p.supabase.co/rest/v1/pro_appointment_notice_receipts?select=recipient_id&created_at=gte."));
  assert.equal(pedidos[1].init.headers.apikey, process.env.SUPABASE_SERVICE_ROLE_KEY);
  for (const [funcion, recibosDe] of Object.entries(app.RECIBOS)) { await llamar(funcion); assert.ok(pedidos[1].url.includes(`/${recibosDe}?`), funcion); }
  recibos = [nuevo(CARLA, 3_600_000)]; await llamar("pro_appointment_reschedule_mutate"); assert.deepEqual(dichos, [], "nothing new, nobody is told");
  recibos = [nuevo(BETO)]; await llamar("pro_appointment_detail"); assert.equal(pedidos.length, 1); assert.deepEqual(dichos, []);
  // The ones that say how many: with none, not even the question.
  for (const [funcion, nada] of [["pro_client_installment_reminders_run", 0], ["pro_appointment_reminders_run", { created: 0 }], ["pro_appointment_reminders_run_except", { created: 0, invalidated: 2 }]]) { cuantos = nada; await llamar(funcion); assert.equal(pedidos.length, 1, funcion); assert.deepEqual(dichos, [], funcion); }
  cuantos = 2; await llamar("pro_client_installment_reminders_run"); assert.equal(pedidos.length, 2); assert.deepEqual(a(BETO), ["avisos:nuevo"]);
  cuantos = { created: 1 };
  falla = true; await llamar("pro_appointment_mutate"); assert.equal(pedidos.length, 1, "a write that did not work asks nothing"); falla = false;
  process.env.TIEMPO_REAL_AVISOS = "0"; assert.equal(app.conAvisos(base), base);
});

test("each function and each receipt of that list are in the migrations", () => {
  const sql = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
  for (const [funcion, recibos] of Object.entries(app.RECIBOS)) {
    assert.match(sql, new RegExp(`function (public\\.)?${funcion}\\s*\\(`, "i"), funcion);
    assert.match(sql, new RegExp(`create table if not exists public\\.${recibos}\\([\\s\\S]*?recipient_id[\\s\\S]*?created_at`, "i"), recibos);
  }
});
