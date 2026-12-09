import { expect, test } from "playwright/test";
import { ALL_CATEGORIES } from "../../src/lib/data/categories";
import { acceptsRequests, directorySectionFor, isDirectorySection } from "../../src/lib/data/accepts-requests";
import { LEGACY_BUSINESS_CATEGORIES } from "../../src/lib/directory/service-business-sections";

// Owner 2026-12-09 (Yelp model): requests only for categories where a provider does a job for the client.
test("walk-in business categories and directory sections never accept requests", () => {
  for (const id of Object.keys(LEGACY_BUSINESS_CATEGORIES)) expect(acceptsRequests(id), id).toBe(false);
  for (const s of ["restaurantes", "farmacias", "supermercados", "pulperias", "gasolineras", "ferreterias", "bancos", "tiendas"]) {
    expect(acceptsRequests(s), s).toBe(false);
    expect(isDirectorySection(s)).toBe(true);
  }
  expect(directorySectionFor("restaurantes_comida")).toBe("restaurantes");
  expect(directorySectionFor("farmacias")).toBe("farmacias");
  expect(directorySectionFor("plomeria")).toBeNull();
});

test("job categories and borderline cases are decided as documented", () => {
  for (const id of ["plomeria", "electricidad", "mudanzas", "catering", "panaderias", "peluqueria_canina", "detailing", "floristeria", "alquiler_mobiliario", "venta_sistemas_de_sonido", "otro", ""]) {
    expect(acceptsRequests(id), id).toBe(true);
  }
  for (const id of ["panaderia", "veterinaria", "optica_lentes", "venta_equipo_medico_dental", "alquiler_vehiculos", "alquiler_vacacional", "lavado_vehiculos", "lavanderia"]) {
    expect(acceptsRequests(id), id).toBe(false);
  }
  expect(acceptsRequests(null)).toBe(true);
  expect(ALL_CATEGORIES.filter((c) => acceptsRequests(c.id)).length).toBeGreaterThan(150);
});
