// Run: node --test tests/direct-chat/puerta-de-avisos.test.mjs
// The one door of the notices (docs/infra/puerta-de-avisos.md). `_avisos-de-antes.json` is what every place of the server stored, queued for the
// phone and e-mailed before the door, written down by running these same cases on the version of before (4bc2d5b2). Never a hosted database.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { ANA, antes, base, BETO, cargar, CASOS, client, correr } from "./_avisos.mjs";

console.error = console.warn = () => {};
const app = await cargar(), pg = await base(), ANTES = antes();
after(() => pg.close());

test("every notice is the same as before the door: person, type, words, link, phone and e-mail", async () => {
  assert.deepEqual(Object.keys(ANTES).sort(), Object.keys(CASOS).sort());
  for (const nombre of Object.keys(CASOS)) {
    const { avisos, cola, correos } = await correr(app, pg, nombre);
    assert.deepEqual({ avisos, cola, correos }, { avisos: ANTES[nombre].avisos, cola: ANTES[nombre].cola, correos: ANTES[nombre].correos }, nombre);
  }
});
