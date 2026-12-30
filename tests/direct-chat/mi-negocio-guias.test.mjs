import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { guides, guideAreas, findGuides, guideText, TRAINING_LESSON_KEYS } from "../../src/lib/pro/help-content.ts";
import { companyViews } from "../../src/lib/pro/company-views.ts";

// «Guías» of «Mi negocio»: what a guide says has to be on the screens. Pure data and source, no server.
const walk = (dir) => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) ? [path] : []; });
const screens = ["src/components/pro", "src/lib/pro", "src/app/[locale]/dashboard/profesional"].flatMap(walk).filter((path) => !path.endsWith("help-content.ts")).map((path) => readFileSync(path, "utf8")).join("\n") + readFileSync("messages/es.json", "utf8") + readFileSync("messages/en.json", "utf8");
const texts = (guide) => [guide.title, ...guide.steps, ...(guide.note ? [guide.note] : [])];
const names = (text) => [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

test("every guide is short, in both languages, and of a section that has some", () => {
  assert.equal(new Set(guides.map((guide) => guide.key)).size, guides.length);
  for (const guide of guides) {
    assert.ok(guide.steps.length >= 2 && guide.steps.length <= 4, guide.key);
    for (const copy of texts(guide)) for (const text of [copy.es, copy.en]) {
      assert.ok(text && text.length <= 130, `${guide.key}: ${text}`);
      assert.doesNotMatch(text, /[«»“”…—–]|Próximamente|coming soon|\bPro\b|QuickBooks|factura(?:ción)? electrónica|enlace de pago/i, guide.key);
    }
  }
  for (const area of Object.keys(guideAreas)) assert.ok(guides.some((guide) => guide.area === area), area);
});

test("a name between quotes is written like that in a screen, in its language", () => {
  for (const guide of guides) for (const copy of texts(guide)) {
    assert.equal(names(copy.es).length, names(copy.en).length, `${guide.key}: ${copy.es}`);
    for (const name of [...names(copy.es), ...names(copy.en)]) assert.ok(["'", '"', "`", ">"].some((open) => screens.includes(open + name)), `${guide.key}: "${name}"`);
  }
});

test("a guide opens a place that exists, and no video is shown before it is recorded", () => {
  const tabs = new Set(["pro_leads", "pro_clients", "pro_agenda", "quotes", "pro_projects", "pro_tasks", "pro_hours", "pro_billing", "pro_expenses", "pro_reports", "pro_inventory", "pro_team", "pro_editions", "pro_notifications", "pro_company"]);
  for (const guide of guides) {
    assert.ok(tabs.has(guide.go.tab), guide.key);
    if (guide.go.tab === "pro_company") assert.ok(companyViews.includes(guide.go.params?.empresa), guide.key);
    if (guide.video) assert.match(guide.video.es, /^https:\/\//, guide.key);
  }
});

test("the search reads titles and steps without accents, and the simple mode lists what its menu has", () => {
  for (const [query, language, key] of [["cotizacion", "es", "quote"], ["QUOTE", "en", "quote"], ["cuotas", "es", "payment_plan"], ["wasap no existe", "es", null]]) {
    const found = findGuides(query, language, false).map((guide) => guide.key);
    if (key) assert.ok(found.includes(key), query); else assert.deepEqual(found, []);
  }
  const simple = findGuides("", "es", true);
  assert.ok(simple.length >= 10 && simple.length < guides.length && simple.every((guide) => !guide.avanzado));
  const said = (key, language) => guideText(guides.find((guide) => guide.key === key).steps[0], language, true);
  assert.match(said("project", "es"), /^En Trabajos toque/);
  assert.match(said("invoice", "en"), /^In Invoices and payments tap/);
});

test("the marks of the old training stay valid for their route", () => assert.equal(TRAINING_LESSON_KEYS.length, 6));
