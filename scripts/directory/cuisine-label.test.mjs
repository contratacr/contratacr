// Run: node --test scripts/directory/
// Cuisine labels on place pages and result rows (section-filters.ts, QA 2026-11-28: «italiana» showed as the raw lowercase slug).
import test from "node:test";
import assert from "node:assert/strict";
const { cuisineLabel, cuisineLabels } = await import("../../src/lib/directory/section-filters.ts");

test("known slugs use the localized label with a capital letter", () => {
  assert.equal(cuisineLabel("italiana", false), "Italiana");
  assert.equal(cuisineLabel("italiana", true), "Italian");
  assert.equal(cuisineLabel("comida-tipica", false), "Comida típica");
  assert.equal(cuisineLabel(" Italiana ", false), "Italiana");
});

test("unknown slugs are capitalized with dashes as spaces", () => {
  assert.equal(cuisineLabel("tailandesa", false), "Tailandesa");
  assert.equal(cuisineLabel("comida-coreana", true), "Comida coreana");
});

test("duplicates collapse after labelling", () => {
  assert.deepEqual(cuisineLabels(["italiana", "Italiana", "pizza"], false), ["Italiana", "Pizza"]);
});
