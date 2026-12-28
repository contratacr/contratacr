// Run: node --test tests/direct-chat/lectura-en-voz-alta.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as T from "../../src/lib/voz/texto-para-leer.ts";
import { vozDelTelefono } from "../../src/lib/voz/voz-del-telefono.ts";
import { crearLector, ESPERA_SERVIDOR_MS } from "../../src/lib/voz/lector.ts";

test("texto: sin markdown, enlaces ni emojis", () => {
  assert.equal(T.textoParaLeer("## Listo 👍🏽\n**Vea** su [perfil](https://contratacr.com/es/x) en https://contratacr.com/es/a?b=1.", "es"), "Listo. Vea su perfil en.");
  assert.equal(T.textoParaLeer("Use `código` y *esto* (https://a.com/b) hoy", "es"), "Use código y esto hoy.");
  assert.equal(T.textoParaLeer("👍 🇨🇷", "es"), "");
  assert.equal(T.textoParaLeer(null, "es"), "");
});
test("texto: los montos se dicen en colones", () => {
  const casos = [["Cuesta ₡25 000.", "Cuesta 25 000 colones."], ["₡1.500.000,00 en total", "1.500.000 colones en total."],
    ["Entre ₡15 000 - ₡25 000", "Entre 15 000 colones a 25 000 colones."], ["₡8 000/hora", "8 000 colones por hora."],
    ["₡25 000 colones", "25 000 colones."], ["₡2 millones", "2 millones de colones."], ["₡5 000 de adelanto", "5 000 colones de adelanto."], ["Son $50", "Son 50 dólares."],
    ["₡25 000 3 cuartos", "25 000 colones 3 cuartos."]];
  for (const [de, a] of casos) assert.equal(T.textoParaLeer(de, "es"), a);
  assert.equal(T.textoParaLeer("From ₡15,000 – ₡25,000/hour", "en"), "From 15,000 colones to 25,000 colones per hour.");
});
test("texto: cada línea de una lista es una frase y los números normales quedan igual", () => {
  assert.equal(T.textoParaLeer("Hay tres:\n- Plomería\n• Pintura · interior\n2. ¿Otra?", "es"), "Hay tres: Plomería. Pintura, interior. ¿Otra?");
  assert.equal(T.textoParaLeer("Llame al 8888-1234 a las 10:30", "es"), "Llame al 8888-1234 a las 10:30.");
});
test("texto: lo largo se corta en una frase y nunca pasa del máximo", () => {
  assert.equal(T.recortarLectura("Corto.", "es"), "Corto.");
  for (const [lang, resto] of [["es", "El resto está en la pantalla."], ["en", "The rest is on the screen."]]) for (const base of ["Una frase cualquiera. ", "palabra ", "x"]) {
    const r = T.recortarLectura(base.repeat(900).trim(), lang);
    assert.ok(r.length <= T.LECTURA_MAX && r.length > 500, `${base}: ${r.length}`);
    assert.ok(r.endsWith(". " + resto), r.slice(-60));
  }
});
test("el peor día cuesta 72 centavos", () => assert.ok((T.LECTURA_MAX * T.LECTURA_TOPE_DIARIO * 0.03) / 1000 <= 0.7201));

// The route with its server pieces replaced.
const url = (codigo) => "data:text/javascript;base64," + Buffer.from(codigo).toString("base64");
const fuente = readFileSync("src/app/api/asistente/lectura/route.ts", "utf8");
const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText
  // The paid voice is off in the app; its own tests turn it on.
  .replace("if (!LECTURA_CON_SERVIDOR)", "if (globalThis.__apagada)")
  .replace('"@/lib/rate-limit"', JSON.stringify(url("export const enforceRateLimit=(r,b,l)=>globalThis.__lectura.limite(b,l);export const enforceRateLimitKey=(k,l)=>globalThis.__lectura.limite(k,l);")))
  .replace('"@/lib/api-errors"', JSON.stringify(url('export const idiomaDeLaPeticion=()=>"es";')))
  .replace('"@/lib/voz/texto-para-leer"', JSON.stringify(pathToFileURL("src/lib/voz/texto-para-leer.ts").href))
  .replace('"@opennextjs/cloudflare"', JSON.stringify(url("export const getCloudflareContext=()=>({env:{AI:globalThis.__lectura.ai}});")));
const { POST } = await import(url(js));
function montar({ niega = "", falla = false } = {}) {
  const m = { limites: [], pedidos: [] };
  globalThis.__lectura = {
    limite: async (b, l) => { m.limites.push([b.split(":")[0], l]); return b.split(":")[0] === niega ? new Response("{}", { status: 429 }) : null; },
    ai: { run: async (...a) => { m.pedidos.push(a); return falla ? new Response("x", { status: 500 }) : new Response("mp3"); } },
  };
  return m;
}
const llamar = (cuerpo, origin = "https://x.test") => POST(new Request("https://x.test/api/asistente/lectura", { method: "POST", headers: { origin, host: "x.test" }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }));

test("ruta: devuelve el audio con la voz del idioma y sin guardar", async () => {
  const m = montar();
  const r = await llamar({ text: "**Hola** ₡5 000", lang: "es" });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "audio/mpeg");
  assert.match(r.headers.get("cache-control"), /no-store/);
  assert.deepEqual(m.pedidos[0], ["@cf/deepgram/aura-2-es", { text: "Hola 5 000 colones.", speaker: "aquila", encoding: "mp3" }, { returnRawResponse: true }]);
  assert.deepEqual(m.limites, [["asistente-lectura", 6], ["asistente-lectura-dia", 20], ["asistente-lectura-global", 40]]);
  await llamar({ text: "Hi", lang: "en" });
  assert.equal(m.pedidos[1][0], "@cf/deepgram/aura-2-en");
});
test("ruta: ningún rechazo llega a cobrarse", async () => {
  const casos = [[{ niega: "asistente-lectura" }, { text: "Hola" }, 429], [{ niega: "asistente-lectura-dia" }, { text: "Hola" }, 429], [{ niega: "asistente-lectura-global" }, { text: "Hola" }, 503],
    [{}, { text: "👍" }, 400], [{}, "no es json", 400], [{}, "null", 400], [{}, "x".repeat(40_000), 413]];
  for (const [opciones, cuerpo, status] of casos) {
    const m = montar(opciones);
    assert.equal((await llamar(cuerpo)).status, status);
    assert.equal(m.pedidos.length, 0);
  }
  const m = montar();
  assert.equal((await llamar({ text: "Hola" }, "https://otro.test")).status, 403);
  assert.equal(m.limites.length, 0);
  montar({ falla: true });
  const error = console.error; console.error = () => {};
  try { assert.equal((await llamar({ text: "Hola" })).status, 503); } finally { console.error = error; }
});

// The one reading at a time.
const paso = () => new Promise((r) => setImmediate(r));
function lector() {
  const m = { log: [], pedidos: [], sonando: 0, relojes: [], reloj: 0 };
  const voz = (nombre) => { m.log.push(nombre); m.sonando++; assert.ok(m.sonando <= 1, "dos voces a la vez"); let viva = true; return () => { if (viva) { viva = false; m.sonando--; } }; };
  m.l = crearLector({
    preparar: () => m.log.push("preparar"),
    pedir: (texto) => new Promise((listo, error) => m.pedidos.push({ texto, listo, error })),
    sonar: (b, fin, falla) => { m.fin = fin; m.falla = falla; return voz("audio"); },
    hablar: (t, l, fin) => { m.fin = fin; return voz("telefono"); },
    ahora: () => m.reloj,
    esperar: (ms) => new Promise((r) => { assert.equal(ms, ESPERA_SERVIDOR_MS); m.relojes.push(r); }),
  });
  return m;
}
const clip = new Blob(["a"]);

test("lector: prepara dentro del toque, suena y al repetir usa el audio guardado", async () => {
  const m = lector();
  m.l.tocar("a", "Hola", "es");
  assert.deepEqual(m.log, ["preparar"]);
  assert.deepEqual(m.l.estado(), { id: "a", fase: "esperando" });
  m.pedidos[0].listo(clip); await paso();
  assert.equal(m.l.estado().fase, "leyendo");
  m.fin();
  assert.equal(m.l.estado().fase, "quieto");
  m.l.tocar("a", "Hola", "es");
  assert.equal(m.l.estado().fase, "leyendo");
  assert.equal(m.pedidos.length, 1);
  m.l.tocar("a", "Hola", "es");
  assert.equal(m.l.estado().fase, "quieto");
  assert.equal(m.sonando, 0);
});
test("lector: otro mensaje corta el anterior y lo que llega tarde no suena", async () => {
  const m = lector();
  m.l.tocar("a", "Uno", "es"); m.l.tocar("b", "Dos", "es");
  m.pedidos[0].listo(clip); await paso();
  assert.deepEqual(m.l.estado(), { id: "b", fase: "esperando" });
  assert.equal(m.sonando, 0);
  m.pedidos[1].listo(clip); await paso();
  m.l.tocar("a", "Uno", "es");
  assert.equal(m.pedidos.length, 2);
  assert.equal(m.sonando, 1);
  m.l.detener();
  assert.equal(m.sonando, 0);
});
test("lector: detener y tocar otra vez mientras llega no paga dos veces", async () => {
  const m = lector();
  m.l.tocar("a", "Uno", "es"); m.l.tocar("a", "Uno", "es"); m.l.tocar("a", "Uno", "es");
  assert.equal(m.pedidos.length, 1);
  m.pedidos[0].listo(clip); await paso();
  assert.deepEqual(m.log.filter((x) => x === "audio"), ["audio"]);
});
test("lector: sin servidor, lento o rechazado sigue la voz del teléfono", async () => {
  for (const caso of ["error", "lento", "rechazado", "no suena"]) {
    const m = lector();
    m.l.tocar("a", "Uno", "es");
    if (caso === "error") m.pedidos[0].error(new Error("red"));
    if (caso === "lento") m.relojes[0]();
    if (caso === "rechazado") m.pedidos[0].listo("rechazado");
    if (caso === "no suena") { m.pedidos[0].listo(clip); await paso(); m.falla(); }
    await paso();
    assert.equal(m.log.at(-1), "telefono", caso);
    assert.equal(m.sonando, 1);
    if (caso === "lento") { m.pedidos[0].listo(clip); await paso(); assert.equal(m.log.at(-1), "telefono"); m.l.detener(); m.l.tocar("a", "Uno", "es"); assert.equal(m.log.at(-1), "audio"); assert.equal(m.pedidos.length, 1); }
    if (caso === "rechazado") { m.l.tocar("b", "Dos", "es"); assert.equal(m.log.at(-1), "telefono"); assert.equal(m.pedidos.length, 1); m.reloj = 6 * 60_000; m.l.tocar("c", "Tres", "es"); assert.equal(m.pedidos.length, 2); }
  }
});

// Owner, 2026-12-27: free and without another service that can fail.
test("apagada: la ruta no cobra y el teléfono lee dentro del toque", async () => {
  assert.equal(T.LECTURA_CON_SERVIDOR, false);
  assert.match(fuente, /if \(!LECTURA_CON_SERVIDOR\) return falla\(503/);
  const m = montar();
  globalThis.__apagada = true;
  try { assert.equal((await llamar({ text: "Hola" })).status, 503); } finally { globalThis.__apagada = false; }
  assert.deepEqual([m.pedidos.length, m.limites.length], [0, 0]);
  const log = [];
  let fin;
  const l = crearLector({ preparar: () => log.push("preparar"), sonar: () => assert.fail("no hay audio"), hablar: (t, lang, f) => { log.push(t + lang); fin = f; return () => log.push("alto"); }, ahora: () => 0, esperar: () => assert.fail("no espera") });
  l.tocar("a", "Hola", "es");
  assert.deepEqual(log, ["Holaes"]);
  assert.equal(l.estado().fase, "leyendo");
  fin();
  assert.equal(l.estado().fase, "quieto");
});
test("voz del teléfono: la más natural, latina antes que de España y nunca las de broma", () => {
  const v = (name, lang, mas = {}) => ({ name, lang, default: false, ...mas });
  const elige = (...voces) => vozDelTelefono(voces, "es")?.name;
  assert.equal(elige(v("Eddy (Spanish (Mexico))", "es-MX", { default: true }), v("Mónica", "es-ES"), v("Paulina", "es-MX")), "Paulina");
  assert.equal(elige(v("Paulina", "es-MX"), v("Juan (Enhanced)", "es-MX")), "Juan (Enhanced)");
  assert.equal(elige(v("Microsoft Dalia Online (Natural)", "es-MX"), v("Microsoft Juan Online (Natural)", "es-CR")), "Microsoft Juan Online (Natural)");
  assert.equal(elige(v("español España", "es_ES"), v("español Estados Unidos", "es_US")), "español Estados Unidos");
  assert.equal(elige(v("Mónica", "es-ES"), v("Samantha", "en-US")), "Mónica");
  assert.equal(elige(v("Eddy", "es-MX")), "Eddy");
  assert.equal(elige(v("Samantha", "en-US")), undefined);
  assert.equal(vozDelTelefono([v("Daniel", "en-GB"), v("Samantha", "en-US")], "en").name, "Samantha");
});
