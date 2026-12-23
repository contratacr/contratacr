import { test, expect } from "playwright/test";
import { getAllCategories, resolveCategoryIntent, searchCategories } from "../../src/lib/data/categories";
import { placeInText } from "../../src/lib/directory/vertical-vocabulary";
import { asStoredText, nameHasWords, typedNameWords } from "../../src/lib/search/business-name";
import { serviceForTypedText, withServiceFromText } from "../../src/lib/search/service-from-text";
import { exactPlaceHref } from "../../src/lib/search/exact-place-search";
import { rutaDeBusqueda } from "../../src/lib/buscar-url";
import { alternativasDeIdioma } from "../../src/lib/seo/alternates";

// QA 2026-12-22, no browser and no server: what a typed text means (a service, a business name, a place).
const service = (text: string, locale = "es") => resolveCategoryIntent(text, locale)?.id ?? null;

test("a well-known business name is not a service", () => {
  for (const name of ["McDonald's", "mcdonalds", "Smart Fit", "Taco Bell", "Pizza Hut", "Applebee's", "Office Depot"]) {
    expect(service(name), name).toBeNull();
    expect(service(name, "en"), name).toBeNull();
  }
});

test("requests in plain words still find their service", () => {
  const cases: [string, string][] = [
    ["necesito un plomero en Heredia", "plomeria"], ["mecanico de frenos", "mecanica"], ["ocupo que me corten el zacate", "jardineria"],
    ["masaje de espalda", "masajes"], ["quien repara lavadoras", "reparacion_electrodomesticos"], ["plom", "plomeria"],
  ];
  for (const [text, id] of cases) expect(service(text), text).toBe(id);
});

test("English trade nouns find the service in both languages", () => {
  const cases: [string, string][] = [
    ["plumber", "plomeria"], ["painter", "pintura"], ["gardener", "jardineria"], ["welder", "soldadura"], ["nurse", "enfermeria"],
    ["I need a plumber", "plomeria"], ["plumber in Heredia", "plomeria"],
  ];
  for (const [text, id] of cases) for (const locale of ["es", "en"]) expect(service(text, locale), `${text} (${locale})`).toBe(id);
  for (const [text, id] of cases.slice(0, 3)) expect(searchCategories(text, "en")[0]?.id, text).toBe(id);
});

test("text that is exactly a service is that service; anything else stays as text", () => {
  expect(withServiceFromText({ q: "Pintura" })).toEqual({ categoria: "pintura", q: undefined });
  expect(withServiceFromText({ q: "plomería", provincia: "h" })).toMatchObject({ categoria: "plomeria", provincia: "h" });
  expect(withServiceFromText({ q: "pinturas lanco" })).toEqual({ q: "pinturas lanco" });
  expect(withServiceFromText({ q: "Pintura", categoria: "plomeria" })).toEqual({ q: "Pintura", categoria: "plomeria" });
});

test("a half-typed trade is the plain trade, the first one suggested", () => {
  for (const locale of ["es", "en"]) for (const text of ["elec", "elect", "electr"]) {
    expect(service(text, locale), text).toBe("electricidad");
    expect(searchCategories(text, locale)[0]?.id, text).toBe("electricidad");
  }
});

test("a service word beside a name is searched as text; a qualified request is still the service", () => {
  for (const text of ["Redes Bahía", "Pinturas Lanco"]) expect(serviceForTypedText(text, "es"), text).toBeNull();
  const cases: [string, string][] = [["electricista barato", "electricidad"], ["plomero Escazú", "plomeria"], ["Pinturas Mora", "pintura"], ["electricista 24 horas", "electricidad"]];
  for (const [text, id] of cases) expect(serviceForTypedText(text, "es")?.id, text).toBe(id);
});

test("jobs and promotions typed whole open their own section", () => {
  for (const text of ["empleos", "Empleo", "jobs"]) expect(exactPlaceHref(text, []), text).toBe("/empleos");
  for (const text of ["promociones", "ofertas", "deals"]) expect(exactPlaceHref(text, []), text).toBe("/promociones");
  expect(exactPlaceHref("agencia de empleos domesticos", [])).toBeNull();
});

test("a business name is matched whole, however long, and with or without its apostrophe", () => {
  expect(nameHasWords("Delegación de Policía San José de Upala", typedNameWords("delegacion upala"))).toBe(true);
  expect(nameHasWords("Delegación de Policía San José de Upala", typedNameWords("delegacion liberia"))).toBe(false);
  for (const typed of ["McDonald's", "mcdonalds", "mcdonald"]) expect(nameHasWords("McDonald's Escazú", typedNameWords(typed)), typed).toBe(true);
  expect(asStoredText("mcdonalds", ["mcdonalds"], ["mcdonald s escazu"])).toBe("mcdonald s");
  expect(asStoredText("Delta", ["delta"], ["delta garabito"])).toBe("Delta");
});

test("the place written in the text is read apart", () => {
  expect(placeInText("restaurantes en Heredia")).toMatchObject({ text: "restaurantes", provinceName: "Heredia" });
  expect(placeInText("Delta en Escazú")).toMatchObject({ text: "Delta", provinceName: "San José", cantonName: "Escazú" });
  expect(placeInText("restaurants in Heredia")).toMatchObject({ text: "restaurants", provinceName: "Heredia" });
  for (const text of ["Delta", "en Heredia", "clases en linea", ""]) expect(placeInText(text), text).toBeNull();
});

test("the canonical of a service page is the page itself, never the old /servicios address that redirects", () => {
  const category = getAllCategories().find((item) => item.id === "aire_acondicionado")!;
  const route = rutaDeBusqueda({ categoria: category.id, provincia: "sj" });
  expect(route).toBe("/profesionales/aire-acondicionado/san-jose");
  expect(alternativasDeIdioma("en", route)).toMatchObject({ canonical: `/en${route}`, languages: { es: route, en: `/en${route}`, "x-default": route } });
});
