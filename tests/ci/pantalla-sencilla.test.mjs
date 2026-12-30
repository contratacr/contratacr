// The simple screen of Mi negocio («Modo sencillo») has to work whole the day its business is in its Durable Object (docs/infra/negocio-en-objetos.md, section 7). This reads the code
// of its screens. If it fails for a route: connect it (`object` in src/lib/pro/core/routes.ts), or write it in the list of that section, in its place by importance.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

// Without packages: this step of CI runs before they are installed.
const { ASKED_BY_HAND, BY_HAND, HIDDEN, SCREENS, simpleRoutes } = await import("../../scripts/ci/simple-screen-routes.mjs"), { placeOf } = await import("../../src/lib/pro/core/routes.ts");
const root = new URL("../../", import.meta.url), text = (path) => readFileSync(new URL(path, root), "utf8"), routes = simpleRoutes();
const written = (path, name) => existsSync(new URL(path, root)) && new RegExp(`^(?:export )?(?:const|function|async function) ${name}\\b`, "m").test(text(path));

test("no simple screen asks a route that waits, but for the ones that the document says", () => {
  const doc = text("docs/infra/negocio-en-objetos.md"), from = doc.indexOf("**Lo que le falta a la pantalla sencilla"), to = doc.indexOf("No cuentan las secciones", from); assert.ok(from > 0 && to > from);
  const said = doc.slice(from, to).split("\n").filter((l) => l.startsWith("|")).flatMap((l) => [...l.split("|")[2].matchAll(/`([a-z0-9/-]+)`/g)].map((m) => m[1]));
  const waiting = [...routes.keys()].filter((r) => placeOf(`/api/pro/${r}`) === "waits");
  assert.equal(said.length, new Set(said).size, "one is there twice");
  assert.deepEqual(waiting.filter((r) => !said.includes(r)), [], "a simple screen asks it, and with the switch on it says that it could not");
  assert.deepEqual(said.filter((r) => !waiting.includes(r)), [], "in the list, and it does not wait any more: take it out");
});

test("a business in its object is not offered what its screen could not do", () => {
  const waits = (r) => placeOf(`/api/pro/${r}`) === "waits", left = simpleRoutes(waits);
  assert.deepEqual([...left].filter(([r]) => waits(r)).map(([r, { way }]) => `${r}: ${way.join(" > ")}`), [], "hide it with `has('route')` (src/components/pro/use-has-route.ts)");
  // What waits for nothing is still there, and whatever is hidden by hand says it with its route.
  for (const r of ["agenda", "work-tasks", "invoice-drafts", "file-versions", "lead-center"]) assert.ok(left.has(r), r);
  for (const [way, why] of Object.entries({ ...BY_HAND, ...ASKED_BY_HAND })) { const code = text(`src/components/pro/${way.split("#")[0].replace("pro-reports-extra", "pro-reports")}`), said = /`(has\('[^']+'\))`/.exec(why)?.[1] ?? "REPORT_ROUTES"; assert.ok(code.includes(said), `${way}: ${said}`); }
  assert.match(text("src/lib/pro/pro-space-profile.ts"), /enSuObjeto:there===true/, "the page says it with its first data");
});

test("the way through the screens is still the one that the code has", () => {
  for (const [path, name] of Object.values(SCREENS).flat()) assert.ok(written(path, name), `a screen: ${path} ${name}`);
  for (const key of Object.keys(HIDDEN)) { const [file, name] = key.split("#"); assert.ok(written(`src/components/pro/${file}`, name), `what the simple mode hides: ${key}`); }
  // If the reading stops short, there is nothing to compare: these are asked for sure.
  for (const r of ["agenda", "catalog", "work-tasks", "projects-hub", "invoice-drafts", "private-estimates", "lead-center", "expenses", "notifications", "invoice-delivery", "work-messages", "payment-plan"]) assert.ok(routes.has(r), r);
  assert.ok(!routes.has("work-takeoffs"), "a hidden section");
});
