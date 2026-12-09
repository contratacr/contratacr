// Unit spec of the group tree (src/lib/directory/group-tree.ts, taxonomy study 2026-12-09, rollout step 2). No browser.
// Every service id (code catalogue + the admin categories of the database), every place section and every place
// subcategory lands EXACTLY ONCE, links resolve and the owner decisions of 2026-12-09 hold.
// Usage: node --test tests/unit/group-tree.test.mjs (needs node_modules: jiti).
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

const root = process.cwd();
const { createJiti } = await import(path.join(root, "node_modules/jiti/lib/jiti.mjs"));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const tree = await jiti.import(path.join(root, "src/lib/directory/group-tree.ts"));
const { ALL_CATEGORIES } = await jiti.import(path.join(root, "src/lib/data/categories.ts"));
const { PLACE_SUBCATEGORIES } = await jiti.import(path.join(root, "src/lib/directory/place-subcategories.ts"));
const { PLACE_SECTIONS } = await jiti.import(path.join(root, "src/lib/directory/place-verticals.ts"));

// Admin categories of the database (public catalogue /api/categories/approved on test, 2026-12-09; hidden ids excluded:
// they are aliases of a live id). A category approved later lands in its database group (treeGroupOfService fallback).
const DB_SERVICE_IDS = [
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

const counts = (list) => list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
const once = (label, expected, listed) => {
  const n = counts(listed);
  assert.deepEqual(expected.filter((x) => !n.has(x)), [], `${label} missing from the tree`);
  assert.deepEqual([...n].filter(([, k]) => k > 1).map(([x]) => x), [], `${label} listed twice`);
  assert.deepEqual([...n.keys()].filter((x) => !expected.includes(x)), [], `${label} unknown`);
};
const categories = tree.GROUP_TREE.flatMap((g) => g.categories.map((c) => ({ ...c, group: g.id })));

test("21 groups with unique ids, deterministic order (services first, then the place groups)", () => {
  const ids = tree.GROUP_TREE.map((g) => g.id);
  assert.equal(ids.length, 21);
  assert.equal(new Set(ids).size, 21);
  assert.equal(ids[0], "hogar");
  assert.ok(ids.indexOf("comer") > ids.indexOf("hogar"));
  for (const id of ["comer", "dinero", "servicios-publicos", "agricultura", "comercios"]) assert.ok(ids.includes(id), id);
});

test("every service id lands exactly once", () => {
  const expected = [...new Set([...ALL_CATEGORIES.map((c) => c.id), ...DB_SERVICE_IDS])];
  once("service", expected, categories.flatMap((c) => c.services ?? []));
});

test("every place section lands exactly once", () => {
  once("section", PLACE_SECTIONS.map((s) => s.section), categories.flatMap((c) => (c.section ? [c.section] : [])));
});

test("every place subcategory lands exactly once and every link resolves", () => {
  const links = categories.flatMap((c) => [...(c.link && !tree.TREE_VIEWS[c.link] ? [c.link] : []), ...(c.subcategories ?? [])]);
  once("subcategory", PLACE_SUBCATEGORIES.map((s) => s.key), links);
  for (const c of categories) if (c.link) assert.ok(tree.treeLinkHref(c.link) && tree.treeLinkLabel(c.link), c.link);
});

test("category keys are unique and every category has an icon or a place", () => {
  assert.equal(new Set(categories.map((c) => c.key)).size, categories.length);
  for (const c of categories) assert.ok(c.icon || c.section || c.link, c.key);
  const icons = categories.flatMap((c) => (c.icon ? [c.icon] : []));
  assert.equal(new Set(icons).size, icons.length, "one icon per category");
});

test("owner decisions 2026-12-09", () => {
  const sectionGroup = (s) => tree.treeSectionPlace(s)?.group.id;
  for (const s of ["restaurantes", "cafes", "supermercados", "pulperias", "mercados-y-carnicerias"]) assert.equal(sectionGroup(s), "comer", s);
  assert.equal(tree.treeGroupOfService("masajes"), "belleza");
  assert.equal(tree.treeGroupOfService("optica_lentes"), "comercios");
  assert.equal(tree.treeLinkHref("salud:opticas"), "/salud?kind=optician");
  assert.equal(tree.treeGroupOfService("casa_de_empenos"), "dinero");
  assert.equal(tree.treeGroupOfService("gestoria_tramites"), "servicios-publicos");
  assert.ok(tree.treeGroupServiceIds("agricultura", DB_SERVICE_IDS.map((id) => ({ id }))).length >= 10);
});

test("an admin category outside the tree keeps its database group (aliases resolved)", () => {
  assert.equal(tree.treeGroupOfService("nuevo_servicio_x", "hogar"), "hogar");
  assert.equal(tree.treeGroupOfService("nuevo_servicio_x", "bienestar"), "salud");
  assert.deepEqual(tree.treeGroupServiceIds("salud", [{ id: "nuevo_servicio_x", groupId: "bienestar" }, { id: "psicologia" }]), ["psicologia", "nuevo_servicio_x"]);
});
