// Run: node --test scripts/directory/
// Taxonomy step 5 (2026-12-09): duplicate service ids point to one live id; old URLs go there in one hop.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const { createJiti } = await import(path.join(root, "node_modules/jiti/lib/jiti.mjs"));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const { SERVICE_ID_ALIASES, canonicalServiceId, serviceIdsFor } = await jiti.import(path.join(root, "src/lib/data/service-id-aliases.ts"));
const { rutaDeBusqueda } = await jiti.import(path.join(root, "src/lib/buscar-url.ts"));
const { LEGACY_BUSINESS_CATEGORIES, sectionFilterForCategory, sectionForCategory } = await jiti.import(path.join(root, "src/lib/directory/service-business-sections.ts"));
const { placeSection } = await jiti.import(path.join(root, "src/lib/directory/place-verticals.ts"));

test("every alias points to a live id in one hop (no chains, no self links)", () => {
  for (const [dup, live] of Object.entries(SERVICE_ID_ALIASES)) {
    assert.notEqual(dup, live);
    assert.equal(SERVICE_ID_ALIASES[live], undefined, `${dup} → ${live} is a chain`);
    assert.match(live, /^[a-z0-9_]+$/);
  }
});

test("ambiguous and test ids are never aliased (AGENTS.md)", () => {
  for (const id of ["audio", "freelance", "software", "mantenimiento", "mantenimientos", "trasporte", "servicios_profesionales", "test", "prueba_sugerencia_123", "servicio_gas", "instalacion_y_certificacion_de_red_de_gl"]) {
    assert.equal(SERVICE_ID_ALIASES[id], undefined, id);
  }
});

test("canonical id and the ids a search must match", () => {
  assert.equal(canonicalServiceId("cafeteria"), "cafeterias");
  assert.equal(canonicalServiceId("plomeria"), "plomeria");
  assert.deepEqual(serviceIdsFor("cafeterias"), ["cafeterias", "cafeteria"]);
  assert.deepEqual(serviceIdsFor("cafeteria"), ["cafeterias", "cafeteria"]);
  assert.deepEqual(serviceIdsFor("unhas"), ["unhas", "pedicure", "manicura", "manicure_y_pedicure"]);
  assert.deepEqual(serviceIdsFor("electricidad_industrial"), ["electricidad_industrial"]);
});

test("old search URLs with a duplicate id build the live id's address", () => {
  assert.equal(rutaDeBusqueda({ categoria: "cctv" }), "/profesionales/camaras-seguridad");
  assert.equal(rutaDeBusqueda({ categoria: "fontaneria", provincia: "sj" }).split("?")[0].startsWith("/profesionales/plomeria/"), true);
  assert.equal(rutaDeBusqueda({ categoria: "plomeria" }), "/profesionales/plomeria");
});

test("lodging and cuisine services point to their directory subcategory", () => {
  for (const [id, kind] of [["hotel", "hotel"], ["hostel", "hostel"], ["cabina", "cabins"], ["airbnb", "vacation_rental"]]) {
    assert.equal(sectionForCategory(id), "hospedaje");
    assert.deepEqual(sectionFilterForCategory(id), { kind });
  }
  for (const [id, cuisine] of [["pizzeria", "pizza"], ["mariscos", "mariscos"], ["comida_asiatica", "asiatica"], ["comida_rapida", "comida-rapida"]]) {
    assert.equal(sectionForCategory(id), "restaurantes");
    assert.deepEqual(sectionFilterForCategory(id), { cuisine });
  }
  assert.equal(sectionFilterForCategory("ferreterias"), null, "older business categories keep the whole section");
  // Every kind a business category gives or filters by is a kind of its section.
  for (const [id, v] of Object.entries(LEGACY_BUSINESS_CATEGORIES)) {
    const kinds = (placeSection(v.section)?.kinds ?? []).map((k) => k.value);
    for (const kind of [v.kind, v.filter?.kind].filter(Boolean)) assert.ok(kinds.includes(kind), `${id}: ${kind}`);
  }
});
