import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "playwright/test";
import { CATEGORY_TREE, SAME_THING } from "../../src/lib/directory/category-tree";
import { headingRows, isMixedSection, mergedRowOfService, placeRowLabel, placeRowsOn, placeTypeName, placeViewLabel, placeViewNoun, sectionTypes, servicesOfView, TREE_SECTIONS } from "../../src/lib/directory/group-tree";
import { businessIdsForView, businessLinksForCategory, isBusinessServiceId, legacyCategoriesForSection } from "../../src/lib/directory/service-business-sections";
import { PLACE_SECTIONS, placeSection } from "../../src/lib/directory/place-verticals";
import { exactPlaceHref } from "../../src/lib/search/exact-place-search";
import { suggestDirectoryPlaces } from "../../src/lib/search/directory-search";
import { namedPlaceInside } from "../../src/lib/search/named-place";
import { serviceForTypedText } from "../../src/lib/search/service-from-text";
import { resultsHeadline, sectionWhat } from "../../src/lib/search/results-headline";

// Owner 2026-12-26: «cada categoría debería ser individual, porque si una persona quiere buscar solo panaderías, quiere buscar
// panaderías, no lo demás». A word opens its category alone, and no row joins two kinds of business.
const ALL = TREE_SECTIONS;
const WORDS: Record<string, string[]> = {
  "/cafes?kind=cafe": ["cafetería", "cafeteria", "cafeterías", "CAFETERIAS", "café", "coffee shop", "coffee shops"],
  "/cafes?kind=bakery": ["panadería", "panaderia", "panaderías", "bakery", "bakeries"],
  "/cafes?kind=pastry": ["pastelería", "pasteleria", "pastelerías", "repostería", "pastry shop"],
  "/cafes?kind=ice_cream": ["heladería", "heladeria", "heladerías", "ice cream shop", "helados"],
  "/cafes?kind=bar": ["bar", "bares", "bars"],
  "/cafes?kind=pub": ["pub", "pubs", "cervecería", "cervecerías"],
  "/cafes?kind=coffee_shop": ["tienda de café", "tiendas de café"],
  "/restaurantes?soda=1": ["soda", "sodas"],
  "/belleza?q=barber": ["barbería", "barberia", "barberías", "barber shop", "barbershop"],
  "/belleza?kind=hairdresser": ["salón de belleza", "salones de belleza", "beauty salon"],
  "/pulperias?kind=pulperia": ["pulpería", "pulperias", "pulpe", "corner store"],
  "/pulperias?kind=minisuper": ["minisúper", "minisuper", "mini super"],
  "/bancos?kind=bank": ["banco", "bancos", "bank"],
  "/bancos?kind=atm": ["cajero", "cajeros", "cajero automático", "ATM"],
  "/hospedaje?kind=hotel": ["hotel", "hoteles", "hotels"],
  "/hospedaje?kind=motel": ["motel", "moteles"],
  "/hospedaje?kind=hostel": ["hostal", "hostales", "hostel"],
  "/veterinarias?kind=veterinary": ["veterinaria", "veterinarias", "vet"],
  "/veterinarias?kind=pet_shop": ["tienda de mascotas", "tiendas de mascotas", "pet store"],
  "/mercados-y-carnicerias?kind=butcher": ["carnicería", "carnicerias", "butcher"],
  "/mercados-y-carnicerias?kind=greengrocer": ["verdulería", "verdulerías", "frutería"],
  "/mercados-y-carnicerias?kind=seafood": ["pescadería", "pescaderías"],
  "/tiendas?kind=jewelry": ["joyería", "joyerías", "jewelry store"],
  "/tiendas?q=reloj": ["relojería", "relojerías", "watch store"],
  "/tiendas?kind=clothes": ["ropa", "tienda de ropa", "clothing store"],
  "/tiendas?kind=shoes": ["zapatos", "tienda de zapatos"],
  "/tiendas?kind=books": ["librería", "librerías", "bookstore"],
  "/tiendas?kind=stationery": ["papelería", "papelerías"],
  "/tiendas?kind=toys": ["juguetería", "juguetes"],
  "/tiendas?kind=mobile_phone": ["tienda de celulares"],
  "/tiendas?kind=furniture": ["mueblería", "mueblerías"],
  "/tiendas?kind=bicycle": ["tienda de bicicletas"],
  "/tiendas?kind=department_store": ["tienda por departamentos"],
  "/tiendas?kind=variety_store": ["bazar", "bazares"],
  "/ferreterias?kind=hardware,building_materials,diy,trade": ["ferretería", "ferreterias", "hardware store"],
  "/ferreterias?kind=paint": ["tienda de pinturas"],
  "/gimnasios?kind=gym": ["gimnasio", "gimnasios", "gym"],
  "/talleres?kind=repair": ["taller mecánico", "talleres mecánicos"],
  "/talleres?kind=tyres": ["llantera", "llanteras"],
  "/tours?kind=museum": ["museo", "museos", "museum"],
  "/atracciones?kind=beach": ["playas"],
};

test("cada palabra abre solo su categoría, también con el lugar escrito", () => {
  const wrong: string[] = [];
  for (const [href, words] of Object.entries(WORDS)) for (const word of words) {
    const got = exactPlaceHref(word, ALL);
    if (got !== href) wrong.push(`${word}: ${got} (${href})`);
  }
  expect(wrong).toEqual([]);
  expect(exactPlaceHref("panadería en Atenas", ALL)).toBe("/cafes?kind=bakery&province=Alajuela&canton=Atenas");
  expect(exactPlaceHref("barbería en Heredia", ALL)).toMatch(/^\/belleza\?q=barber&province=Heredia/);
  // A brand keeps its section and its name.
  expect(exactPlaceHref("bac", ALL)).toContain("/bancos?q=bac");
});

test("el nombre completo de cada fila no abre nunca una página que junta varias", () => {
  const wrong: string[] = [];
  for (const { label, href, row } of placeRowsOn(ALL)) for (const name of [label.es, label.en]) {
    const got = exactPlaceHref(name, ALL);
    if (got && got !== href && isMixedSection(got.slice(1).split("?")[0]!) && !got.includes("?")) wrong.push(`${name} (${row.key}): ${got}`);
    const first = suggestDirectoryPlaces(name, ALL, "es")[0];
    if (first && !first.href.includes("?") && isMixedSection(first.href.slice(1))) wrong.push(`sugerencia de ${name}: ${first.href}`);
  }
  expect(wrong).toEqual([]);
});

test("ninguna fila junta dos tipos de negocio", () => {
  const rows = CATEGORY_TREE.flatMap(headingRows).filter((r) => r.section);
  // One type per row; a hardware store is the one business the data files under four.
  expect(rows.filter((r) => (placeRowsOn(ALL).find((x) => x.key === r.key)?.href.match(/kind=([^&]+)/)?.[1] ?? "").includes(",")).map((r) => r.key)).toEqual(["p-ferreterias-hardware"]);
  // «A y B» only for two words of one thing, reviewed in SAME_THING.
  const joined = rows.filter((r) => /,| y | e /.test(placeRowLabel(r).es) && !SAME_THING.includes(r.key));
  expect(joined.map((r) => `${r.key}: ${placeRowLabel(r).es}`)).toEqual([]);
  expect(SAME_THING.filter((k) => !rows.some((r) => r.key === k && /,| y | e /.test(placeRowLabel(r).es)))).toEqual([]);
  // A section that mixes categories has no row, and every other section has one.
  for (const s of ALL) expect(rows.some((r) => r.section === s && !r.link && !r.kind && !r.cuisine && !r.q), s).toBe(!isMixedSection(s));
});

test("cada tipo tiene su opción en «Tipo» y su propio nombre en la tarjeta", () => {
  for (const s of PLACE_SECTIONS) {
    const options = sectionTypes(s.section).flatMap((x) => x.kind?.split(",") ?? []);
    expect([...options].sort(), s.section).toEqual(s.kinds.map((k) => k.value as string).sort());
  }
  expect(placeTypeName("cafe_bar", "bar", false)).toBe("Bar");
  expect(placeTypeName("cafe_bar", "bakery", true)).toBe("Bakery");
  expect(placeTypeName("beauty", "hairdresser", false, "", "Barbería El Bigote")).toBe("Barbería");
  expect(placeTypeName("beauty", "hairdresser", false, "", "Salón Ana")).toBe("Salón de belleza");
  expect(placeTypeName("retail", "other", false)).toBe("Tiendas");
});

test("la frase del conteo usa el nombre de la categoría", () => {
  const say = (section: string, values: Record<string, string>, count: number, en = false) => resultsHeadline({ count, en, where: "Atenas", what: sectionWhat(section, "x", values, en) });
  expect(say("cafes", { kind: "bakery" }, 12)).toBe("12 panaderías en Atenas");
  expect(say("cafes", { kind: "cafe" }, 1)).toBe("1 cafetería en Atenas");
  expect(say("cafes", { kind: "bar" }, 3)).toBe("3 bares en Atenas");
  expect(say("cafes", { kind: "ice_cream" }, 2, true)).toBe("2 ice cream shops in Atenas");
  expect(say("belleza", { q: "barber" }, 4)).toBe("4 barberías en Atenas");
  expect(say("bancos", { kind: "atm" }, 2, true)).toBe("2 ATMs in Atenas");
  expect(say("tiendas", { kind: "medical_supply" }, 2)).toBe("2 resultados de Equipo médico en Atenas");
  expect(placeViewNoun("cafes", {})).toBeNull();
});

test("las direcciones viejas siguen con su nombre", () => {
  expect(placeViewLabel("cafes", { kind: "bakery,pastry,ice_cream" })?.es).toBe("Panaderías y postres");
  expect(placeViewLabel("cafes", { kind: "bar,pub" })?.es).toBe("Bares, pubs y cervecerías");
  expect(placeViewLabel("tiendas", { kind: "clothes,shoes,jewelry,bags,second_hand" })?.es).toBe("Moda");
  expect(placeViewLabel("cafes", {})).toBeNull();
  // Typed text never changes the category; the word of a category by name is that category.
  expect(placeViewLabel("cafes", { kind: "bakery", q: "musmanni" })?.es).toBe("Panaderías");
  expect(placeViewLabel("belleza", { q: "barber" })?.es).toBe("Barberías");
  expect(placeViewLabel("belleza", { q: "ana" })).toBeNull();
  expect(namedPlaceInside("panadería artesanal", "cafes", ALL)?.href).toBe("/cafes?kind=bakery");
});

test("ninguna cuenta queda sin aparecer ni sale en dos tipos", () => {
  for (const section of ALL) {
    const rows = placeRowsOn(ALL).filter((r) => r.row.section === section).map((r) => Object.fromEntries(new URLSearchParams(r.href.split("?")[1] ?? "")));
    for (const id of legacyCategoriesForSection(section)) {
      expect(businessIdsForView(section, {}), id).toContain(id);
      if (!isMixedSection(section)) continue;
      expect(rows.filter((v) => !v.q && businessIdsForView(section, v).includes(id)).length, `${id} en ${section}`).toBe(1);
    }
    // The page with everything has the professionals of every category of the section.
    if (isMixedSection(section)) for (const v of rows) for (const id of servicesOfView(section, v)) expect(servicesOfView(section, {}), id).toContain(id);
  }
  expect(placeSection("cafes")).not.toBeNull();
});

// 2026-12-27: «10 resultados de Mudanzas en Atenas» were two movers and eight workshops. A service lists every business of a section only when it IS that
// kind of business; any other one, only the businesses whose own text names the service.
test("un servicio no trae los negocios de otro oficio", () => {
  const catalogue: { id: string; groupId: string }[] = JSON.parse(readFileSync(path.join(__dirname, "../fixtures/catalogo-servicios.json"), "utf8"));
  const whole = catalogue.filter((c) => businessLinksForCategory(c.id, c.groupId).some((l) => l.direct && l.section !== "salud"));
  const wrong = whole.filter((c) => !isBusinessServiceId(c.id) && !mergedRowOfService(c.id, ALL)).map((c) => c.id);
  expect(wrong).toEqual([]);
  for (const id of ["mudanzas", "fletes", "mensajeria", "transporte_privado"]) expect(businessLinksForCategory(id, "automotriz"), id).toEqual([]);
});

test("una palabra que no es un servicio lleva a lo que la gente busca con ella", () => {
  expect(serviceForTypedText("lavacar", "es")).toBeFalsy();
  expect(exactPlaceHref("lavacar", ALL, { provinceId: "al" })).toBe("/lavacar?province=Alajuela");
  expect(exactPlaceHref("car wash", ALL)).toBe("/lavacar");
});
