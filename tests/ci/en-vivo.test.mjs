// Contador en vivo (docs/infra/prod-worker-split.md, "Contador en vivo"). Sin red: el Durable Object y su almacenamiento son de mentira.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const DO = "data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}";
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers") return { url: DO, shortCircuit: true };
    return next(/^\.\.?\//.test(spec) && !/\.[a-z]+$/.test(spec) ? `${spec}.ts` : spec, ctx);
  },
});
const { ContadorDeVisitas } = await import("../../src/lib/en-vivo/contador.ts");
const { anotarVisita, esVisitaDePagina, visitaDe } = await import("../../src/lib/en-vivo/anotar.ts");
const { ContadorEnVivo } = await import("../../cloudflare-worker-en-vivo.js");

const MIN = 60_000;
const T = 1_800_000_000_000;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const pagina = (cambios = {}, ruta = "/empleos", method = "GET") => {
  const h = { "user-agent": IPHONE, "cf-connecting-ip": "203.0.113.7", "sec-fetch-dest": "document", accept: "text/html", ...cambios };
  return new Request(`https://demo.test${ruta}`, { method, headers: Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null)) });
};
const ana = { clave: "ana", telefono: true };
const beto = { clave: "beto", telefono: false };

test("windows of 5 and 30 minutes, split by phone and computer", async () => {
  const c = new ContadorDeVisitas(0, T);
  await c.registrar([ana], T);
  await c.registrar([beto], T + 4 * MIN);
  let r = c.resumen(T + 4 * MIN);
  assert.deepEqual(r.ultimos5, { total: 2, telefono: 1, computadora: 1, completa: true });
  r = c.resumen(T + 5 * MIN);
  assert.deepEqual([r.ultimos5.total, r.ultimos5.telefono, r.ultimos30.total], [1, 0, 2]);
  r = c.resumen(T + 34 * MIN);
  assert.deepEqual([r.ultimos5.total, r.ultimos30.total], [0, 0]);
});
test("the same person counts once, also across changes of salt", async () => {
  const c = new ContadorDeVisitas(0, T);
  for (let m = 0; m <= 180; m += 7) {
    await c.registrar([ana, ana], T + m * MIN);
    assert.equal(c.resumen(T + m * MIN).ultimos30.total, 1, `minute ${m}`);
  }
});
test("after a restart it never answers 0: unknown until the window is complete", async () => {
  const c = new ContadorDeVisitas(T, T);
  let r = c.resumen(T + MIN);
  assert.deepEqual(r.ultimos5, { total: null, telefono: null, computadora: null, completa: false });
  assert.equal(r.contandoDesde, new Date(T).toISOString());
  await c.registrar([ana], T + MIN);
  r = c.resumen(T + 6 * MIN);
  assert.deepEqual([r.ultimos5.total, r.ultimos5.completa], [0, true]);
  assert.deepEqual([r.ultimos30.total, r.ultimos30.completa], [1, false]);
  assert.equal(c.resumen(T + 40 * MIN).contandoDesde, null);
});
test("the answer has only totals and dates", async () => {
  const c = new ContadorDeVisitas(0, T);
  await c.registrar([{ clave: "203.0.113.7|agente", telefono: true }], T);
  assert.deepEqual(Object.keys(c.resumen(T)).sort(), ["contandoDesde", "disponible", "revisadoEn", "ultimos30", "ultimos5"]);
  assert.doesNotMatch(JSON.stringify([c.resumen(T), [...c.personas]]), /203\.0|agente/);
});

test("counts documents and in-app navigations only", () => {
  assert.equal(esVisitaDePagina(pagina()), true);
  assert.equal(esVisitaDePagina(pagina({ "sec-fetch-dest": null })), true, "old browser without Sec-Fetch");
  assert.equal(esVisitaDePagina(pagina({ rsc: "1", "sec-fetch-dest": "empty", accept: "*/*" }, "/empleos?_rsc=1a")), true);
  assert.equal(esVisitaDePagina(pagina({ rsc: "1", "next-router-prefetch": "1" })), false);
  assert.equal(esVisitaDePagina(pagina({ rsc: "1", "next-router-segment-prefetch": "/_tree" })), false);
  assert.equal(esVisitaDePagina(pagina({ "sec-purpose": "prefetch;prerender" })), false);
  assert.equal(esVisitaDePagina(pagina({ "sec-fetch-dest": "iframe" })), false);
  assert.equal(esVisitaDePagina(pagina({ "sec-fetch-dest": "empty", accept: "*/*" })), false);
  assert.equal(esVisitaDePagina(pagina({}, "/empleos", "POST")), false);
  for (const ruta of ["/api/health", "/_next/static/a.js", "/_pro/_next/a.js", "/logo.png", "/sitemap.xml", "/negocios/x/opengraph-image", "/auth/callback", "/wp-login.php"]) assert.equal(esVisitaDePagina(pagina({}, ruta)), false, ruta);
});
test("bots, automated tests and administrators are left out", () => {
  for (const agente of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "curl/8.7.1", "facebookexternalhit/1.1", "HeadlessChrome/143", null]) assert.equal(esVisitaDePagina(pagina({ "user-agent": agente })), false, String(agente));
  assert.equal(esVisitaDePagina(pagina({ cookie: "a=b; ccr_sin_analitica=1" })), false);
  assert.equal(esVisitaDePagina(pagina({ cookie: "ccr_admin_analytics_excluded=1" })), false);
  assert.equal(esVisitaDePagina(pagina({ cookie: "NEXT_LOCALE=es" })), true);
});
test("phone or computer, and one IPv6 network is one person", () => {
  assert.equal(visitaDe(pagina()).telefono, true);
  assert.equal(visitaDe(pagina({ "user-agent": WINDOWS })).telefono, false);
  const a = visitaDe(pagina({ "cf-connecting-ip": "2001:db8:1:2:aaaa::1" }));
  const b = visitaDe(pagina({ "cf-connecting-ip": "2001:db8:1:2:bbbb:1:2:3" }));
  assert.equal(a.clave, b.clave);
  assert.equal(visitaDe(pagina({ "cf-connecting-ip": null })), null);
});

function contexto() { const p = []; return { waitUntil: (x) => p.push(x), listo: () => Promise.all(p), get n() { return p.length; } }; }
const enlaceCon = (anotar) => ({ idFromName: (n) => n, get: () => ({ anotar, resumen: async () => null }) });
const ok = new Response("ok");

test("a burst leaves as one call with each person once; errors of the site are not counted", async () => {
  const lotes = []; const ctx = contexto(); const env = { EN_VIVO: enlaceCon(async (v) => { lotes.push(v); }) };
  for (let i = 0; i < 5; i++) anotarVisita(pagina(), ok, env, ctx, 5);
  anotarVisita(pagina({ "user-agent": WINDOWS }), ok, env, ctx, 5);
  anotarVisita(pagina({ "cf-connecting-ip": "203.0.113.9" }), new Response("", { status: 503 }), env, ctx, 5);
  assert.equal(ctx.n, 1); assert.equal(lotes.length, 0, "nothing waits for it");
  await ctx.listo();
  assert.deepEqual(lotes.map((l) => l.length), [2]);
  anotarVisita(pagina(), ok, env, ctx, 5); await ctx.listo();
  assert.equal(lotes.length, 2, "the next visit opens a new group");
});
test("missing binding, missing context or a broken counter never throw", async () => {
  const ctx = contexto();
  anotarVisita(pagina(), ok, {}, ctx); anotarVisita(pagina(), ok, undefined, undefined); assert.equal(ctx.n, 0);
  anotarVisita(pagina(), ok, { EN_VIVO: enlaceCon(async () => { throw new Error("down"); }) }, ctx, 1);
  await ctx.listo();
  anotarVisita(pagina(), ok, { EN_VIVO: { idFromName() { throw new Error("x"); } } }, ctx, 1);
  await ctx.listo();
});

function almacen(datos = new Map()) {
  let listo = Promise.resolve();
  return { datos, alarma: null, ctx: { get listo() { return listo; }, blockConcurrencyWhile(f) { listo = f(); return listo; }, storage: {
    get: async (k) => datos.get(k), put: async (k, v) => { datos.set(k, v); }, delete: async (k) => datos.delete(k), setAlarm: async (t) => { datos.set("alarma", t); } } } };
}
test("the object stays awake while somebody is there and writes nothing about anybody", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: T });
  const { ctx, datos } = almacen();
  let o = new ContadorEnVivo(ctx, {}); await ctx.listo;
  assert.equal((await o.resumen()).ultimos5.total, null, "first start: unknown, not 0");
  await o.anotar([ana]);
  t.mock.timers.setTime(T + 29 * MIN); await o.alarm();
  assert.ok(o.latido); assert.deepEqual([...datos.keys()], ["alarma"]);
  t.mock.timers.setTime(T + 31 * MIN); await o.alarm();
  assert.equal(o.latido, null); assert.equal(datos.get("vacio"), true);
  // It was evicted while asleep: the new one knows that its zero is real, until the next visit wakes it.
  o = new ContadorEnVivo(ctx, {}); await ctx.listo;
  assert.deepEqual((await o.resumen()).ultimos30, { total: 0, telefono: 0, computadora: 0, completa: true });
  await o.anotar([beto]);
  assert.equal(datos.has("vacio"), false); assert.equal((await o.resumen()).ultimos30.total, 1);
  // Restarted with somebody inside (a deploy, for example): it says since when it counts.
  o = new ContadorEnVivo(ctx, {}); await ctx.listo;
  assert.equal((await o.resumen()).ultimos5.total, null);
  t.mock.timers.reset();
});
