// Run: node --test tests/direct-chat/ronda-reglas.test.mjs
// What the round of the publications decides: hours, limits, who has to answer, and that turning it on writes to nobody about old things
// (docs/infra/reglas-de-publicaciones.md). Only functions, without a database.
import assert from "node:assert/strict";
import test from "node:test";
import { encendidas } from "../../src/lib/publications/reglas.ts";
import { correoDe, DIA, diaCR, enHorario, HORA, inicioDelDiaCR, leToca, porPersona, preguntarPorEmpleo, quienDebeContestar, vencioHaceNada } from "../../src/lib/publications/ronda-reglas.ts";

const AHORA = Date.parse("2027-01-20T16:00:00Z"), hace = (dias, horas = 0) => new Date(AHORA - dias * DIA - horas * HORA).toISOString(), SIEMPRE = AHORA - 365 * DIA;

test("only from 8 a.m. to 5 p.m. in Costa Rica, and the day is the one of there", () => {
  for (const [utc, si] of [["13:59", false], ["14:00", true], ["22:59", true], ["23:00", false], ["03:00", false]]) assert.equal(enHorario(Date.parse(`2027-01-20T${utc}:00Z`)), si, utc);
  assert.equal(diaCR(Date.parse("2027-01-21T05:59:00Z")), "2027-01-20"); assert.equal(diaCR(Date.parse("2027-01-21T06:00:00Z")), "2027-01-21");
  assert.equal(new Date(inicioDelDiaCR(Date.parse("2027-01-21T03:00:00Z"))).toISOString(), "2027-01-20T06:00:00.000Z");
});

test("a rule counts from the moment it was turned on", () => {
  const r = encendidas([{ rule: "jobs", state: "on", since: hace(1) }, { rule: "messages", state: "off", since: hace(9) }, { rule: "channel", state: "on", since: null }]);
  assert.deepEqual([...r], [["jobs", AHORA - DIA]]);
  assert.equal(leToca(hace(3), AHORA - DIA, 2 * DIA, AHORA), false, "it arrived before"); assert.equal(leToca(hace(3), SIEMPRE, 2 * DIA, AHORA), true);
  assert.equal(leToca(hace(1, 23), SIEMPRE, 2 * DIA, AHORA), false); assert.equal(leToca(null, SIEMPRE, 2 * DIA, AHORA), false);
});

test("a message: whoever did not read it, or read it and never answered; never the end of a conversation", () => {
  const h = { cliente: "c", profesional: "p", sinLeerCliente: 0, sinLeerProfesional: 1 }, m = (sender, dias, card) => ({ sender, at: hace(dias), card });
  assert.deepEqual(quienDebeContestar(h, [m("c", 3)], SIEMPRE, AHORA), { persona: "p", leido: false });
  assert.deepEqual(quienDebeContestar({ ...h, sinLeerProfesional: 0 }, [m("c", 3)], SIEMPRE, AHORA), { persona: "p", leido: true });
  assert.equal(quienDebeContestar({ ...h, sinLeerProfesional: 0 }, [m("c", 5), m("p", 4), m("c", 3)], SIEMPRE, AHORA), null, "read, and it was already being talked about");
  assert.deepEqual(quienDebeContestar(h, [m("c", 5), m("p", 4), m("c", 3)], SIEMPRE, AHORA), { persona: "p", leido: false });
  assert.deepEqual(quienDebeContestar({ ...h, sinLeerCliente: 2 }, [m("p", 3), m("p", 0)], SIEMPRE, AHORA), { persona: "c", leido: false }, "the first one that waits is the one that counts");
  assert.equal(quienDebeContestar(h, [m("c", 1)], SIEMPRE, AHORA), null); assert.equal(quienDebeContestar(h, [m("c", 3)], AHORA - 2 * DIA, AHORA), null); assert.equal(quienDebeContestar(h, [], SIEMPRE, AHORA), null);
  for (const card of ["proposal", "quote_request", "job_application"]) assert.equal(quienDebeContestar(h, [m("c", 3, card)], SIEMPRE, AHORA), null, card);
});

test("a job: seven days with an application nobody reviewed and nothing done by whoever published it", () => {
  const p = (dias, status = "submitted", cambio) => ({ status, created_at: hace(dias), updated_at: cambio === undefined ? hace(dias) : hace(cambio) }), si = (l, mov = [], desde = SIEMPRE) => preguntarPorEmpleo(l, mov, desde, AHORA);
  assert.equal(si([p(7)]), true); assert.equal(si([p(6)]), false); assert.equal(si([p(9), p(1)]), true, "a new one does not start the count again");
  assert.equal(si([p(9)], [hace(3)]), false, "edited, or wrote to somebody"); assert.equal(si([p(9)], [hace(20)]), true, "from before the application");
  assert.equal(si([p(9), p(9, "shortlisted", 2)]), false, "reviewed another one"); assert.equal(si([p(9), p(9, "withdrawn", 2)]), true, "that was the applicant");
  assert.equal(si([p(9, "reviewing")]), false); assert.equal(si([p(9)], [], AHORA - 8 * DIA), false, "it arrived before the rule");
});

test("a last day: from the next morning, a few days at most, and never one from before the rule", () => {
  assert.equal(vencioHaceNada("2027-01-20", SIEMPRE, AHORA), false, "today it still shows"); assert.equal(vencioHaceNada("2027-01-19", SIEMPRE, AHORA), true);
  assert.equal(vencioHaceNada("2027-01-15", SIEMPRE, AHORA), false); assert.equal(vencioHaceNada("2027-01-19", Date.parse("2027-01-20T06:00:00Z"), AHORA), true);
  assert.equal(vencioHaceNada("2027-01-19", Date.parse("2027-01-20T06:00:01Z"), AHORA), false); assert.equal(vencioHaceNada(null, SIEMPRE, AHORA), false);
});

test("one e-mail for each person, with everything of theirs, and nobody twice a day", () => {
  const a = (persona, ref) => ({ rule: "jobs", action: "x", ref, episodio: "", persona, frase: `Sobre ${ref}.`, boton: "Ver", ruta: `/${ref}` });
  const { envios, esperan } = porPersona([a("ana", "1"), a("luis", "2"), a("ana", "3"), a("eva", "4")], new Set(["luis"]));
  assert.deepEqual([...envios].map(([p, l]) => [p, l.map((x) => x.ref)]), [["ana", ["1", "3"]], ["eva", ["4"]]]); assert.equal(esperan, 1);
  const tope = porPersona([a("ana", "1"), a("eva", "4")], new Set(), 1); assert.deepEqual([tope.envios.size, tope.esperan], [1, 1]);
  assert.deepEqual(correoDe([a("ana", "1")]), { asunto: "Sobre 1", titular: "Sobre 1.", parrafos: [], boton: { texto: "Ver", ruta: "/1" }, enlaces: undefined });
  const varios = correoDe([a("ana", "1"), a("ana", "3")]); assert.match(varios.asunto, /2 asuntos/); assert.deepEqual(varios.enlaces.map((e) => e.ruta), ["/1", "/3"]);
});
