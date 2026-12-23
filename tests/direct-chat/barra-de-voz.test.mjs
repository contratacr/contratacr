import test from "node:test";
import assert from "node:assert/strict";
import { limpiarDictado } from "../../src/lib/voz/texto-dictado.ts";
import { portadaPrimero } from "../../src/lib/portada-del-perfil.ts";

test("dictado: lo que el modelo inventa en silencio no llega a la caja", () => {
  assert.equal(limpiarDictado(" Necesito  un plomero. "), "Necesito un plomero.");
  for (const t of ["¡Gracias por ver el video!", "Subtítulos realizados por la comunidad", "Thanks for watching!", "", null]) assert.equal(limpiarDictado(t), "");
  assert.equal(limpiarDictado("Gracias por ver mi caso, necesito ayuda"), "Gracias por ver mi caso, necesito ayuda");
});
test("portada: la foto elegida va primero y no se pierde nada", () => {
  const casos = [{ id: "a", photos: ["1", "2"] }, { id: "b", photos: ["3", "4"] }];
  const nuevo = () => ({ id: "n", photos: ["9"] });
  assert.deepEqual(portadaPrimero(casos, "4", nuevo), [{ id: "b", photos: ["4", "3"] }, { id: "a", photos: ["1", "2"] }]);
  assert.deepEqual(portadaPrimero(casos, "9", nuevo), [{ id: "n", photos: ["9"] }, ...casos]);
});
