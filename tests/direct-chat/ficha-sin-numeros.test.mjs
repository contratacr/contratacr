import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../src/app/[locale]/profesionales/[slug]/page.tsx", import.meta.url), "utf8");

// The page and /api/professionals/[slug] follow the same contact rules.
test("the profile page follows the contact rules of its API", () => {
  assert.match(page, /const ficha = leida && redactContact\(leida, conCuenta\);/);
  assert.doesNotMatch(page, /fichaInicial=\{(?!ficha\})/);
  assert.equal(page.match(/\bleida\b/g).length, 3, "the unredacted profile is used nowhere else");
});
