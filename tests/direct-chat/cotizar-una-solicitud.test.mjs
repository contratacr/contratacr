// Run: node --test tests/direct-chat/cotizar-una-solicitud.test.mjs
// The PDF quote started from a request: what it already brings, and that sending it again after a failure sends one message. Nothing leaves this file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bundle } from "./_propuestas.mjs";

const app = await bundle("export * from './src/lib/projects/cotizar-solicitud';");
const vista = { title: "Plomería: fuga de agua", answers: [{ id: "a", label: "¿Dónde está?", value: "Cocina" }, { id: "b", label: "Cuándo", value: "Hoy" }] };
const quote = { id: "q", quote_number: 7, public_code: "abcdef123456", title: "Fuga", items: [{ description: "Fuga", quantity: 1, unit_price: 25000 }], tax_mode: "incluido", subtotal: 22124, tax_amount: 2876, total: 25000, professional_name: "Beto" };
const pdf = new Blob(["%PDF-1.4"], { type: "application/pdf" });

test("it starts with what the request says, without a price and without anybody's contact", () => {
  const d = app.cotizacionDesdeSolicitud(vista, "es");
  assert.deepEqual([d.title, d.rows], [vista.title, [{ description: vista.title, quantity: "1", unit_price: "" }]]); assert.equal(d.notes, "Según su solicitud:\n¿Dónde está? Cocina\nCuándo: Hoy");
  assert.deepEqual([d.clientName, d.clientPhone, d.clientEmail, d.cedula], ["", "", "", ""]); assert.equal(app.cotizacionDesdeSolicitud({ title: "X", answers: [] }, "en").notes, "");
  const many = app.cotizacionDesdeSolicitud({ title: "X", answers: Array.from({ length: 60 }, (_, i) => ({ id: `${i}`, label: `Pregunta ${i}`, value: "respuesta completa" })) }, "es").notes;
  assert.ok(many.length <= 1000); assert.ok(many.split("\n").slice(1).every((l) => l.endsWith("respuesta completa")));
});

test("the proposal takes its total, never dollars as colones", () => {
  assert.equal(app.propuestaConCotizacion(quote, "es").precio, "25000"); assert.equal(app.propuestaConCotizacion({ ...quote, items: [{ ...quote.items[0], currency: "USD" }] }, "es").precio, "");
  assert.match(app.propuestaConCotizacion(quote, "en").mensaje, /^I sent you quote .*PDF/);
});

test("a retry goes on from where it failed, with the same key, and one message arrives", async () => {
  for (const failsAt of [1, 2, 3]) {
    const asked = [], arrived = new Set(); let n = 0;
    const pedir = async (url, init) => {
      n++; const body = init.body instanceof FormData ? "file" : JSON.parse(init.body); asked.push([url, body]);
      if (body.sendKey) arrived.add(body.sendKey);
      if (n === failsAt) throw new Error("sin conexión");
      return Response.json(body === "file" ? { attachment: { url: "x" } } : { ok: true, conversationId: "c1" });
    };
    const envio = { llave: "k1" }, go = () => app.enviarCotizacionPorMensajes({ quote, professionalId: "p", projectId: "s", pdf, locale: "es", envio, pedir });
    assert.deepEqual(await go(), { enviada: false }); assert.deepEqual(await go(), { enviada: true });
    assert.equal(asked.length, 4, "what was done is not repeated"); assert.deepEqual([...arrived], ["k1"]);
    const last = asked.at(-1)[1]; assert.deepEqual([last.conversationId, last.attachmentUrls], ["c1", [{ url: "x" }]]); assert.match(last.message, /cotización.*"Fuga"\. Total: .*25/); assert.deepEqual(asked[0], ["/api/direct-chat", { professionalId: "p", projectId: "s", openConversation: true }]);
  }
});

test("what the server says is told as it is", async () => {
  const pedir = async () => Response.json({ error: "Esta conversación está bloqueada." }, { status: 403 });
  assert.deepEqual(await app.enviarCotizacionPorMensajes({ quote, professionalId: "p", projectId: "s", pdf, locale: "es", envio: { llave: "k" }, pedir }), { enviada: false, error: "Esta conversación está bloqueada." });
});

test("it does not depend on the business tools, and is offered only to whoever can answer or was chosen", () => {
  for (const f of ["src/components/projects/cotizar-solicitud.tsx", "src/lib/projects/cotizar-solicitud.ts"]) assert.doesNotMatch(readFileSync(f, "utf8"), /lib\/pro\/|components\/pro\/|PRO_/);
  assert.match(readFileSync("src/components/projects/solicitud-propuestas.tsx", "utf8"), /vista\.viewer === "pro" && !vista\.sinPermiso && vista\.professionalId && \(recibe \|\| \(own\?\.status === "accepted" && vista\.status === "in_progress"\)\)/);
});
