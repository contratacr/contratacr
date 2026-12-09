import { expect, test } from "playwright/test";
import { ALL_CATEGORIES } from "../../src/lib/data/categories";
import { PLACE_SUBCATEGORIES } from "../../src/lib/directory/place-subcategories";
import { PLACE_SECTIONS } from "../../src/lib/directory/place-verticals";
import { DUPLICATE_SERVICE_IDS, GROUP_TREE, TREE_VIEWS, treeServicePlace, treeGroupOfService, treeGroupServiceIds, treeLinkHref, treeLinkLabel, treeSectionPlace } from "../../src/lib/directory/group-tree";

// Group tree (taxonomy study 2026-12-09, rollout step 2; src/lib/directory/group-tree.ts). No browser: every service id
// (code catalogue + the admin categories of the database), every place section and every place subcategory lands EXACTLY
// ONCE, links resolve and the owner decisions of 2026-12-09 hold.

// Admin categories of the database (public catalogue /api/categories/approved on test, 2026-12-09; hidden ids excluded:
// they are aliases of a live id). A category approved later lands in its database group (treeGroupOfService fallback).
const DB_SERVICE_IDS: readonly string[] = [
  "accesorios_para_bicicletas", "airbnb", "aire_acondicionado_automotriz", "alquiler_de_maquinaria_y_equipo",
  "animacion_de_eventos", "ascensores_y_escaleras_electricas", "asesoria_en_huertas", "audiologia", "cabina", "cacao",
  "cafe_gourmet", "cafeteria", "camas", "capacitacion_en_manipulacion_de_alimento",
  "captacion_y_reuso_de_agua_de_lluvia", "casa_de_empenos", "cesped_sintetico", "cimarrona", "cirugia_bariatrica",
  "cirugia_general", "cirugia_plastica", "closets", "colchones_y_descanso", "comida_asiatica", "comida_rapida",
  "construccion_de_gaviones", "consultoria_en_lactancia_materna", "cosmeticos", "dermatologia",
  "drenajes_y_alcantarillados", "elaboracion_de_curriculum", "electricidad_industrial", "energia_solar_instalaciones",
  "entrenamiento_canino", "farmacia", "fertilizantes", "fotografia_y_video_con_drones", "gasolinera",
  "gestion_de_proyectos", "gimnasio", "ginecologia", "hostel", "hotel", "huevos", "ingenieria_industrial",
  "inspeccion_de_propiedades", "instalacion_de_adoquin_y_colocacion_de_a", "instalacion_de_canoas",
  "instalacion_y_certificacion_de_red_de_gl", "instalaciones_y_armado_de_muebles", "invitaciones_digitales",
  "limpieza_de_tanques_septicos", "mantenimiento_de_extintores", "maquinaria_agricola", "mariscos",
  "mecanica_de_motos", "medicina_estetetica", "microcemento", "miel", "muebles", "muebles_de_oficina", "muralismo",
  "neumologia", "neurologia", "neuropsicologa", "nutricion_pediatrica", "ortopedia", "osteopatia",
  "pavimentacion_asfaltica", "pergolas", "pizzeria", "portones_electricos", "preparacion_de_comidas",
  "preparacion_para_examenes_de_admision", "productos_agricolas", "productos_de_limpieza", "pulido_de_concreto",
  "quiropodia", "radios_de_comunicacion", "recoleccion_de_chatarra", "refrigeracion", "reparacion_de_televisores",
  "restauracion_de_piezas_decorativas", "rotulacion", "semillas", "servicio_de_rastreo_por_gps", "sistemas_de_riego",
  "sistemas_de_seguridad", "sublimacion_y_personalizacion", "sublimaciones", "suscripciones_y_licencias",
  "tramitacion_de_pasaportes_y_visados", "transmisiones_automaticas", "urologia", "velas",
  "venta_repuestos_automotris", "viveros", "yoga",

];

const counts = (list: readonly string[]) => list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
function once(label: string, expected: readonly string[], listed: readonly string[]) {
  const n = counts(listed);
  expect(expected.filter((x) => !n.has(x)), `${label} missing from the tree`).toEqual([]);
  expect([...n].filter(([, k]) => k > 1).map(([x]) => x), `${label} listed twice`).toEqual([]);
  expect([...n.keys()].filter((x) => !expected.includes(x)), `${label} unknown`).toEqual([]);
}
const categories = GROUP_TREE.flatMap((g) => g.categories.map((c) => ({ ...c, group: g.id })));

test("21 groups with unique ids, deterministic order (services first, then the place groups)", () => {
  const ids = GROUP_TREE.map((g) => g.id);
  expect(ids).toHaveLength(21);
  expect(new Set(ids).size).toBe(21);
  expect(ids[0]).toBe("hogar");
  expect(ids.indexOf("comer")).toBeGreaterThan(ids.indexOf("hogar"));
  for (const id of ["comer", "dinero", "servicios-publicos", "agricultura", "comercios"]) expect(ids, id).toContain(id);
});

test("every live service id lands exactly once; duplicates resolve to their live id", () => {
  const all = [...new Set([...ALL_CATEGORIES.map((c) => c.id), ...DB_SERVICE_IDS])];
  once("service", all.filter((id) => !(id in DUPLICATE_SERVICE_IDS)), categories.flatMap((c) => c.services ?? []));
  for (const [duplicate, live] of Object.entries(DUPLICATE_SERVICE_IDS)) {
    expect(all, duplicate).toContain(duplicate);
    expect(treeServicePlace(duplicate)?.category.key, duplicate).toBe(treeServicePlace(live)?.category.key);
    expect(treeServicePlace(live), live).not.toBeNull();
  }
});

test("every place section lands exactly once", () => {
  once("section", PLACE_SECTIONS.map((s) => s.section), categories.flatMap((c) => (c.section ? [c.section] : [])));
});

test("every place subcategory lands exactly once and every link resolves", () => {
  const links = categories.flatMap((c) => [...(c.link && !TREE_VIEWS[c.link] ? [c.link] : []), ...(c.subcategories ?? [])]);
  once("subcategory", PLACE_SUBCATEGORIES.map((s) => s.key), links);
  for (const c of categories) if (c.link) expect(!!treeLinkHref(c.link) && !!treeLinkLabel(c.link), c.link).toBe(true);
});

test("category keys are unique, one icon per service-only category", () => {
  expect(new Set(categories.map((c) => c.key)).size).toBe(categories.length);
  for (const c of categories) expect(!!(c.icon || c.section || c.link), c.key).toBe(true);
  const icons = categories.flatMap((c) => (c.icon ? [c.icon] : []));
  expect(new Set(icons).size, "one icon per category").toBe(icons.length);
});

test("owner decisions 2026-12-09", () => {
  for (const s of ["restaurantes", "cafes", "supermercados", "pulperias", "mercados-y-carnicerias"]) expect(treeSectionPlace(s)?.group.id, s).toBe("comer");
  expect(treeGroupOfService("masajes")).toBe("belleza");
  expect(treeGroupOfService("optica_lentes")).toBe("comercios");
  expect(treeLinkHref("salud:opticas")).toBe("/salud?kind=optician");
  expect(treeGroupOfService("casa_de_empenos")).toBe("dinero");
  expect(treeGroupOfService("gestoria_tramites")).toBe("servicios-publicos");
  expect(treeGroupServiceIds("agricultura", DB_SERVICE_IDS.map((id) => ({ id }))).length).toBeGreaterThanOrEqual(10);
});

test("an admin category outside the tree keeps its database group (aliases resolved)", () => {
  expect(treeGroupOfService("nuevo_servicio_x", "hogar")).toBe("hogar");
  expect(treeGroupOfService("nuevo_servicio_x", "bienestar")).toBe("salud");
  expect(treeGroupServiceIds("salud", [{ id: "nuevo_servicio_x", groupId: "bienestar" }, { id: "psicologia" }])).toEqual(["psicologia", "nuevo_servicio_x"]);
});
