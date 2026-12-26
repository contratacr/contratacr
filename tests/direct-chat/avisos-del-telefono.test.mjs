// What reaches the phone and where the tap lands: the same title, text and destination as the entry in Notificaciones.
// Nothing is sent: the payloads are built and the queue runs against an invented repository.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";
import { build } from "esbuild";

const ROOT = new URL("../..", import.meta.url).pathname;
process.env.PUSH_DELIVERY_ENABLED = "true";
const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p));
const { outputFiles } = await build({
  stdin: { resolveDir: ROOT, loader: "ts", contents: `
    export * from "@/lib/push/payload"; export * from "@/lib/push/destino-del-toque"; export { drainPushOutbox } from "@/lib/push/worker";
    export { notificationActionHref, NOTICES_IN_A_CARD } from "@/lib/notification-link"; export { localizedNotificationCopy } from "@/lib/localized-notification";
    export { uniqueNotifications } from "@/lib/notifications-cache";` },
  bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error",
  plugins: [{ name: "app", setup(b) {
    b.onResolve({ filter: /firebase-admin$|supabase\/admin$/ }, () => ({ path: "nothing", namespace: "fake" }));
    b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: "export const getFirebaseMessaging = () => { throw new Error('nothing is sent'); }; export const createAdminClient = getFirebaseMessaging;" }));
    b.onResolve({ filter: /^@\// }, ({ path }) => ({ path: file(join(ROOT, "src", path.slice(2))) }));
  } }],
});
const box = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(box, box.exports, createRequire(import.meta.url));
const app = box.exports;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const chat = { link: `/mensajes?conversation=${id(1)}`, conversation_id: id(1), actor_profile_id: id(2), sender_name: "TALLER EJEMPLO", sender_business: true };

test("each kind of notice opens its own item, from the phone and from the list", () => {
  const casos = [
    ["direct_message", chat, `/mensajes?conversation=${id(1)}`],
    ["direct_message", { link: `/es/mensajes?conversation=${id(1)}`, conversation_id: id(1), project_id: id(3) }, `/mensajes?conversation=${id(1)}`],
    ["direct_message", { conversation_id: id(1) }, `/mensajes?conversation=${id(1)}`],
    ["dir_message_received", { link: `/mis-mensajes?conversacion=${id(1)}` }, `/mis-mensajes?conversacion=${id(1)}`],
    ["new_project", { link: "/solicitudes", project_id: id(3) }, `/solicitudes/${id(3)}`],
    ["new_project", { link: "/es/proyectos", project_id: id(3) }, `/solicitudes/${id(3)}`],
    ["new_job", { link: `/empleos?job=${id(4)}`, job_id: id(4) }, `/empleos/${id(4)}`],
    ["new_job", { link: `/es/empleos?job=${id(4)}` }, `/empleos/${id(4)}`],
    ["project_cancelled", { link: "/dashboard/profesional?tab=sent_projects", project_id: id(3) }, `/dashboard/profesional?tab=sent_projects&project=${id(3)}`],
    ["project_cancelled", { link: "/dashboard/cliente?tab=projects", project_id: id(3) }, `/dashboard/profesional?tab=sent_projects&project=${id(3)}`],
    ["project_cancelled", { link: `/solicitudes/${id(3)}`, project_id: id(3) }, `/solicitudes/${id(3)}`],
    ["proposal_received", { link: "/solicitudes/pintar-casa-00000000", project_id: id(3) }, "/solicitudes/pintar-casa-00000000"],
    ["job_application", { link: `/es/empleos/mis-empleos?job=${id(4)}&postulante=${id(5)}` }, `/empleos/mis-empleos?job=${id(4)}&postulante=${id(5)}`],
    ["job_application_status", { link: `/es/empleos/${id(4)}/postular` }, `/empleos/${id(4)}/postular`],
    ["review_received", { link: "/profesionales/taller-ejemplo?tab=resenas#resenas" }, "/profesionales/taller-ejemplo?tab=resenas#resenas"],
    ["support_reply", { link: `/dashboard/cliente?tab=soporte&ticket=${id(6)}`, ticketId: id(6) }, `/dashboard/profesional?tab=soporte&ticket=${id(6)}`],
    ["admin_attention", { link: "/admin/reportes" }, "/admin/reportes"],
    ["followed_professional_activity", { link: `/promociones/${id(7)}` }, `/promociones/${id(7)}`],
  ];
  for (const [type, data, esperado] of casos) {
    assert.equal(app.notificationPushUrl(data, { type }), esperado, type);
    assert.equal(app.notificationActionHref({ type, data }), esperado, type);
    assert.equal(app.notificationPushUrl(data, { type, locale: "en" }), `/en${esperado}`, type);
  }
});

test("what is read in a card opens that card; what leads nowhere opens Notificaciones", () => {
  for (const type of app.NOTICES_IN_A_CARD) assert.equal(app.notificationPushUrl({ link: "/dashboard/profesional" }, { type, notificationId: id(9) }), `/notificaciones?aviso=${id(9)}`);
  for (const link of ["https://otro.test/x", "//otro.test/x", "/\\otro.test/x", "/dashboard/profesional?tab=notifications", undefined]) assert.equal(app.notificationPushUrl({ link }, { type: "cualquiera" }), "/notificaciones", String(link));
  assert.equal(app.notificationPushUrl(null), "/notificaciones");
});

test("a message says who wrote and what, in the language of the phone", () => {
  const copia = (message, locale, data = chat) => app.localizedNotificationCopy({ type: "direct_message", title: "Nuevo mensaje", message, data }, locale);
  assert.deepEqual(copia("Hola, ¿quién es?", "es"), { title: "Taller Ejemplo", message: "Hola, ¿quién es?" });
  assert.equal(copia("Hola", "es", { sender_name: "ana lucía ejemplo prueba" }).title, "Ana Ejemplo");
  assert.equal(copia("Hola", "es", {}).title, "Nuevo mensaje");
  for (const [es, en] of [["Foto", "Photo"], ["2 fotos", "2 photos"], ["Archivo", "File"], ["Nota de voz (0:23)", "Voice note (0:23)"]]) { assert.equal(copia(es, "es").message, es); assert.equal(copia(es, "en").message, en); }
  const negocio = app.localizedNotificationCopy({ type: "dir_message_received", title: "x", message: "¿Hay mesa?", data: { sender_name: "Ana", place_name: "Café Ejemplo", audience: "business" } }, "es");
  assert.deepEqual(negocio, { title: "Ana · Café Ejemplo", message: "¿Hay mesa?" });
});

test("the notices whose title in the list said another thing", () => {
  const copia = (n, locale = "es") => app.localizedNotificationCopy(n, locale);
  const caso = { type: "support_reply", title: "Caso de soporte cerrado", message: 'Soporte cerró su caso "Pago".', data: { ticket_subject: "Pago" } };
  assert.equal(copia(caso).title, "Caso de soporte cerrado");
  assert.equal(copia(caso, "en").title, "Support case closed");
  assert.equal(copia({ type: "project_cancelled", title: "El cliente cerró la solicitud", message: "x", data: { project_title: "Pintar" } }).title, "El cliente cerró la solicitud");
  assert.match(copia({ type: "support_reply", title: "Contanos más sobre tu servicio", message: 'Necesitamos una aclaración para revisar "Poda". Podés responder en este mismo caso.', data: { service_clarification: true } }).message, /revisar "Poda"\. Puede responder/);
});

test("the payload: photo of the sender, one group per conversation, nothing private", () => {
  const armar = (extra) => app.buildFcmMulticastPayload({ tokens: ["t"], title: "Taller Ejemplo", body: "Hola", type: "direct_message", notificationId: id(9), data: { ...chat, nota: "privada" }, ...extra });
  const con = armar({ imageUrl: "https://fotos.test/a.webp" }), sin = armar({ imageUrl: "/relativa.webp" });
  assert.equal(con.android.notification.imageUrl, "https://fotos.test/a.webp");
  assert.equal(con.android.notification.tag, id(9));
  assert.deepEqual(con.apns, { payload: { aps: { sound: "default", threadId: id(1), mutableContent: true } }, fcmOptions: { imageUrl: "https://fotos.test/a.webp" } });
  assert.deepEqual(con.data, { url: `/mensajes?conversation=${id(1)}`, notificationId: id(9) });
  assert.equal(sin.android.notification.imageUrl, undefined);
  assert.equal(sin.apns.fcmOptions, undefined);
  assert.doesNotMatch(JSON.stringify(con), /privada|sender_name/);
});

test("the queue: each phone in its language, and a chat already read does not ring", async () => {
  const correr = async (notice) => {
    const enviados = [], cierres = [];
    let trabajos = [{ id: id(20), notification_id: id(9), user_id: id(8), title: "TALLER EJEMPLO", body: "Foto", data: chat, attempts: 1, max_attempts: 5 }];
    await app.drainPushOutbox({ limit: 1, repository: {
      claim: async () => trabajos.splice(0, 1), activeFcmTokens: async () => [{ id: "a", token: "uno", locale: "en" }, { id: "b", token: "dos", locale: null }, { id: "c", token: "tres" }],
      deliveredTokenIds: async () => new Set(), deactivateTokens: async () => {}, finish: async (f) => { cierres.push(f); }, ...(notice ? { notice } : {}),
    }, sender: async (e) => { enviados.push(e); return e.tokens.map(() => ({ success: true, messageId: "m" })); } });
    return { enviados, cierres };
  };
  const { enviados, cierres } = await correr(async () => ({ type: "direct_message", read: false, photo: "https://fotos.test/a.webp" }));
  assert.deepEqual(enviados.map((e) => [e.locale, e.tokens, e.title, e.body, e.imageUrl]), [["es", ["dos", "tres"], "Taller Ejemplo", "Foto", "https://fotos.test/a.webp"], ["en", ["uno"], "Taller Ejemplo", "Photo", "https://fotos.test/a.webp"]]);
  assert.deepEqual(cierres[0].deliveries.map((d) => d.token_id), ["b", "c", "a"]);
  const leido = await correr(async () => ({ type: "direct_message", read: true, photo: null }));
  assert.deepEqual([leido.enviados.length, leido.cierres[0].outcome], [0, "suppressed"]);
  // It could not be read, or an older repository: the stored text goes out.
  for (const notice of [undefined, async () => { throw new Error("x"); }]) assert.equal((await correr(notice)).enviados[0].title, "TALLER EJEMPLO");
});

test("the tap: once, also after a cold start or signing in", () => {
  const datos = new Map(), almacen = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v), removeItem: (k) => datos.delete(k) };
  assert.equal(app.normalizePushUrl("/en/mensajes?conversation=1"), "/mensajes?conversation=1");
  assert.equal(app.normalizePushUrl("/es"), "/");
  for (const mala of ["https://otro.test", "//otro.test", null]) assert.equal(app.normalizePushUrl(mala), null);
  // Android hands over the same tap again when it recreates the screen; iPhone repeats its number for every notice of a chat.
  assert.equal(app.numeroDelEnvio({ id: "0:1" }, "android"), "0:1");
  assert.equal(app.numeroDelEnvio({ id: "fijo" }, "ios"), null);
  assert.deepEqual([app.atenderToque(almacen, "0:1"), app.atenderToque(almacen, "0:1"), app.atenderToque(almacen, "0:2"), app.atenderToque(almacen, null)], [true, false, true, true]);

  const href = `/empleos/mis-empleos?job=${id(4)}`, inicio = { pathname: "/", search: "" }, destino = { pathname: "/en/empleos/mis-empleos", search: `?job=${id(4)}&postLogin=1` };
  app.guardarDestino(almacen, href, false, 1000);
  const p = app.destinoPendiente(almacen, 2000);
  assert.equal(app.pasoDelDestino(p, true, inicio), "abrir");
  assert.equal(app.pasoDelDestino(p, false, inicio), "abrir");
  assert.equal(app.pasoDelDestino({ ...p, abierto: true }, false, { pathname: "/login", search: "" }), "esperar");
  assert.equal(app.pasoDelDestino({ ...p, abierto: true }, true, inicio), "abrir");
  assert.equal(app.pasoDelDestino({ ...p, abierto: true }, true, destino), "olvidar");
  assert.equal(app.destinoPendiente(almacen, 1000 + 11 * 60_000), null);
  datos.set("ccr:pending-push-url", "/mensajes");
  assert.equal(app.destinoPendiente(almacen), null);
});

test("one row per conversation in the list, also with old rows", () => {
  const fila = (n, conversation_id) => ({ id: id(n), type: "direct_message", data: { conversation_id } });
  assert.deepEqual(app.uniqueNotifications([fila(1, "a"), fila(2, "a"), fila(3, "b"), { id: id(4), type: "new_job" }, { id: id(4), type: "new_job" }]).map((f) => f.id), [id(1), id(3), id(4)]);
});

test("what is built can be sent: the real sender takes the real payload, with the names of the provider", async (t) => {
  const { outputFiles: [salida] } = await build({
    stdin: { resolveDir: ROOT, loader: "ts", contents: `export { getFirebaseMessaging } from "@/lib/push/firebase-admin"; export { buildFcmMulticastPayload } from "@/lib/push/payload";` },
    bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error", plugins: [{ name: "app", setup(b) { b.onResolve({ filter: /^@\// }, ({ path }) => ({ path: file(join(ROOT, "src", path.slice(2))) })); } }],
  });
  const caja = { exports: {} }; new Function("module", "exports", "require", salida.text)(caja, caja.exports, createRequire(import.meta.url));
  const { privateKey } = (await import("node:crypto")).generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(process.env, { FIREBASE_PROJECT_ID: "prueba", FIREBASE_CLIENT_EMAIL: "prueba@correo.test", FIREBASE_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) });
  const pedidos = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { if (!String(url).includes("fcm.googleapis")) return Response.json({ access_token: "prueba", expires_in: 3600 }); pedidos.push(JSON.parse(init.body).message); return Response.json({ name: "envio" }); });
  const enviar = (extra) => caja.exports.getFirebaseMessaging().sendEachForMulticast(caja.exports.buildFcmMulticastPayload({ tokens: ["telefono"], title: "Taller Ejemplo", body: "Hola", type: "direct_message", notificationId: id(9), data: chat, ...extra }));
  assert.deepEqual(await enviar({ imageUrl: "https://fotos.test/a.webp" }), { responses: [{ success: true, messageId: "envio" }], successCount: 1, failureCount: 0 });
  assert.equal((await enviar({ data: null })).successCount, 1);
  assert.deepEqual(pedidos[0].apns, { payload: { aps: { sound: "default", "thread-id": id(1), "mutable-content": 1 } }, fcm_options: { image: "https://fotos.test/a.webp" } });
  assert.deepEqual(pedidos[1].apns, { payload: { aps: { sound: "default" } } });
});
