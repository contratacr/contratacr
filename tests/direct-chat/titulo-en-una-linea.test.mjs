import test from "node:test";
import assert from "node:assert/strict";
import { headlineVersions } from "../../src/lib/search/results-headline.ts";

test("the results title has shorter versions, all true", () => {
  assert.deepEqual(headlineVersions("46 electricistas en Costa Rica"), ["46 electricistas en Costa Rica", "46 electricistas", "46 resultados"]);
  assert.deepEqual(headlineVersions("1 técnico en refrigeración en San José"), ["1 técnico en refrigeración en San José", "1 técnico en refrigeración", "1 resultado"]);
  assert.deepEqual(headlineVersions("1,240 plumbers in San José"), ["1,240 plumbers in San José", "1,240 plumbers", "1,240 results"]);
  assert.deepEqual(headlineVersions("12 resultados en esta zona"), ["12 resultados en esta zona", "12 resultados"]);
  assert.deepEqual(headlineVersions("No hay en esta zona · los más cercanos, hasta 20 km"), ["No hay en esta zona · los más cercanos, hasta 20 km", "No hay en esta zona"]);
});
