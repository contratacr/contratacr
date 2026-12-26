import assert from "node:assert/strict";
import test from "node:test";
import { casosConFoto, casosSinFoto } from "../../src/lib/moderation/foto-de-caso-reglas.ts";

const casos = [{ id: "1", title: "Cocina", photos: ["a", "b"] }, { id: "2", title: "Baño", photos: ["c"] }, { url: "d" }];

test("a photo taken down leaves the success story too; the story keeps its text and its other photos", () => {
  assert.deepEqual(casosSinFoto(casos, "a"), [{ id: "1", title: "Cocina", photos: ["b"] }, casos[1], casos[2]]);
  assert.deepEqual(casosSinFoto(casos, "c")[1], { id: "2", title: "Baño", photos: [] });
  assert.deepEqual(casosSinFoto(casos, "d"), casos.slice(0, 2));
  assert.deepEqual(casos[0].photos, ["a", "b"]);
});

test("nothing is written when the photo is not in the stories", () => {
  for (const items of [null, undefined, [], casos]) assert.equal(casosSinFoto(items, "z"), null);
});

test("a photo put back is seen again, once", () => {
  assert.deepEqual(casosConFoto(casosSinFoto(casos, "a"), "a").at(-1), { url: "a" });
  assert.equal(casosConFoto(casos, "a"), null);
  assert.equal(casosConFoto([], "a"), null);
});
