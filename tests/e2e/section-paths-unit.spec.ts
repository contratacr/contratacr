import { expect, test } from "playwright/test";
import { esRutaDeSeccion, SECTION_PATHS } from "../../src/lib/buscar-url";
import { PLACE_SECTIONS } from "../../src/lib/directory/place-verticals";

// The loading frame goes up from the tap for every business section (search-pending-screen.tsx): a new section must be listed.
test("every business section is a results route", () => {
  expect([...SECTION_PATHS].sort()).toEqual(PLACE_SECTIONS.map((s) => s.section).sort());
  for (const p of ["/tiendas", "/en/tiendas", "/restaurantes?cuisine=pizza", "/centros-comerciales/"]) expect(esRutaDeSeccion(p), p).toBe(true);
  for (const p of ["/", "/servicios", "/negocios/tiendas", "/tiendas/x", "/profesionales/electricidad"]) expect(esRutaDeSeccion(p), p).toBe(false);
});
