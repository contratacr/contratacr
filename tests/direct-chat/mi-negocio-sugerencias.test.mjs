// Run: node --test tests/direct-chat/mi-negocio-sugerencias.test.mjs
// The rules of the home of «Mi negocio» (src/lib/pro/home-guide.ts): which suggestions are shown and what closing or using one teaches.
import test from "node:test";
import assert from "node:assert/strict";
import { IGNORED_DAYS, RULES, RULE_KEYS, STEPS, STEP_KEYS, chooseSuggestions, closeSuggestion, emptyMemory, memorySchema, openedSuggestion, readStepsCookie, showSuggestions, stepGo, stepsCookie, stepsLeft, stepsScope, suggestionCopy, suggestionId } from "../../src/lib/pro/home-guide.ts";

const row = (kind, id = "1", extra = {}) => ({ kind, id, name: "Ana", days: null, ...extra });
const TODAY = "2027-01-10";
const kinds = (rows) => rows.map((r) => r.kind);

test("three at most, one of each kind while there are others, in the order of the rules", () => {
  const all = [row("customer_without_contact", "a"), row("customer_without_contact", "b"), row("customer_without_contact", "c"), row("quote_waiting"), row("invoice_overdue"), row("team_invite", "team")];
  assert.deepEqual(kinds(chooseSuggestions(all, emptyMemory(), TODAY)), ["invoice_overdue", "quote_waiting", "customer_without_contact"]);
  assert.deepEqual(chooseSuggestions(all.slice(0, 3), emptyMemory(), TODAY).map((r) => r.id), ["a", "b", "c"]);
});

test("closing one hides that record; closing the kind again rests it a month, and then half a year", () => {
  const a = row("product_without_price", "a"), b = row("product_without_price", "b"), c = row("product_without_price", "c");
  let memory = closeSuggestion(emptyMemory(), a, TODAY);
  assert.deepEqual(chooseSuggestions([a, b, c], memory, TODAY).map((r) => r.id), ["b", "c"]);
  memory = closeSuggestion(memory, b, TODAY);
  assert.deepEqual(chooseSuggestions([a, b, c], memory, "2027-02-08"), []);
  assert.deepEqual(chooseSuggestions([c], memory, "2027-02-09").map((r) => r.id), ["c"]);
  memory = closeSuggestion(closeSuggestion(memory, c, "2027-03-01"), c, "2027-04-01");
  assert.deepEqual(chooseSuggestions([c], memory, "2027-08-01"), []);
  assert.ok(memorySchema.safeParse(memory).success);
});

test("one shown several days without being used counts as closed; the same day counts once", () => {
  const a = row("expense_without_receipt");
  let memory = showSuggestions(emptyMemory(), [a], "2027-01-01");
  assert.equal(showSuggestions(memory, [a], "2027-01-01"), memory);
  for (let day = 2; day <= IGNORED_DAYS * 2; day++) memory = showSuggestions(memory, [a], `2027-01-${String(day).padStart(2, "0")}`);
  assert.equal(memory.kinds.expense_without_receipt.closed, 2);
  assert.deepEqual(chooseSuggestions([a], memory, "2027-01-20"), []);
});

test("the kinds that are used come first, and using one forgives what was closed", () => {
  const all = [row("invoice_overdue"), row("quote_waiting"), row("team_invite", "team")];
  let memory = openedSuggestion(emptyMemory(), all[2]);
  assert.equal(chooseSuggestions(all, memory, TODAY)[0].kind, "team_invite");
  memory = closeSuggestion(closeSuggestion(memory, row("quote_waiting", "x"), TODAY), row("quote_waiting", "y"), TODAY);
  assert.deepEqual(kinds(chooseSuggestions(all, memory, TODAY)), ["team_invite", "invoice_overdue"]);
  assert.equal(chooseSuggestions(all, openedSuggestion(memory, all[1]), TODAY).length, 3);
});

test("the cookie of the steps is of one business and one role, and anything strange in it is not read", () => {
  const scope = stepsScope("0a1b2c3d-4e5f-4a6b-8c7d-000000000000", false), left = { total: 6, missing: ["business", "quote"] };
  assert.deepEqual(readStepsCookie(stepsCookie(scope, left), scope), left);
  assert.equal(readStepsCookie(stepsCookie(scope, null), scope), null);
  for (const value of [undefined, "", stepsCookie(stepsScope("ffffffff-4e5f-4a6b-8c7d-000000000000", false), left), stepsCookie(stepsScope("0a1b2c3d-4e5f-4a6b-8c7d-000000000000", true), left), `${scope}.6.x`, `${scope}.1.quote-product`, `${scope}.9.quote`]) assert.equal(readStepsCookie(value, scope), undefined, String(value));
  assert.deepEqual(stepsLeft([{ key: "quote", done: false, missing: null }, { key: "product", done: true, missing: null }]), { total: 2, missing: ["quote"] });
  assert.equal(stepsLeft(null), null);
});

test("every text is in both languages, short, with straight quotes and its own screen", () => {
  assert.ok(STEP_KEYS.length <= 6);
  const texts = [];
  for (const key of STEP_KEYS) { texts.push(STEPS[key].text.es, STEPS[key].text.en); assert.match(stepGo(key).tab, /^(pro_|quotes)/); }
  assert.equal(stepGo("business", "logo").params.empresa, "documentos");
  for (const kind of RULE_KEYS) for (const en of [false, true]) {
    const copy = suggestionCopy(row(kind, "id-1", { days: 1 }), en);
    texts.push(copy.title, copy.why, copy.action);
    assert.match(copy.go.tab, /^(pro_|quotes)/);
    if (kind !== "team_invite") assert.ok(Object.values(copy.go.params).includes("id-1"), kind);
    assert.ok(RULES[kind].needs);
  }
  for (const text of texts) { assert.ok(text && text.length <= 90, text); assert.doesNotMatch(text, /[«»“”’{}…]|\bPro\b|\btu\b|\btus\b/, text); }
  assert.match(suggestionCopy(row("quote_waiting", "1", { days: 1 }), false).why, /hace 1 día /);
  assert.match(suggestionCopy(row("quote_waiting", "1", { days: 4 }), true).why, /4 days/);
  assert.equal(suggestionId(row("team_invite", "team")), "team_invite:team");
});
