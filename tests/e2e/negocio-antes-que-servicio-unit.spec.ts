import { test, expect } from "playwright/test";
import { exactPlaceHref } from "../../src/lib/search/exact-place-search";
import { namedPlaceTyping } from "../../src/lib/search/named-place";
import { serviceForTypedText } from "../../src/lib/search/service-from-text";
import { TREE_SECTIONS } from "../../src/lib/directory/group-tree";

// QA 2026-12-23, no browser: a dish, a cuisine or a product opens the businesses that have it, not a service that only
// lists the word among its synonyms («pizza» → cooking classes). A real service keeps its search.
const abre = (text: string) => exactPlaceHref(text, TREE_SECTIONS);

test("a dish, a cuisine or a product opens its businesses", () => {
  const cases: [string, string][] = [
    ["pizza", "/restaurantes?cuisine=pizza"], ["Pizzas", "/restaurantes?cuisine=pizza"], ["hamburguesa", "/restaurantes?cuisine=hamburguesas"],
    ["hamburguesas", "/restaurantes?cuisine=hamburguesas"], ["sushi", "/restaurantes?cuisine=japonesa"], ["pollo", "/restaurantes?cuisine=pollo"],
    ["comida china", "/restaurantes?cuisine=china"], ["ceviche", "/restaurantes?cuisine=mariscos"], ["comida rápida", "/restaurantes?cuisine=comida-rapida"],
    ["café", "/cafes?kind=cafe"], ["helados", "/cafes?kind=ice_cream"], ["zapatos", "/tiendas?kind=shoes"],
    ["juguetes", "/tiendas?kind=toys"], ["flores", "/tiendas?kind=florist"], ["carnicería", "/mercados-y-carnicerias?kind=butcher"],
    ["farmacia", "/farmacias"], ["ferretería", "/ferreterias?kind=hardware,building_materials,diy,trade"],
  ];
  for (const [text, href] of cases) expect(abre(text), text).toBe(href);
  expect(abre("ropa")).toMatch(/^\/tiendas\?kind=clothes/);
});

test("the place typed or chosen goes with it", () => {
  expect(abre("pizza en Heredia")).toBe("/restaurantes?cuisine=pizza&province=Heredia");
  expect(abre("sushi cerca de mí")).toBe("/restaurantes?cuisine=japonesa");
  expect(exactPlaceHref("zapatos", TREE_SECTIONS, { provinceId: "he" })).toBe("/tiendas?kind=shoes&province=Heredia");
});

test("a service keeps its own search", () => {
  const cases: [string, string][] = [["plomero", "plomeria"], ["electricista", "electricidad"], ["zapatero", "zapateria"], ["reparar zapatos", "zapateria"],
    ["clases de cocina", "clases_cocina"], ["clase de pizza", "clases_cocina"], ["chef", "chef"], ["arreglar ropa", "costura_y_arreglos_de_ropa"],
    ["pintura", "pintura"], ["fotografía", "fotografia"], ["celulares", "reparacion_celulares"], ["computadoras", "reparacion_computadoras"]];
  for (const [text, id] of cases) { expect(abre(text), text).toBeNull(); expect(serviceForTypedText(text, "es")?.id, text).toBe(id); }
});

test("with the directory off nothing changes", () => {
  for (const text of ["pizza", "zapatos", "sushi"]) { expect(exactPlaceHref(text, []), text).toBeNull(); expect(namedPlaceTyping(text, []), text).toBeNull(); }
});

test("half-typed: the business is suggested first only when no service has that word in its name", () => {
  expect(namedPlaceTyping("hambur", TREE_SECTIONS)?.href).toBe("/restaurantes?cuisine=hamburguesas");
  for (const text of ["zapat", "elec", "pint", "restaurante", "comida"]) expect(namedPlaceTyping(text, TREE_SECTIONS), text).toBeNull();
});
