import test from "node:test";
import assert from "node:assert/strict";
import { unirDictado } from "../../src/lib/voz/unir-dictado.ts";
import { portadaPrimero } from "../../src/lib/portada-del-perfil.ts";

test("dictado: Android repite la frase entera en cada trozo y no se duplica", () => {
  assert.equal(unirDictado(["quiero", "Quiero un", "quiero un plomero"]), "quiero un plomero");
  assert.equal(unirDictado(["Necesito un plomero.", " para mañana en Atenas"]), "Necesito un plomero. para mañana en Atenas");
  assert.equal(unirDictado(["una", "unas sillas"]), "una unas sillas");
  assert.equal(unirDictado(["", "  "]), "");
});
test("portada: la foto elegida va primero y no se pierde nada", () => {
  const casos = [{ id: "a", photos: ["1", "2"] }, { id: "b", photos: ["3", "4"] }];
  const nuevo = () => ({ id: "n", photos: ["9"] });
  assert.deepEqual(portadaPrimero(casos, "4", nuevo), [{ id: "b", photos: ["4", "3"] }, { id: "a", photos: ["1", "2"] }]);
  assert.deepEqual(portadaPrimero(casos, "9", nuevo), [{ id: "n", photos: ["9"] }, ...casos]);
});
