// The browser side of realtime in Durable Objects (docs/infra/tiempo-real-do.md): the real modules with a fake page, clock,
// WebSocket and Supabase client. Contracts: off, nothing changes; one socket for every area; when it fails the Supabase channel
// takes over and gives way again; waits grow, never a loop; nothing missed while away.
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const out = await build({
  stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export { sharedChannel } from "@/lib/supabase/shared-channel"; export { escucharCanal, areaEnCanal } from "@/lib/realtime/canal"; export * as avisos from "@/lib/notifications-live"; export { marcarHasta, useMensajesPorCanal } from "@/hooks/use-mensajes-por-canal";` },
  bundle: true, write: false, format: "cjs", platform: "node", tsconfig: "tsconfig.json", external: ["react"],
  plugins: [{ name: "fakes", setup(b) {
    b.onResolve({ filter: /supabase\/client$|realtime-auth$|mis-avisos$/ }, () => ({ path: "x", namespace: "fake" }));
    b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: `export const createClient = () => globalThis.__db; export const prepararTiempoReal = async () => true;
      export const leerAvisos = async (u, q) => { globalThis.__leidos.push(q); return globalThis.__ultimo; }; export const contarAvisos = async () => 0; export const marcarCambioDeAvisos = () => {};` }));
  } }],
});
const ANA = "00000001-0000-4000-8000-000000000000";

async function escena({ areas = "avisos chat", cuenta = ANA } = {}) {
  const handlers = new Map(), timers = new Map();
  let now = 1_800_000_000_000, next = 0;
  // React with one paint: the effects run at once and the state is written down.
  const react = { estado: undefined, limpiar: null };
  const requerir = (n) => (n === "react" ? { useState: (v) => [react.estado ??= v, (x) => { react.estado = x; }], useEffect: (f) => { react.limpiar = f(); }, useEffectEvent: (f) => f } : assert.fail(n));
  const page = {
    setInterval: (run, ms) => { const id = ++next, otra = () => { timers.set(id, { at: now + ms, run: () => { otra(); run(); } }); }; otra(); return id; },
    clearInterval: (id) => { timers.delete(id); },
    visibilityState: "visible",
    addEventListener: (n, f) => { handlers.set(n, (handlers.get(n) ?? new Set()).add(f)); },
    removeEventListener: (n, f) => { handlers.get(n)?.delete(f); },
    dispatchEvent: (e) => { for (const f of [...(handlers.get(e.type) ?? [])]) f(e); },
    querySelector: () => (areas === null ? null : { getAttribute: () => areas }),
    setTimeout: (run, ms) => { timers.set(++next, { at: now + ms, run }); return next; },
    clearTimeout: (id) => { timers.delete(id); },
  };
  const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  const sockets = [], supabase = [], todosLosTemas = [];
  class FakeSocket {
    static CONNECTING = 0; static OPEN = 1;
    constructor(url) { this.url = url; this.readyState = 0; this.enviado = []; this.naci = now; sockets.push(this); }
    send(x) { this.enviado.push(x); if (x === "ping" && !this.muda) queueMicrotask(() => this.onmessage?.({ data: "pong" })); }
    close() { this.readyState = 3; }
    listo(persona = ANA) { this.readyState = 1; this.onmessage({ data: JSON.stringify({ tema: "canal", que: "listo", persona }) }); }
    dice(s) { this.onmessage({ data: JSON.stringify(s) }); }
    cae(code = 1006) { this.readyState = 3; this.onclose({ code }); }
  }
  globalThis.__db = {
    auth: { getSession: async () => ({ data: { session: { user: { id: cuenta } } } }) },
    channel: (topic) => { const c = { topic, on: () => c, subscribe(f) { c.status = f; supabase.push(c); return c; } }; todosLosTemas.push(topic); return c; },
    removeChannel: async (c) => { supabase.splice(supabase.indexOf(c), 1); },
  };
  globalThis.__leidos = []; globalThis.__ultimo = [];
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  const m = { exports: {} };
  new Function("module", "exports", "require", "document", "window", "Date", "setTimeout", "clearTimeout", "WebSocket", "location", "Math", out.outputFiles[0].text)(
    m, m.exports, requerir, page, page, FakeDate, page.setTimeout, page.clearTimeout, FakeSocket, { protocol: "https:", host: "sitio.test" }, Object.assign(Object.create(Math), { max: Math.max, min: Math.min, random: () => 0.5 }));
  return {
    app: m.exports, page, react, sockets, supabase, todosLosTemas, tick, ahora: () => now,
    vivos: () => sockets.filter((s) => s.readyState < 2),
    ver: async (state) => { page.visibilityState = state; page.dispatchEvent({ type: "visibilitychange" }); await tick(); },
    avanzar: async (ms) => {
      const end = now + ms;
      await tick();
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        now = Math.max(now, due[1].at); timers.delete(due[0]); due[1].run(); await tick();
      }
      now = end;
    },
    pendientes: () => timers.size + [...handlers.values()].reduce((n, s) => n + s.size, 0),
  };
}
const compartido = (e, area = "chat") => e.app.sharedChannel({ topic: (u) => `t-${u}`, reopened: "volver", listen: (c) => c, own: { area, heard: (s, _u, tell) => tell(s.que) } });

test("off: the Supabase channel as always, and not one WebSocket", async () => {
  for (const areas of [null, "", "avisos"]) {
    const e = await escena({ areas }), oido = [];
    const dejar = compartido(e).subscribe(ANA, (x) => oido.push(x)); await e.tick();
    assert.equal(e.supabase.length, 1); assert.equal(e.sockets.length, 0);
    await e.ver("hidden"); assert.equal(e.supabase.length, 0);
    await e.ver("visible"); assert.equal(e.supabase.length, 1); assert.deepEqual(oido, ["volver"]);
    dejar(); await e.avanzar(5_001); assert.equal(e.supabase.length, 0);
  }
});
test("on: one socket for both areas, no Supabase channel, and each listener hears its own", async () => {
  const e = await escena(), chat = compartido(e), avisos = compartido(e, "avisos"), a = [], b = [];
  const d1 = chat.subscribe(ANA, (x) => a.push(x)), d2 = avisos.subscribe(ANA, (x) => b.push(x)); await e.tick();
  assert.equal(e.sockets.length, 1); assert.equal(e.sockets[0].url, "wss://sitio.test/api/tiempo-real");
  e.sockets[0].listo();
  assert.equal(chat.own(ANA), true); assert.equal(chat.live(ANA), false, "what was read just before may lack a change");
  e.sockets[0].dice({ tema: "chat", que: "mensaje" }); e.sockets[0].dice({ tema: "avisos", que: "nuevo" });
  assert.deepEqual([a, b], [["mensaje"], ["nuevo"]]);
  await e.avanzar(10 * 60_000 - 1);
  assert.equal(chat.live(ANA), true); assert.equal(e.sockets.length, 1); assert.equal(e.todosLosTemas.length, 0);
  d1(); d2(); await e.avanzar(10_001);
  assert.equal(e.vivos().length, 0); assert.equal(e.pendientes(), 0, "nothing left running");
});
test("it does not open: the Supabase channel after two failures, waits that grow, and back when it works", async () => {
  const e = await escena(), oido = [], canal = compartido(e);
  canal.subscribe(ANA, (x) => oido.push(x)); await e.tick();
  e.sockets[0].cae(); await e.tick();
  assert.equal(e.supabase.length, 0);
  await e.avanzar(1_000); e.sockets[1].cae(); await e.tick();
  assert.equal(e.supabase.length, 1, "handed over"); assert.deepEqual(oido, ["volver"], "and read once");
  const toque = async (ms) => { for (let t = 0; t < ms; t += 60_000) { e.page.dispatchEvent({ type: "scroll" }); await e.avanzar(60_000); for (const s of e.vivos()) s.cae(); } };
  await toque(60 * 60_000);
  assert.ok(e.sockets.length <= 12, `${e.sockets.length} attempts in an hour`);
  assert.equal(e.supabase.length, 1); assert.equal(e.todosLosTemas.length, 1, "the replacement is not reopened by each attempt");
  while (!e.vivos().length) { e.page.dispatchEvent({ type: "scroll" }); await e.avanzar(30_000); }
  e.vivos()[0].listo();
  assert.equal(e.supabase.length, 0, "never both"); assert.equal(canal.own(ANA), true);
});
test("opening and closing at once is a failure too: no loop", async () => {
  const e = await escena();
  compartido(e).subscribe(ANA, () => {}); await e.tick();
  for (let i = 0; i < 20; i++) { for (const s of e.vivos()) { s.listo(); s.cae(4001); } e.page.dispatchEvent({ type: "scroll" }); await e.avanzar(30_000); }
  assert.ok(e.sockets.length <= 6, `${e.sockets.length} in ten minutes`);
});
test("a lost connection comes back alone and what was missed is read once; the planned end does not hand over", async () => {
  const e = await escena(), oido = [];
  compartido(e).subscribe(ANA, (x) => oido.push(x)); await e.tick();
  e.sockets[0].listo(); await e.avanzar(60_000); e.sockets[0].cae(); await e.avanzar(1_000);
  assert.equal(e.sockets.length, 2); e.sockets[1].listo();
  await e.avanzar(60_000); e.sockets[1].dice({ tema: "canal", que: "fin", codigo: 4001 }); e.sockets[1].onclose({ code: 4001 }); await e.avanzar(2_000);
  assert.equal(e.sockets.length, 3); e.sockets[2].listo();
  assert.ok(oido.length >= 2 && oido.every((x) => x === "volver")); assert.equal(e.todosLosTemas.length, 0);
  e.sockets[0].dice({ tema: "chat", que: "mensaje" });
  assert.ok(!oido.includes("mensaje"), "an old socket is not heard");
});
test("a phone that slept: the dead connection is noticed, opened again and read", async () => {
  const e = await escena(), oido = [];
  compartido(e).subscribe(ANA, (x) => oido.push(x)); await e.tick(); e.sockets[0].listo();
  await e.avanzar(40_000); await e.ver("hidden"); await e.avanzar(60_000);
  assert.equal(e.vivos().length, 1, "a short absence keeps it");
  e.sockets[0].muda = true; await e.ver("visible"); assert.deepEqual(oido, ["volver"]);
  await e.avanzar(11_000 + 1_000); assert.equal(e.sockets.length, 2); e.sockets[1].listo();
  assert.deepEqual(oido, ["volver", "volver"]);
  await e.avanzar(40_000); await e.ver("hidden"); await e.avanzar(3 * 60_000);
  assert.equal(e.vivos().length, 0, "a long one closes it"); const antes = e.sockets.length;
  await e.avanzar(60 * 60_000); assert.equal(e.sockets.length, antes, "and nobody insists while hidden");
  await e.ver("visible"); assert.equal(e.sockets.length, antes + 1); oido.length = 0; e.sockets.at(-1).listo();
  assert.deepEqual(oido, ["volver"]); assert.equal(e.todosLosTemas.length, 0);
});
test("another account signed in in this browser: no channel is opened, nor is its channel accepted", async () => {
  const otra = await escena({ cuenta: "otra" });
  compartido(otra).subscribe(ANA, () => {}); await otra.tick();
  assert.equal(otra.sockets.length, 0);
  const e = await escena(), oido = [];
  compartido(e).subscribe(ANA, (x) => oido.push(x)); await e.tick();
  e.sockets[0].listo("otra"); e.sockets[0].dice({ tema: "chat", que: "mensaje" });
  assert.equal(e.vivos().length, 0); assert.deepEqual(oido, []);
});
test("a new notice arrives with its text read from the route, once even if it is told twice", async () => {
  const e = await escena(), oido = [];
  e.app.avisos.suscribirseAAvisos(ANA, (c) => oido.push(c)); await e.tick(); e.sockets[0].listo();
  assert.equal(e.app.avisos.frescuraDeAvisos(ANA), 30_000);
  const aviso = { id: "n1", type: "x", created_at: new Date(e.ahora()).toISOString() };
  globalThis.__ultimo = [aviso];
  for (let i = 0; i < 2; i++) { e.sockets[0].dice({ tema: "avisos", que: "nuevo" }); e.sockets[0].dice({ tema: "avisos", que: "nuevo" }); await e.avanzar(1_000); }
  assert.deepEqual(oido.filter((c) => c.tipo === "insert"), [{ tipo: "insert", aviso }]);
  assert.deepEqual(globalThis.__leidos, ["vista=ultima", "vista=ultima"]);
  await e.avanzar(70_000); assert.equal(e.app.avisos.frescuraDeAvisos(ANA), 55_000);
});
test("the open inbox: a message reads thread and list, a read mark reads nothing, and a lost signal is found within two minutes", async () => {
  const e = await escena(), hecho = [], HILO = "h1";
  const montar = () => e.app.useMensajesPorCanal({ userId: ANA, hilo: HILO, leerLista: () => hecho.push("lista"), leerHilo: (h) => hecho.push(h), alMarcar: (a, leidos) => hecho.push([a, leidos]), pedidasRef: { current: { lista: false, hilo: null } } });
  assert.equal(montar(), true); await e.tick();
  const s = e.sockets[0]; s.listo(); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), [HILO, "lista"]);
  for (let i = 0; i < 3; i++) s.dice({ tema: "chat", que: "bandeja", c: HILO });
  s.dice({ tema: "chat", que: "mensaje", c: "otro" }); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), ["lista"], "a burst is one read");
  s.dice({ tema: "chat", que: "mensaje", c: HILO }); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), [HILO, "lista"]);
  s.dice({ tema: "chat", que: "visto", c: HILO, a: 5 }); s.dice({ tema: "chat", que: "visto", c: "otro", a: 5 }); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), [[5, true]]);
  await e.avanzar(2 * 60_000); assert.deepEqual(hecho.splice(0), [HILO, "lista"]);
  s.cae(); await e.avanzar(1_000); e.sockets[1].cae(); await e.tick();
  assert.equal(montar(), false, "the Supabase channel of the inbox takes over");
  e.react.limpiar();
  const off = await escena({ areas: null });
  assert.equal(off.app.useMensajesPorCanal({ userId: ANA, hilo: HILO }), false); assert.equal(off.sockets.length, 0);
});
test("opening: what was asked after the channel was ready is not asked again; what was asked before it is, because a message fits in between", async () => {
  const HILO = "h1", inicio = async (hilo = HILO) => {
    const e = await escena(), hecho = [], pedidas = { current: { lista: false, hilo: null } };
    // As the inbox does: each read is written down as it leaves.
    const leerLista = () => { pedidas.current.lista = true; hecho.push("lista"); }, leerHilo = (h) => { pedidas.current.hilo = h; hecho.push(h); };
    e.app.useMensajesPorCanal({ userId: ANA, hilo, leerLista, leerHilo, alMarcar() {}, pedidasRef: pedidas }); await e.tick();
    return { e, hecho, pedidas, leerLista, leerHilo, volver: () => e.page.dispatchEvent({ type: "contratacr:app-resume" }), visto: () => hecho.splice(0) };
  };
  // Both read before: both again, once.
  let v = await inicio(); v.leerLista(); v.leerHilo(HILO); v.visto(); await v.e.avanzar(300); v.e.sockets[0].listo(); await v.e.avanzar(1_000); assert.deepEqual(v.visto(), [HILO, "lista"]);
  // The conversation left in the same instant, but after: only the list, which had left before.
  v = await inicio(); v.leerLista(); await v.e.avanzar(300); v.e.sockets[0].listo(); v.leerHilo(HILO); v.visto(); await v.e.avanzar(1_000); assert.deepEqual(v.visto(), ["lista"]);
  // Another conversation was read, or this one failed (the inbox takes the mark off): it is asked.
  v = await inicio(); v.e.sockets[0].listo(); v.leerHilo("h2"); v.visto(); await v.e.avanzar(40); assert.deepEqual(v.visto(), []); await v.e.avanzar(20); assert.deepEqual(v.visto(), [HILO]);
  // A message signalled after reading is always read, whatever was asked before.
  await v.e.avanzar(5_000); v.visto(); v.e.sockets[0].dice({ tema: "chat", que: "mensaje", c: HILO }); await v.e.avanzar(1_000); assert.deepEqual(v.visto(), [HILO, "lista"]);
  // Nothing open yet: the conversation that opens later reads by itself.
  v = await inicio(null); v.e.sockets[0].listo(); await v.e.avanzar(1_000); assert.deepEqual(v.visto(), ["lista"]);
  // The page that has just loaded says that it came back: nothing twice; but what failed is asked.
  v = await inicio(); v.leerLista(); v.leerHilo(HILO); v.visto(); v.volver(); await v.e.avanzar(1_000); assert.deepEqual(v.visto(), []);
  v.pedidas.current.hilo = null; v.pedidas.current.lista = false; v.volver(); await v.e.avanzar(1_000); assert.deepEqual(v.visto(), [HILO, "lista"]);
});
test("coming back reads once, although the page and the channel both ask for it, and also when the channel had never opened", async () => {
  const HILO = "h1", e = await escena(), hecho = [], pedidas = { current: { lista: false, hilo: null } }, volver = () => e.page.dispatchEvent({ type: "contratacr:app-resume" });
  e.app.useMensajesPorCanal({ userId: ANA, hilo: HILO, leerLista: () => { pedidas.current.lista = true; hecho.push("lista"); }, leerHilo: (h) => { pedidas.current.hilo = h; hecho.push(h); }, alMarcar() {}, pedidasRef: pedidas }); await e.tick();
  pedidas.current.lista = true; pedidas.current.hilo = HILO;
  await e.ver("hidden"); await e.avanzar(5_000); await e.ver("visible"); volver(); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), [HILO, "lista"], "never opened: coming back reads all the same");
  e.vivos()[0].listo(); await e.avanzar(1_000); hecho.splice(0);
  await e.ver("hidden"); await e.avanzar(40_000); await e.ver("visible"); volver(); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), [HILO, "lista"]);
  // Lost, with something written meanwhile: once, when it is back.
  e.vivos()[0].cae(); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), []); e.vivos()[0].listo(); await e.avanzar(1_000); assert.deepEqual(hecho.splice(0), [HILO, "lista"]);
});
test("read and delivered marks: only my messages, only up to that moment, never backwards", async () => {
  const { app } = await escena(), at = (s) => new Date(1_800_000_000_000 + s * 1000).toISOString();
  const hilo = [{ sender_id: ANA, created_at: at(0) }, { sender_id: "beto", created_at: at(1) }, { sender_id: ANA, created_at: at(2), delivered_at: at(3) }, { sender_id: ANA, created_at: at(9) }];
  const recibido = app.marcarHasta(hilo, ANA, 1_800_000_005_000, false);
  assert.deepEqual(recibido.map((m) => [!!m.delivered_at, !!m.read_at]), [[true, false], [false, false], [true, false], [false, false]]);
  assert.equal(recibido[2], hilo[2]);
  const visto = app.marcarHasta(recibido, ANA, 1_800_000_006_000, true);
  assert.deepEqual(visto.map((m) => !!m.read_at), [true, false, true, false]); assert.equal(visto[2].delivered_at, at(3));
  assert.equal(app.marcarHasta(visto, ANA, 1_800_000_006_000, true), visto, "nothing new: nothing is painted again");
});
