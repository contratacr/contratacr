import test from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./_carga.mjs";
const cargado = cargar(new URL("../../", import.meta.url));
const { cantonDelPunto, pideCercania, preguntaPorZona } = await cargado("lib/asistente/cerca-de-mi.ts");
const { lugarDe, lugarEnFrase } = await cargado("lib/asistente/tools/buscar/entender.ts");

test("cerca de mí: el punto se vuelve cantón y fuera del país no hay lugar", () => {
  const casos = { "Escazú, San José": [9.9189, -84.1399], "Atenas, Alajuela": [9.9791, -84.3786], Alajuela: [10.0163, -84.2116], "San José": [9.9333, -84.0833], Heredia: [9.9981, -84.1198], "Pérez Zeledón, San José": [9.3728, -83.7034], "Santa Cruz, Guanacaste": [10.2993, -85.8408], Limón: [9.9907, -83.0360], "Curridabat, San José": [9.9140, -84.0340] };
  for (const [lugar, [lat, lng]] of Object.entries(casos)) assert.equal(cantonDelPunto(lat, lng), lugar);
  assert.equal(cantonDelPunto(25.76, -80.19), null);
  for (const t of ["Ferreterías cerca de mí", "plomero por aquí", "vets near me"]) assert.ok(pideCercania(t));
  assert.ok(!pideCercania("plomero cerca de Heredia"));
  assert.ok(preguntaPorZona(["San José", "Alajuela", "Heredia", "Limón"]));
  assert.ok(preguntaPorZona(["San José", "Alajuela", "Heredia", "Limón"].map((p) => ({ label: p, text: p }))));
});

test("un cantón con su provincia al lado es el cantón, no toda la provincia", () => {
  for (const t of ["Ferreterías cerca de mí, en Escazú, San José", "plomero en Escazú, San José", "busco soda en Barva de Heredia", "vets near me, in Atenas, Alajuela"]) assert.ok(lugarEnFrase(t).lugar.cantonId, t);
  assert.equal(lugarDe("Escazú, San José").canton, "Escazú");
  assert.equal(lugarDe("Barva de Heredia").canton, "Barva");
  assert.equal(lugarDe("San José").cantonId, null);
  assert.equal(lugarEnFrase("plomero en San José").lugar.cantonId, null);
  // The central canton is called like its province: the province.
  assert.equal(lugarEnFrase("sodas cerca de mí, en Alajuela").lugar.provincia, "Alajuela");
});
