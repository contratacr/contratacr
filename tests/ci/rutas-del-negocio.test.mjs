// Every route of /api/pro has a place chosen for the day its business goes to its Durable Object (src/lib/pro/core/routes.ts, docs/infra/negocio-en-objetos.md, section 7).
// If this fails for a new route: add it to that list. `object` if it asks the object, `stays` if nothing of it hangs from a client or a job, `waits` if something does, `none`
// if there is nothing to move.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// Without esbuild: this step of CI runs before the packages are installed.
const { placeOf, ROUTES } = await import("../../src/lib/pro/core/routes.ts");
const root = new URL("../../src/app/api/pro/", import.meta.url), here = readdirSync(root, { recursive: true }).map(String).filter((f) => /(^|\/)route\.tsx?$/.test(f)).map((f) => f.replace(/\/?route\.tsx?$/, "")).sort();
const text = (name) => { for (const end of ["ts", "tsx"]) try { return readFileSync(new URL(`${name}/route.${end}`, root), "utf8"); } catch { /* the other one */ } return ""; };

test("every route is in the list once, and nothing else is", () => {
  assert.deepEqual(here.filter((r) => !ROUTES.has(r)), [], "without a place: src/lib/pro/core/routes.ts");
  assert.deepEqual([...ROUTES.keys()].filter((r) => !here.includes(r)), [], "in the list, and not there any more");
  const names = [...readFileSync(new URL("../../src/lib/pro/core/routes.ts", import.meta.url), "utf8").matchAll(/^ {2}\w+: `([^`]*)`/gm)].flatMap((m) => m[1].split(/\s+/)); assert.equal(names.length, new Set(names).size, "one is there twice");
});

test("one that asks the object has a way to it, and a door that nobody knows is closed", () => {
  for (const [name, place] of ROUTES) if (place === "object") assert.match(text(name), /\bbusinessDb\(|\bproApiAccess\(|\bproActor\(|\brouteDb\(|\bleftInBusiness\(/, name);
  assert.equal(placeOf("/api/pro/agenda"), "object"); assert.equal(placeOf("/api/pro/sub-portal/files/"), "waits"); assert.equal(placeOf("/api/pro/not-written-down"), "waits"); assert.equal(placeOf("/api/quotes"), null); assert.equal(placeOf("/api/problems"), null);
});

test("the document says how many there are of each", () => {
  const doc = readFileSync(new URL("../../docs/infra/negocio-en-objetos.md", import.meta.url), "utf8");
  for (const place of new Set(ROUTES.values())) assert.match(doc, new RegExp(`\\| \`${place}\` \\| ${[...ROUTES.values()].filter((p) => p === place).length} \\|`), `section 7: ${place}`);
});
