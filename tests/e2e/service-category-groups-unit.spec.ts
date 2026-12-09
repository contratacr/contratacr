import { expect, test } from "playwright/test";
import { ALL_CATEGORIES, CATEGORY_GROUPS, getAllCategoryGroups } from "../../src/lib/data/categories";

// Owner 2026-12-09: /servicios groups. Every category belongs to exactly one group, no group is empty, ids never change.
const byId = (id: string) => ALL_CATEGORIES.find((c) => c.id === id)?.groupId;

test("every category appears in exactly one group and no group is empty", () => {
  const seen = new Map<string, number>();
  for (const group of CATEGORY_GROUPS) {
    expect(group.items.length, `group ${group.id} is empty`).toBeGreaterThan(0);
    for (const item of group.items) seen.set(item.id, (seen.get(item.id) ?? 0) + 1);
  }
  for (const [id, n] of seen) expect(n, `category ${id} repeated`).toBe(1);
  expect(seen.size).toBe(ALL_CATEGORIES.length);
  expect(getAllCategoryGroups().map((g) => g.id)).not.toContain("agricultura");
});

test("Seguridad and Cuidado groups hold their categories; regrouped categories moved", () => {
  for (const id of ["alarmas", "monitoreo_alarmas", "cercas_electricas", "cctv", "control_acceso", "camaras_seguridad", "guardas_seguridad", "investigacion_privada"]) expect(byId(id), id).toBe("seguridad");
  for (const id of ["cuidado_infantil", "cuidado_adultos", "cuidado_discapacidad"]) expect(byId(id), id).toBe("cuidado");
  expect(byId("lavanderia")).toBe("limpieza");
  expect(byId("sistemas_contra_incendio")).toBe("construccion_ingenieria");
  expect(byId("automatizacion_industrial")).toBe("construccion_ingenieria");
  expect(byId("coaching")).toBe("educacion");
  for (const id of ["floristeria", "venta_equipo_medico_dental", "venta_sistemas_de_sonido"]) expect(byId(id), id).toBe("comercios");
  expect(byId("alquiler_vehiculos")).toBe("automotriz");
  for (const id of ["agencia_viajes", "operador_turistico", "alquiler_vacacional"]) expect(byId(id), id).toBe("turismo");
});
