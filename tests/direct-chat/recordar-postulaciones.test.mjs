import assert from "node:assert/strict";
import test from "node:test";
import { agruparPorEmpleo, textoDelRecordatorio } from "../../src/lib/jobs/recordar-reglas.ts";

const fila = (id, jobId, extra = {}) => ({ id, jobId, title: "Cajero", owner: "ana", pro: false, conversationId: null, ...extra });

test("one reminder per job, with everyone who applied", () => {
  const r = agruparPorEmpleo([fila("a", "1"), fila("b", "1"), fila("c", "2", { owner: "luis", pro: true })], new Set());
  assert.deepEqual(r.map((x) => [x.jobId, x.owner, x.ids]), [["1", "ana", ["a", "b"]], ["2", "luis", ["c"]]]);
});

test("an application the employer already answered is not reminded; an answer of someone else does not count", () => {
  const filas = [fila("a", "1", { conversationId: "h1" }), fila("b", "1", { conversationId: "h2" })];
  assert.deepEqual(agruparPorEmpleo(filas, new Set(["h1:ana", "h2:otra"])).map((x) => x.ids), [["b"]]);
  assert.deepEqual(agruparPorEmpleo([filas[0]], new Set(["h1:ana"])), []);
});

test("the button opens the application, or the job when there are several", () => {
  const [una] = agruparPorEmpleo([fila("a", "1")], new Set());
  assert.equal(textoDelRecordatorio(una).ruta, "/empleos/mis-empleos?job=1&postulante=a");
  const [varias] = agruparPorEmpleo([fila("a", "1", { pro: true }), fila("b", "1", { pro: true })], new Set());
  assert.equal(textoDelRecordatorio(varias).ruta, "/dashboard/profesional?mode=offer&tab=jobs&job=1");
  assert.match(textoDelRecordatorio(varias).asunto, /2 postulaciones sin revisar en "Cajero"/);
});

test("a quote: the e-mail that did not go out, then one reminder after two days, and nothing once it is answered", async () => {
  const { queLeToca, sinAvisar } = await import("../../src/lib/notifications/faltaron-reglas.ts");
  const H = 3_600_000, ahora = Date.parse("2026-12-27T14:00:00Z"), hace = (h) => new Date(ahora - h * H).toISOString(), c = (h, contestada = false) => ({ id: "x", createdAt: hace(h), contestada });
  assert.equal(queLeToca(c(0.2), undefined, ahora), null, "still on its way");
  assert.equal(queLeToca(c(5), undefined, ahora), "correo");
  assert.equal(queLeToca(c(68), undefined, ahora), "correo", "never told: first the e-mail, not the reminder");
  assert.equal(queLeToca(c(5), hace(5), ahora), null);
  assert.equal(queLeToca(c(68), hace(2), ahora), null, "told two hours ago");
  assert.equal(queLeToca(c(50), hace(50), ahora), "recordatorio");
  assert.equal(queLeToca(c(50, true), undefined, ahora), null);
  assert.equal(queLeToca(c(200), undefined, ahora), null, "old news");
  assert.deepEqual(sinAvisar([{ id: "a" }, { id: "b" }], new Set(["a"])), [{ id: "b" }]);
});
