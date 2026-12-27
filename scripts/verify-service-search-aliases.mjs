import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";

const modules = new Map();
function loadModule(path) {
  if (modules.has(path)) return modules.get(path);
  const exports = {};
  modules.set(path, exports);
  const source = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, console, setTimeout, clearTimeout,
    require: (name) => {
      assert.ok(name.startsWith("@/"), `Unexpected dependency: ${name}`);
      return loadModule(name.slice(2));
    },
  });
  return exports;
}
const api = loadModule("lib/data/categories");
const { servicioSugerido } = loadModule("lib/data/sugerir-servicio");
const approved = [
  ["rotulacion", "Rotulación"],
  ["consultoria_alimentaria", "Consultoría para negocios de alimentos"],
  ["capacitacion_en_manipulacion_de_alimento", "Capacitación en manipulación de alimentos"],
  ["reparacion_de_televisores", "Reparación de televisores"],
  ["preparacion_para_examenes_de_admision", "Preparación para exámenes de admisión"],
  ["electricidad_industrial", "Electricidad industrial"],
  ["gestoria_tramites", "Gestoría de trámites"],
  ["cesped_sintetico", "Césped sintético"],
  ["instalaciones_y_armado_de_muebles", "Instalaciones y armado de muebles"],
  ["neuropsicologa", "Neuropsicología"],
  ["elaboracion_de_curriculum", "Elaboración de currículum"],
  ["asistente_administrativo", "Asistente administrativo"],
  ["manufactura", "Manufactura industrial"],
  ["vendedor", "Vendedor"],
  ["instalacion_de_canoas", "Instalación y reparación de canoas"],
  ["sublimaciones", "Sublimación"],
].map(([id, label]) => ({ id, label, groupId: "profesional" }));

test("aliases never create or publish a pending service", () => {
  api.setCustomCategories(approved);
  assert.equal(api.getAllCategories().some(c => c.id === "imprenta"), false);
  assert.equal(api.searchCategories("litografía").some(c => c.id === "imprenta"), false);
});

test("reviewed wording reaches the real service in both search and intent resolution", () => {
  api.setCustomCategories(approved);
  const cases = [
    ["contabilidad para pymes", "contabilidad"],
    ["contadora", "contabilidad"],
    ["reclutamiento y selección", "recursos_humanos"],
    ["headhunter", "recursos_humanos"],
    ["creación de cv", "elaboracion_de_curriculum"],
    ["crear cv", "elaboracion_de_curriculum"],
    ["servicio al cliente desde casa", "asistente_administrativo"],
    ["atención al cliente", "asistente_administrativo"],
    ["customer service", "asistente_administrativo"],
    ["producción de empaques", "manufactura"],
    ["fabricación de plásticos", "manufactura"],
    ["materiales reciclables", "manufactura"],
    ["fontanería", "plomeria"],
    ["técnico línea blanca", "reparacion_electrodomesticos"],
    ["construcción llave en mano", "construccion"],
    ["apertura de vehículo por llaves adentro", "cerrajeria"],
    ["manicura", "unhas"],
    ["pedicura", "unhas"],
    ["sistemas de bombeo", "bombas_agua"],
    ["respuesta armada inmediata", "monitoreo_alarmas"],
    ["servicios electromecánicos", "electromecanica"],
    ["electricista industrial", "electricidad_industrial"],
    ["control de accseso", "control_acceso"],
    ["registro pyme meic", "gestoria_tramites"],
    ["exoneraciones tributarias", "asesoria_tributaria"],
    ["consultoría iso", "consultoria"],
    ["consultoría alimentaria", "consultoria_alimentaria"],
    ["asesoría para restaurantes", "consultoria_alimentaria"],
    ["food business consulting", "consultoria_alimentaria"],
    ["carné de manipulación de alimentos", "capacitacion_en_manipulacion_de_alimento"],
    ["clases paa ucr itcr", "preparacion_para_examenes_de_admision"],
    ["reparación de tv", "reparacion_de_televisores"],
    ["signage", "rotulacion"],
    ["zacate sintético", "cesped_sintetico"],
    ["furniture assembly", "instalaciones_y_armado_de_muebles"],
    ["neuropsicología", "neuropsicologa"],
    ["ventas", "vendedor"],
    ["agente de ventas", "vendedor"],
    ["asesor de ventas", "vendedor"],
    ["impulsadora", "vendedor"],
    ["clase de pizza", "clases_cocina"],
    ["curso de pizza", "clases_cocina"],
    ["canoas metálicas", "instalacion_de_canoas"],
    ["instalador eléctrico", "electricidad"],
    ["farmacia", "farmacias"],
    ["gasolinera", "gasolineras"],
    ["cafetería", "cafeterias"],
    ["regalos personalizados", "sublimaciones"],
  ];
  for (const [query, id] of cases) {
    assert.equal(api.resolveStrongCategoryIntent(query)?.id, id, `intent: ${query}`);
    assert.ok(api.searchCategories(query).slice(0, 6).some(c => c.id === id), `search: ${query}`);
  }
});

test("the short Imprenta name gains printing vocabulary only when approved", () => {
  api.setCustomCategories([...approved, { id: "imprenta", label: "Imprenta", groupId: "profesional" }]);
  for (const query of ["litografía", "impresión comercial", "impresión de volantes", "print shop", "commercial printing"]) {
    assert.equal(api.resolveStrongCategoryIntent(query)?.id, "imprenta", query);
    assert.equal(api.searchCategories(query)[0]?.id, "imprenta", query);
  }
  assert.equal(api.getAllCategories().find(c => c.id === "imprenta").label, "Imprenta");
  api.setCustomCategories(approved);
});

test("generic rejected requests do not become forced service suggestions", () => {
  for (const query of ["Pymes", "Certificaciones", "Freelance", "Servicios profesionales", "Técnico en mantenimiento", "Audio"]) {
    assert.equal(servicioSugerido(query), null, query);
  }
  assert.equal(servicioSugerido("Electricista industrial"), "electricidad_industrial");
});

test("overlay refresh preserves base vocabulary and reviewed aliases", () => {
  api.setCustomCategories([...approved, { id: "contabilidad", label: "Contabilidad y finanzas", groupId: "profesional" }]);
  const category = api.getAllCategories().find(c => c.id === "contabilidad");
  assert.ok(category.keywords.includes("CPA"));
  assert.ok(category.keywords.includes("contadora"));
  assert.equal(new Set(category.keywords).size, category.keywords.length);
});

test("a cold autocomplete API loads approved aliases before answering", async () => {
  api.setCustomCategories([]);
  const exports = {};
  const source = readFileSync(new URL("../src/app/api/search/suggestions/route.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, console, URL, process: { env: {} },
    require: (name) => {
      if (name === "next/server") return { NextResponse: { json: value => value } };
      if (name === "next/cache") return { unstable_cache: fn => fn };
      if (name === "@/lib/data/server-category-catalog") return { ensureServerCategoryCatalog: async () => api.setCustomCategories(approved) };
      if (name === "@/lib/data/categories") return api;
      // Only the section names are read here (no directory in this test).
      if (name === "@/lib/search/directory-search") return { DIRECTORY_SECTION_LABELS: {} };
      if (name === "@/lib/search/suggestion-dedupe") return loadModule("lib/search/suggestion-dedupe");
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  const answer = await exports.GET({ url: "https://example.test/api/search/suggestions?q=asesoria%20para%20restaurantes" });
  assert.equal(answer.suggestions[0]?.id, "consultoria_alimentaria");
  const pending = await exports.GET({ url: "https://example.test/api/search/suggestions?q=litografia" });
  assert.equal(pending.suggestions.some(c => c.id === "imprenta"), false);
});

test("literal service names precede an exact synonym of another service", () => {
  api.setCustomCategories([]);
  for (const [query, locale] of [["Flete", "es"], ["fletes", "es"], ["Freight", "en"]]) {
    const matches = api.searchCategories(query, locale);
    assert.equal(matches[0]?.id, "fletes", query);
    assert.ok(api.categoryLabelSearchScore(matches[0], query, locale) > 110, query);
  }
  assert.ok(api.searchCategories("flete").some(item => item.id === "mudanzas"));
  assert.equal(api.searchCategories("Mudanzas", "es")[0]?.id, "mudanzas");
  assert.equal(api.searchCategories("Moving", "en")[0]?.id, "mudanzas");
});
test("the bilingual local catalogue preserves literal freight ranking after the operational overlay", () => {
  try {
    api.setCustomCategories([{ id:"fletes",label:"Fletes y carga",labelEn:"Freight & hauling",groupId:"vehiculos" }]);
    assert.equal(api.getCategoryLabel("fletes","en"),"Freight & hauling");
    for(const [query,locale] of [["Flete","es"],["Freight","en"]]) {
      const matches=api.searchCategories(query,locale);
      assert.equal(matches[0]?.id,"fletes");
      assert.equal(new Set(matches.map(c=>c.id)).size,matches.length);
    }
    assert.ok(api.searchCategories("Flete","es").some(c=>c.id==="mudanzas"));
  } finally {api.setCustomCategories([]);}
});

test("sales wording does not take over neighbouring services", () => {
  api.setCustomCategories([...approved, { id: "muebles", label: "Muebles", groupId: "comercios" }, { id: "venta_repuestos_automotris", label: "Repuestos automotriz", groupId: "automotriz" }, { id: "pizzeria", label: "Pizzería", groupId: "comercios" }]);
  for (const query of ["venta de muebles", "repuestos para carro", "venta de equipo médico", "pizza a domicilio", "ingeniería eléctrica", "bienes raíces"]) {
    const first = api.searchCategories(query)[0]?.id;
    assert.ok(first && !["vendedor", "clases_cocina", "electricidad"].includes(first), `${query} -> ${first}`);
  }
  api.setCustomCategories(approved);
});

test("car alarms and home alarms reach different services", () => {
  api.setCustomCategories([...approved, { id: "alarmas", label: "Alarmas para casas y negocios", groupId: "hogar" }, { id: "alarmas_para_vehiculos", label: "Alarmas para vehículos", groupId: "automotriz" }]);
  const cases = [
    ["alarma de carro", "alarmas_para_vehiculos"], ["alarma para carro", "alarmas_para_vehiculos"],
    ["instalar alarma al carro", "alarmas_para_vehiculos"], ["alarma de moto", "alarmas_para_vehiculos"],
    ["car alarm", "alarmas_para_vehiculos"], ["alarma de casa", "alarmas"], ["alarma para negocio", "alarmas"],
    ["instalación de alarmas", "alarmas"], ["alarmas contra robo", "alarmas"], ["monitoreo de alarmas", "monitoreo_alarmas"],
  ];
  for (const [query, id] of cases) assert.equal(api.searchCategories(query)[0]?.id, id, query);
  api.setCustomCategories(approved);
});

test("finishing work wording reaches remodeling", () => {
  for (const query of ["acabados", "remodelaciones y acabados", "acabados de construcción"]) {
    assert.equal(api.searchCategories(query)[0]?.id, "remodelacion", query);
  }
});

test("molding technician wording reaches industrial manufacturing", () => {
  for (const query of ["técnico de moldeo", "operario de moldeo", "moldeo por inyección", "molding technician"]) {
    assert.equal(api.searchCategories(query)[0]?.id, "manufactura", query);
  }
});

test("somebody who does a bit of everything: the trades, never one alone nor a general doctor", () => {
  api.setCustomCategories(approved);
  for (const words of ["todero", "handyman", "mantenimiento general", "reparaciones del hogar"]) {
    const ids = api.searchCategories(words).map((c) => c.id);
    for (const id of ["electricidad", "plomeria", "remodelacion"]) assert.ok(ids.includes(id), `${words}: ${id}`);
    assert.equal(ids.includes("medicina_domicilio"), false, words);
  }
  assert.equal(api.searchCategories("electrisista")[0].id, "electricidad");
  assert.equal(api.searchCategories("mantenimiento de carros")[0].id, "mecanica");
  assert.equal(api.searchCategories("mantenimiento de jardines")[0].id, "jardineria");
});
