// Realtime in Durable Objects (docs/infra/tiempo-real-do.md) in the real Workers runtime (workerd, through miniflare): the real
// door, permission route, session door, object and senders, in their two Workers. Only the accounts server is invented.
// Contracts: nobody listens to nor speaks in another person's channel, a session that ended stops listening, a page of another
// site cannot open one, and only signals travel.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const ROOT = process.cwd(), SITE = "http://sitio.test", compatibilityDate = "2026-07-29";
const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p));
const FAKES = {
  // The door of the data is off: accountsFetch never loads it (tests/datos).
  "../datos/puerta": "export const responde = async () => { throw new Error('off'); };",
  "server-only": "",
  react: "export const cache = (fn) => fn;",
  "@opennextjs/cloudflare": "export const getCloudflareContext = () => globalThis.__cf.getStore();",
  "@/lib/data/server-category-catalog": "export const ensureServerCategoryCatalog = async () => {};",
  "@/lib/rate-limit": "export const enforceRateLimit = async () => null;",
  // The accounts server: the cookie says who, and the state of that session is read again on every question.
  "@/lib/supabase/server": `export const createClient = async () => {
    const { cuenta, estado } = globalThis.__cf.getStore();
    const session = cuenta && { access_token: "t-" + cuenta.id, expires_at: Math.floor(Date.now() / 1000) + (cuenta.segundos ?? 3600), user: { id: cuenta.id } };
    return { auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => cuenta && !estado.cerradas.has(cuenta.nombre) && !(cuenta.segundos < 0) ? { data: { user: { id: cuenta.id, factors: cuenta.totp ? [{ factor_type: "totp", status: "verified" }] : [] } } } : { data: { user: null }, error: { message: "session closed" } },
      getClaims: async () => ({ data: { claims: { sub: cuenta.id, aal: cuenta.aal ?? "aal1" } } }),
    } };
  };`,
  "@/lib/supabase/admin": `export const createAdminClient = () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => {
    const { cuenta } = globalThis.__cf.getStore(); return { data: { role: cuenta.rol ?? "client", is_disabled: !!cuenta.desactivada }, error: null };
  } }) }) }) });`,
};
async function bundle(contents) {
  const out = await build({
    stdin: { contents, resolveDir: ROOT, loader: "ts" }, bundle: true, write: false, format: "esm", target: "es2022", conditions: ["workerd"], external: ["cloudflare:workers", "node:async_hooks"], logLevel: "error",
    plugins: [{ name: "app", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => (Object.hasOwn(FAKES, path) ? { path, namespace: "fake" } : path.startsWith("@/") ? { path: file(join(ROOT, "src", path.slice(2))) } : undefined));
      b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({ contents: FAKES[path], loader: "js" }));
      b.onResolve({ filter: /^next\/server$/ }, () => ({ path: "next/server", namespace: "next" }));
      b.onLoad({ filter: /.*/, namespace: "next" }, () => ({ contents: "export const NextResponse = Response;", loader: "js" }));
    } }],
  });
  return out.outputFiles[0].text;
}

const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const CUENTAS = {
  ana: { id: id(1) }, beto: { id: id(2) }, carla: { id: id(3) }, dora: { id: id(4) }, eva: { id: id(5) }, fina: { id: id(6) },
  vencida: { id: id(7), segundos: -60 }, corta: { id: id(8), segundos: 3 }, desactivada: { id: id(9), desactivada: true },
  sinFactor: { id: id(10), totp: true }, conFactor: { id: id(11), totp: true, aal: "aal2" }, adminSinFactor: { id: id(12), rol: "admin" },
};
const HILO = id(100);
const sitio = await bundle(`
  import { AsyncLocalStorage } from "node:async_hooks";
  import { abrirCanal } from "./src/lib/realtime/puerta";
  import { GET } from "./src/app/api/tiempo-real/route";
  import { avisar, avisarMensaje, avisarHilo, avisarBandeja, cerrarCanales } from "@/lib/realtime/emitir";
  import { conAvisos } from "@/lib/realtime/observar";
  globalThis.__cf = new AsyncLocalStorage();
  const CUENTAS = ${JSON.stringify(CUENTAS)}, estado = { cerradas: new Set(), permisos: 0 };
  const quien = (req) => { const nombre = /sesion=(\\w+)/.exec(req.headers.get("cookie") ?? "")?.[1]; return CUENTAS[nombre] ? { ...CUENTAS[nombre], nombre } : null; };
  export default { async fetch(req, env, ctx) {
    for (const k of ["TIEMPO_REAL_AVISOS", "TIEMPO_REAL_CHAT"]) process.env[k] = env[k] ?? "";
    // The site: the route that gives the permission, and nothing more.
    const next = (r) => { estado.permisos += 1; return globalThis.__cf.run({ env, ctx, cuenta: quien(r), estado }, async () => {
      const res = await GET(r), out = new Response(res.body, res); out.headers.append("Set-Cookie", "renovada=1; Path=/"); return out;
    }); };
    const canal = await abrirCanal(req, env, ctx, next);
    if (canal) return canal;
    const q = new URL(req.url).searchParams, hacer = q.get("hacer");
    return globalThis.__cf.run({ env, ctx, cuenta: null, estado }, async () => {
      if (hacer === "cerrar-sesion") estado.cerradas.add(q.get("cuenta"));
      if (hacer === "permisos") return Response.json(estado.permisos);
      if (hacer === "mensaje") avisarMensaje({ id: ${JSON.stringify(HILO)}, client_id: CUENTAS.ana.id, professional_profile_id: CUENTAS.beto.id }, CUENTAS.ana.id);
      if (hacer === "hilo") avisarHilo({ id: ${JSON.stringify(HILO)}, client_id: CUENTAS.ana.id, professional_profile_id: CUENTAS.beto.id }, CUENTAS.beto.id);
      if (hacer === "bandeja") avisarBandeja(CUENTAS[q.get("cuenta")].id);
      if (hacer === "con-texto") avisar(CUENTAS.ana.id, { tema: "chat", que: "mensaje", c: ${JSON.stringify(HILO)}, body: "privado", a: "x" }, { tema: "otra", que: "nuevo" }, { tema: "avisos", que: "inventado" });
      if (hacer === "cerrar-cuenta") cerrarCanales(CUENTAS[q.get("cuenta")].id);
      if (hacer === "insertar") await conAvisos(async () => new Response(null, { status: Number(q.get("status") ?? 201) }))("https://p.supabase.co/rest/v1/" + q.get("tabla"), { method: "POST", body: JSON.stringify([{ user_id: CUENTAS.ana.id, message: "privado" }]) });
      if (new URL(req.url).pathname === "/api/tiempo-real") return next(req);
      return Response.json("ok");
    });
  } };`);
const canal = await bundle(`export { default, CanalDePersona } from "./cloudflare-worker-tiempo-real.js";`);
const pagina = (name, bindings, enlazado = true) => ({ name, modules: true, script: sitio, compatibilityDate, compatibilityFlags: ["nodejs_compat"], bindings, durableObjects: enlazado ? { TIEMPO_REAL: { className: "CanalDePersona", scriptName: "canal", useSQLite: true } } : {} });
const canalWorker = { name: "canal", modules: true, script: canal, compatibilityDate, durableObjects: { TIEMPO_REAL: { className: "CanalDePersona", useSQLite: true } } };
const encendido = { TIEMPO_REAL_AVISOS: "1", TIEMPO_REAL_CHAT: "1" };
const instancia = (bindings, enlazado) => new Miniflare(convertV4MiniflareOptions({ workers: [pagina("main", bindings, enlazado), canalWorker] }));
const mf = instancia(encendido), apagada = instancia({}), soloAvisos = instancia({ TIEMPO_REAL_AVISOS: "1" });
after(() => Promise.all([mf.dispose(), apagada.dispose(), soloAvisos.dispose()]));

const pausa = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const hacer = (accion, params = {}, en = mf) => en.dispatchFetch(`${SITE}/?${new URLSearchParams({ hacer: accion, ...params })}`).then((r) => r.json());
async function abrir(cuenta, { origin = SITE, consulta = "", headers = {}, en = mf } = {}) {
  const res = await en.dispatchFetch(`${SITE}/api/tiempo-real${consulta}`, { headers: { Upgrade: "websocket", ...(cuenta ? { Cookie: `sesion=${cuenta}` } : {}), ...(origin ? { Origin: origin } : {}), ...headers } });
  const oido = [], fin = {};
  if (res.webSocket) {
    res.webSocket.addEventListener("message", ({ data }) => oido.push(data === "pong" ? data : JSON.parse(data)));
    res.webSocket.addEventListener("close", ({ code }) => { fin.code = code; });
    res.webSocket.accept();
    await pausa(80);
  }
  return { res, status: res.status, ws: res.webSocket, oido, fin, cortada: () => oido.find((s) => s.que === "fin")?.codigo, senales: () => oido.filter((s) => s.tema && s.tema !== "canal") };
}

test("each person gets only their own signals: a third account hears nothing of a conversation it is not in", async () => {
  const [ana, beto, carla] = [await abrir("ana"), await abrir("beto"), await abrir("carla")];
  assert.deepEqual([ana.status, beto.status, carla.status], [101, 101, 101]);
  assert.deepEqual(ana.oido, [{ tema: "canal", que: "listo", persona: CUENTAS.ana.id }]);
  await hacer("mensaje"); await pausa();
  assert.deepEqual(beto.senales(), [{ tema: "chat", que: "mensaje", c: HILO }, { tema: "avisos", que: "nuevo" }]);
  assert.deepEqual(ana.senales(), [{ tema: "chat", que: "bandeja", c: HILO }]);
  await hacer("hilo"); await pausa();
  assert.deepEqual(ana.senales().slice(1), [{ tema: "chat", que: "hilo", c: HILO }, { tema: "avisos", que: "cambio" }]);
  assert.deepEqual(carla.senales(), []);
  for (const x of [ana, beto, carla]) x.ws.close();
});
test("asking for another person's channel gives your own", async () => {
  const carla = await abrir("carla", { consulta: `?persona=${CUENTAS.ana.id}&temas=chat,avisos&vence=9999999999999`, headers: { "x-persona": CUENTAS.ana.id } });
  assert.equal(carla.status, 101);
  assert.equal(carla.oido[0].persona, CUENTAS.carla.id);
  await hacer("bandeja", { cuenta: "ana" }); await pausa();
  assert.deepEqual(carla.senales(), []);
  carla.ws.close();
});
test("a browser cannot speak: what it sends reaches nobody and ends its channel", async () => {
  const [dora, eva, otra] = [await abrir("dora"), await abrir("eva"), await abrir("dora")];
  dora.ws.send(JSON.stringify({ tema: "avisos", que: "nuevo", persona: CUENTAS.eva.id })); await pausa();
  assert.equal(dora.cortada(), 1008);
  assert.deepEqual([eva.senales(), otra.senales()], [[], []]);
  otra.ws.send("ping"); await pausa();
  assert.equal(otra.oido.at(-1), "pong"); assert.equal(otra.cortada(), undefined);
  eva.ws.close(); otra.ws.close();
});
test("without a live session no channel opens", async () => {
  assert.equal((await abrir(null)).status, 401);
  assert.equal((await abrir("vencida")).status, 401);
  await hacer("cerrar-sesion", { cuenta: "fina" });
  const fina = await abrir("fina");
  assert.equal(fina.status, 401); assert.equal(fina.ws ?? null, null);
  assert.equal((await abrir("desactivada")).status, 403);
  assert.equal((await abrir("sinFactor")).status, 403, "second factor pending");
  assert.equal((await abrir("adminSinFactor")).status, 403);
  const con = await abrir("conFactor"); assert.equal(con.status, 101); con.ws.close();
});
test("a page of another site cannot open one with the person's cookies, and the accounts server is not even asked", async () => {
  const antes = await hacer("permisos");
  for (const origin of ["https://otro.example", "https://sitio.test", "http://sitio.test.otro.example", "null", null]) assert.equal((await abrir("ana", { origin })).status, 403, String(origin));
  assert.equal(await hacer("permisos"), antes);
  const directo = await mf.dispatchFetch(`${SITE}/api/tiempo-real`, { headers: { Cookie: "sesion=ana", Origin: "https://otro.example" } });
  assert.equal(directo.status, 403); await directo.text();
});
test("the channel ends with its token, and nothing is delivered after that", async () => {
  const corta = await abrir("corta");
  assert.equal(corta.status, 101);
  await pausa(3_600);
  assert.equal(corta.cortada(), 4001);
  await hacer("bandeja", { cuenta: "corta" }); await pausa();
  assert.deepEqual(corta.senales(), []);
});
test("closing the account cuts its open channels at once", async () => {
  const [eva, dora] = [await abrir("eva"), await abrir("dora")];
  await hacer("cerrar-cuenta", { cuenta: "eva" }); await pausa();
  assert.equal(eva.cortada(), 4003); assert.equal(dora.cortada(), undefined);
  dora.ws.close();
});
test("only the known fields travel: never the text", async () => {
  const ana = await abrir("ana");
  await hacer("con-texto"); await pausa();
  assert.deepEqual(ana.senales(), [{ tema: "chat", que: "mensaje", c: HILO }]);
  ana.oido.length = 0;
  await hacer("insertar", { tabla: "notifications" }); await hacer("insertar", { tabla: "notifications", status: 500 }); await hacer("insertar", { tabla: "reports" }); await pausa();
  assert.deepEqual(ana.oido, [{ tema: "avisos", que: "nuevo" }], "one written notice, one signal without its message");
  ana.ws.close();
});
test("ten channels per account; the next is refused, the open ones stay, and other accounts are not affected", async () => {
  const abiertas = [];
  for (let i = 0; i < 10; i++) abiertas.push(await abrir("beto"));
  assert.ok(abiertas.every((x) => x.status === 101));
  assert.equal((await abrir("beto")).status, 429);
  assert.ok(abiertas.every((x) => x.cortada() === undefined));
  const ana = await abrir("ana"); assert.equal(ana.status, 101); ana.ws.close();
  abiertas[0].ws.close(); await pausa();
  const otra = await abrir("beto"); assert.equal(otra.status, 101);
  for (const x of [...abiertas.slice(1), otra]) x.ws.close();
  await pausa();
  let rechazada = 0;
  for (let i = 0; i < 25; i++) { const x = await abrir("beto"); if (x.status === 429) rechazada += 1; x.ws?.close(); }
  assert.ok(rechazada > 0, "opening in a loop is stopped");
});
test("a renewed session cookie is not lost, neither when the channel opens nor when it is refused", async () => {
  const ana = await abrir("carla"), no = await abrir("vencida");
  assert.match(ana.res.headers.get("set-cookie") ?? "", /renovada=1/); assert.match(no.res.headers.get("set-cookie") ?? "", /renovada=1/);
  ana.ws.close();
});
test("a silent channel still hears after the object went to sleep", async () => {
  const eva = await abrir("eva");
  await pausa(12_000); // workerd takes a silent object out of memory after ten seconds
  await hacer("bandeja", { cuenta: "eva" }); await pausa();
  assert.deepEqual(eva.senales().map((s) => s.tema), ["chat", "avisos"]);
  eva.ws.close();
});
test("off: no channel, no permission and nothing told; each area has its own switch", async () => {
  assert.equal((await abrir("ana", { en: apagada })).status, 404);
  const r = await apagada.dispatchFetch(`${SITE}/api/tiempo-real`, { headers: { Cookie: "sesion=ana", Origin: SITE } });
  assert.equal(r.status, 404); await r.text();
  const beto = await abrir("beto", { en: soloAvisos });
  await hacer("mensaje", {}, soloAvisos); await pausa();
  assert.deepEqual(beto.senales(), [{ tema: "avisos", que: "nuevo" }]);
  beto.ws.close();
});
