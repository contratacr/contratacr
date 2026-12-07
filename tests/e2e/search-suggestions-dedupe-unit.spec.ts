import { test, expect } from "playwright/test";
import { dedupeSuggestionsByConcept, suggestionConceptKey } from "../../src/lib/search/suggestion-dedupe";

// Unit checks (no browser, no server): one suggestion per concept.
const names = (items: { label: string }[]) => items.map((i) => i.label);
const label = (i: { label: string }) => i.label;

test("singular, plural, accents, case and spacing share one key", () => {
  const key = suggestionConceptKey("Farmacias");
  for (const same of ["Farmacia", "  farmacia ", "FARMACIAS", "farmácias"]) expect(suggestionConceptKey(same)).toBe(key);
  expect(suggestionConceptKey("Ferreterías")).toBe(suggestionConceptKey("ferreteria"));
  expect(suggestionConceptKey("Electricistas")).toBe(suggestionConceptKey("Electricista"));
  expect(suggestionConceptKey("Veterinaria")).not.toBe(suggestionConceptKey("Plomería"));
});

test("Farmacia and Farmacias list once, with the canonical name", () => {
  const items = [{ label: "Farmacia" }, { label: "Plomería" }, { label: "Farmacias" }];
  expect(names(dedupeSuggestionsByConcept(items, label))).toEqual(["Farmacia", "Plomería"]);
  expect(names(dedupeSuggestionsByConcept(items, label, (i) => i.label === "Farmacias"))).toEqual(["Farmacias", "Plomería"]);
});

test("a service category and a place category with the same meaning list once", () => {
  const items = [{ label: "Veterinaria" }, { label: "Veterinarias" }, { label: "Peluquería canina" }];
  expect(dedupeSuggestionsByConcept(items, label)).toHaveLength(2);
});

test("different multi-word names stay apart", () => {
  const items = [{ label: "Limpieza de hogar" }, { label: "Limpieza de oficinas" }];
  expect(dedupeSuggestionsByConcept(items, label)).toHaveLength(2);
});
