import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { llevaBotonDelAsistente, cabeceraLlevaAsistente } from "../../src/lib/asistente/donde-se-muestra.ts";
import { SERVICE_SEARCH_ALIASES } from "../../src/lib/data/service-search-aliases.ts";

test("Mi negocio lleva el mismo asistente que el resto de la app", () => {
  assert.equal(llevaBotonDelAsistente("/dashboard/pro"), true);
  assert.equal(cabeceraLlevaAsistente("/dashboard/pro", "pro_clients"), true);
  assert.equal(llevaBotonDelAsistente("/dashboard/pro/asistente"), false);
  assert.equal(existsSync("src/components/pro/assistant/pro-assistant-fab.tsx"), false);
  assert.match(readFileSync("src/components/pro/pro-panel-nav.tsx", "utf8"), /abrirVentanaDelAsistente\(null\)/);
});

test("buseta, microbús y minivan tienen categoría", () => {
  for (const palabra of ["buseta", "microbus", "minivan"]) assert.ok(SERVICE_SEARCH_ALIASES.transporte_privado.includes(palabra), palabra);
  assert.ok(SERVICE_SEARCH_ALIASES.alquiler_vehiculos.includes("alquiler de busetas"));
});
