// Run: node --test scripts/directory/
// Taxonomy rollout steps 3 and 4 (2026-12-09): OSM subtype rules and name rules of taxonomy-reclassify.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { osmChange, nameChange, planPlace, buildPlan, cuisinesFromName, barKindFromName, TRANSITIONS } from "./taxonomy-reclassify.mjs";
import { governmentKindFromName } from "./stage-import.mjs";

const place = (vertical_id, attributes = {}, name = "Lugar", extra = {}) => ({ id: "p1", vertical_id, attributes, name, revision: 3, ref: "node/1", ...extra });

test("step 3: retail kinds split out of their neighbour or «Otra tienda» only when the place still has the old kind", () => {
  assert.deepEqual(osmChange(place("retail", { kind: "furniture" }), { shop: "bed" }), { rule: "osm:retail:furniture>retail:mattress", patch: { kind: "mattress" } });
  assert.deepEqual(osmChange(place("retail", { kind: "mobile_phone" }), { shop: "telecommunication" })?.patch, { kind: "telecom" });
  assert.deepEqual(osmChange(place("retail", { kind: "other" }), { shop: "cosmetics" })?.patch, { kind: "cosmetics" });
  assert.deepEqual(osmChange(place("retail", { kind: "stationery" }), { shop: "copyshop" })?.patch, { kind: "copyshop" });
  assert.deepEqual(osmChange(place("retail", { kind: "sports" }), { shop: "fishing" })?.patch, { kind: "outdoor" });
  // Already moved, hand-picked kind, or a shop type that did not change: nothing.
  assert.equal(osmChange(place("retail", { kind: "mattress" }), { shop: "bed" }), null);
  assert.equal(osmChange(place("retail", { kind: "gift" }), { shop: "bed" }), null);
  assert.equal(osmChange(place("retail", { kind: "clothes" }), { shop: "clothes" }), null);
  assert.equal(osmChange(place("retail", { kind: "other" }), {}), null);
});

test("step 3: section changes (greengrocers, tiles) are moves; wholesale keeps Supermercados as a format", () => {
  assert.deepEqual(osmChange(place("grocery", {}), { shop: "greengrocer", name: "Verdulería La Huerta" }),
    { rule: "osm:grocery:>food_shop:greengrocer", move: { to: "food_shop", attributes: { kind: "greengrocer" } } });
  assert.deepEqual(osmChange(place("retail", { kind: "other" }), { shop: "tiles" })?.move, { to: "hardware", attributes: { kind: "tiles" } });
  assert.deepEqual(osmChange(place("grocery", {}), { shop: "wholesale", name: "PriceSmart" }), { rule: "osm:grocery:format=wholesale", patch: { format: "wholesale" } });
  assert.equal(osmChange(place("grocery", { format: "wholesale" }), { shop: "wholesale", name: "PriceSmart" }), null);
  assert.equal(osmChange(place("grocery", {}), { shop: "supermarket", name: "Super Uno" }), null);
  // A butcher tagged greengrocer belongs to osm-reclassify-cleanup.mjs, not to this job.
  assert.equal(osmChange(place("grocery", {}), { shop: "greengrocer", name: "Carnicería El Toro" }), null);
});

test("step 3: pastry, caves and vegetarian diet tags", () => {
  assert.deepEqual(osmChange(place("cafe_bar", { kind: "bakery" }), { shop: "pastry" })?.patch, { kind: "pastry" });
  assert.deepEqual(osmChange(place("cafe_bar", { kind: "bakery" }), { shop: "confectionery" })?.patch, { kind: "pastry" });
  assert.equal(osmChange(place("cafe_bar", { kind: "bakery" }), { shop: "bakery" }), null);
  assert.deepEqual(osmChange(place("attraction", { kind: "other" }), { natural: "cave_entrance", name: "Cueva" })?.patch, { kind: "cave" });
  assert.deepEqual(osmChange(place("restaurant", { cuisines: ["pizza"] }), { "diet:vegetarian": "yes" }),
    { rule: "osm:restaurant:diet:vegetarian=yes", patch: { cuisines: ["pizza", "vegetariana"] } });
  assert.deepEqual(osmChange(place("restaurant", {}), { "diet:vegan": "only" })?.patch, { cuisines: ["vegetariana"] });
  assert.equal(osmChange(place("restaurant", { cuisines: ["vegetariana"] }), { "diet:vegan": "only" }), null);
  assert.equal(osmChange(place("restaurant", {}), { "diet:vegetarian": "no" }), null);
});

test("the allowlist only holds reviewed transitions", () => {
  assert.ok(TRANSITIONS.has("retail:furniture>retail:mattress"));
  assert.ok(TRANSITIONS.has("retail:other>retail:medical_supply"));
  assert.ok(!TRANSITIONS.has("retail:clothes>retail:clothes"));
  for (const t of TRANSITIONS) assert.match(t, /^[a-z_]+:[a-z_]*>[a-z_]+:[a-z_]+$/);
});

test("step 4: government offices by institution, word boundaries on short acronyms", () => {
  assert.equal(governmentKindFromName("Oficinas Centrales CCSS"), "institution");
  assert.equal(governmentKindFromName("Agencia ICE Liberia"), "institution");
  assert.equal(governmentKindFromName("AyA Oficina Comercial Cartago"), "institution");
  assert.equal(governmentKindFromName("INS Sede Heredia"), "institution");
  assert.equal(governmentKindFromName("MOPT Plantel"), "institution");
  assert.equal(governmentKindFromName("Municipalidad de Grecia"), "municipality");
  assert.equal(governmentKindFromName("Registro Civil"), "registry");
  assert.equal(governmentKindFromName("Delegación Policial de Atenas"), "police");
  assert.equal(governmentKindFromName("Correos de Costa Rica San Ramón"), "post_office");
  // No false positives inside other words.
  for (const name of ["Servicentro Oficina", "Oficina Regional", "Justicia Restaurativa", "Policlínica", "Insumos del Valle", "Magisterio"]) {
    assert.notEqual(governmentKindFromName(name), "institution", name);
  }
  assert.equal(governmentKindFromName("Oficina Regional"), null);
  assert.deepEqual(nameChange(place("government", { kind: "office" }, "Sucursal CCSS")), { rule: "name:government:office>institution", patch: { kind: "institution" } });
  assert.equal(nameChange(place("government", { kind: "police" }, "Sucursal CCSS")), null, "only «office» is split");
});

test("step 4: restaurant cuisine from the name only when it has none", () => {
  assert.deepEqual(cuisinesFromName("Pizzería Don Pepe"), ["pizza"]);
  assert.deepEqual(cuisinesFromName("Marisquería El Puerto"), ["mariscos"]);
  assert.deepEqual(cuisinesFromName("Sushi Bar Kenji"), ["japonesa"]);
  assert.deepEqual(cuisinesFromName("Pollos Raymi"), ["pollo"]);
  assert.deepEqual(cuisinesFromName("Taquería La Neta"), ["mexicana"]);
  assert.deepEqual(cuisinesFromName("Chicharronera Doña Tere"), ["comida-tipica"]);
  assert.deepEqual(cuisinesFromName("Pizza y Pollo"), ["pizza", "pollo"]);
  assert.deepEqual(cuisinesFromName("Soda La Amistad"), [], "sodas use the soda flag");
  assert.deepEqual(cuisinesFromName("Restaurante Apolo"), [], "«pollo» only as a word");
  assert.equal(nameChange(place("restaurant", { cuisines: ["italiana"] }, "Pizzería Roma")), null);
  assert.deepEqual(nameChange(place("restaurant", {}, "Pizzería Roma"))?.patch, { cuisines: ["pizza"] });
});

test("step 4: bars out of cafés by name; café bars and juice bars stay", () => {
  assert.equal(barKindFromName("Bar La Esquina"), "bar");
  assert.equal(barKindFromName("Cantina El Rancho"), "bar");
  assert.equal(barKindFromName("Cervecería Artesanal Volcán"), "pub");
  assert.equal(barKindFromName("Café Bar Central"), null);
  assert.equal(barKindFromName("Jugos Bar Natural"), null);
  assert.equal(barKindFromName("Barista Café"), null);
  assert.equal(barKindFromName("Barva Coffee"), null);
  assert.deepEqual(nameChange(place("cafe_bar", { kind: "cafe" }, "Bar Los Amigos"))?.patch, { kind: "bar" });
  assert.equal(nameChange(place("cafe_bar", { kind: "bakery" }, "Bar Los Amigos")), null);
});

test("step 4: second-hand clothes, farm supply and garden centres by name", () => {
  assert.deepEqual(nameChange(place("retail", { kind: "clothes" }, "Ropa Americana La Ganga"))?.patch, { kind: "second_hand" });
  assert.deepEqual(nameChange(place("retail", { kind: "other" }, "Agroservicios El Campo"))?.patch, { kind: "agrarian" });
  assert.deepEqual(nameChange(place("retail", { kind: "other" }, "Vivero Las Flores"))?.patch, { kind: "garden_centre" });
  assert.equal(nameChange(place("retail", { kind: "shoes" }, "Ropa Americana")), null);
});

test("plan: one write per place, OSM first, deterministic action ids, re-run is empty", () => {
  const p = place("retail", { kind: "other" }, "Vivero Las Flores");
  // OSM says cosmetics: the OSM kind wins, the name rule does not overwrite it.
  assert.deepEqual(planPlace(p, { shop: "cosmetics" }), { rules: ["osm:retail:other>retail:cosmetics"], patch: { kind: "cosmetics" } });
  const r = place("restaurant", {}, "Pizzería Verde");
  assert.deepEqual(planPlace(r, { "diet:vegetarian": "yes" }), { rules: ["osm:restaurant:diet:vegetarian=yes"], patch: { cuisines: ["vegetariana"] } });
  const tags = new Map([["node/1", { shop: "bed" }], ["node/2", { shop: "greengrocer", name: "Frutas" }]]);
  const places = [place("retail", { kind: "furniture" }, "Colchones X"), place("grocery", {}, "Frutas", { id: "p2", ref: "node/2" }), place("government", { kind: "office" }, "ICE", { id: "p3", ref: null })];
  const a = buildPlan(places, tags), b = buildPlan(places, tags);
  assert.equal(a.updates.length, 2);
  assert.deepEqual(a.moves, [{ from: "grocery", to: "food_shop", ref: "node/2", attributes: { kind: "greengrocer" } }]);
  assert.deepEqual(a.updates.map((u) => u.aid), b.updates.map((u) => u.aid));
  assert.equal(a.updates.find((u) => u.pid === "p3").ref, null, "no OSM ref: written as a ContrataCR change");
  assert.equal(a.report["name:government:office>institution"].n, 1);
  const after = places.map((x, i) => i === 2 ? { ...x, attributes: { kind: "institution" } } : i === 0 ? { ...x, attributes: { kind: "mattress" } } : { ...x, vertical_id: "food_shop", attributes: { kind: "greengrocer" } });
  const again = buildPlan(after, tags);
  assert.equal(again.updates.length + again.moves.length, 0);
});
