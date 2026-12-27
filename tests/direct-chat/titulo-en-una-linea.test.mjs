import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// The headline reads the names of the categories, which import each other without extension and through «@/».
registerHooks({
  resolve(spec, ctx, next) {
    const url = spec.startsWith("@/") ? new URL(`../../src/${spec.slice(2)}.ts`, import.meta.url) : spec.startsWith(".") && ctx.parentURL ? new URL(`${spec}.ts`, ctx.parentURL) : null;
    return next(url && existsSync(url) ? url.href : spec, ctx);
  },
});
const { categoryWhat, headlineVersions, nearHeadline, sectionWhat } = await import("../../src/lib/search/results-headline.ts");

test("the results title has shorter versions, all true", () => {
  assert.deepEqual(headlineVersions("46 electricistas en Costa Rica"), ["46 electricistas en Costa Rica", "46 electricistas", "46 resultados"]);
  assert.deepEqual(headlineVersions("1 técnico en refrigeración en San José"), ["1 técnico en refrigeración en San José", "1 técnico en refrigeración", "1 resultado"]);
  assert.deepEqual(headlineVersions("1,240 plumbers in San José"), ["1,240 plumbers in San José", "1,240 plumbers", "1,240 results"]);
  assert.deepEqual(headlineVersions("12 resultados en esta zona"), ["12 resultados en esta zona", "12 resultados"]);
  assert.deepEqual(headlineVersions("No hay en esta zona · los más cercanos, hasta 20 km"), ["No hay en esta zona · los más cercanos, hasta 20 km", "No hay en esta zona"]);
});

test("around a point the title says what is near, never the number of the whole country", () => {
  assert.equal(nearHeadline(sectionWhat("cafes", "x"), "Atenas", false).endsWith(" cerca de Atenas"), true);
  assert.equal(nearHeadline(categoryWhat("plomeria", "Plomería"), "Atenas", true), "Plumbers near Atenas");
  assert.equal(nearHeadline({ kind: "query", q: "pizza" }, null, false), '"pizza" cerca de usted');
  assert.doesNotMatch(nearHeadline(sectionWhat("cafes", "x"), "Atenas", false), /\d/);
  assert.deepEqual(headlineVersions("Farmacias cerca de Atenas"), ["Farmacias cerca de Atenas", "Farmacias"]);
});

test("a page with one type of business is counted with its own name", () => {
  assert.equal(nearHeadline(sectionWhat("cafes", "Cafeterías, panaderías y bares", { kind: "bakery" }), "Atenas", false), "Panaderías cerca de Atenas");
  assert.equal(nearHeadline(sectionWhat("cafes", "Coffee shops, bakeries and bars", { kind: "bakery" }, true), "Atenas", true), "Bakeries near Atenas");
});
