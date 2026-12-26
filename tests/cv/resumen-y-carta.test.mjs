import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";

const lib = await build({ stdin: { contents: 'export * from "@/lib/cv/resumen"; export * from "@/lib/cv/carta-desde-texto"; export { cartaInicial, enLista } from "@/lib/cv/documento"; export { maquetar } from "@/lib/cv/maquetar"; export { pdfDelCvEnBytes } from "@/lib/cv/pdf-documento";', resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", external: ["jspdf"] });
const { resumenesPosibles, otroResumen, cartaDesdeTexto, enLista, maquetar, pdfDelCvEnBytes } = await import("data:text/javascript;base64," + Buffer.from(lib.outputFiles[0].text.replaceAll('import("jspdf")', "Promise.reject()")).toString("base64"));
const { jsPDF } = createRequire(import.meta.url)("jspdf");

const trabajo = (title, organization, period) => ({ title, organization, period, description: "" });
const cv = (o = {}) => ({ idioma: "es", nombre: "Ana Prueba", titular: "Cajera", correo: "", telefono: "", ubicacion: "", enlace: "", resumen: "", experiencia: [trabajo("Cajera de tienda", "Súper Prueba", "2021 – Present"), trabajo("Dependienta", "Tienda Dos", "2018 – 2020")], educacion: [trabajo("Bachillerato", "Liceo Prueba", "2017")], certificaciones: [], habilidades: ["Atención al cliente", "Manejo de caja", "Excel", "Inventario", "Inglés"], idiomas: [], sugeridas: [], ...o });

test("cada toque da otra redacción y vuelve a la primera", () => {
  const c = cv(), opciones = resumenesPosibles(c), vistas = [];
  assert.ok(opciones.length >= 4);
  for (let i = 0; i < opciones.length; i++) { c.resumen = otroResumen(c); vistas.push(c.resumen); }
  assert.equal(new Set(vistas).size, opciones.length);
  assert.equal(otroResumen(c), vistas[0]);
});
test("suena a la persona: sin frases hechas ni datos que no dio", () => {
  for (const idioma of ["es", "en"]) for (const o of [{}, { experiencia: [] }, { educacion: [] }, { habilidades: [] }, { experiencia: [], educacion: [] }, { titular: "" }]) {
    for (const r of resumenesPosibles(cv({ ...o, idioma }))) {
      assert.doesNotMatch(r, /responsable|puntual|proactiv|ganas de|apasionad|orientad|responsible|punctual|eager|passion|undefined|\[|\s\.|\.\.|  /i, r);
      assert.ok(r.length <= 600);
      for (const anio of r.match(/\d{4}/g) ?? []) assert.equal(anio, "2021");
    }
  }
  assert.deepEqual(resumenesPosibles(cv({ titular: "", experiencia: [], educacion: [], habilidades: [] })), []);
  assert.ok(resumenesPosibles(cv({ habilidades: ["Playwright", "Atención al cliente", "Inglés"] })).some((r) => r.includes("Playwright, atención al cliente e inglés")));
  assert.equal(enLista(["Excel", "inglés"], "es"), "Excel e inglés");
});
test("la carta que ya tiene pasa entera a las partes, sin encabezado ni despedida", () => {
  const r = cartaDesdeTexto("Ana Prueba\nAtenas\n\nAsunto: Puesto de cajera\n\nEstimados señores:\n\nLes escribo por el puesto de cajera que publicaron.\n\nTrabajé cinco años en caja en un supermercado.\n\nMe gusta que la tienda quede cerca de mi casa.\n\nPuedo ir a una entrevista cualquier día.\n\nAtentamente,\nAna Prueba");
  assert.deepEqual(r, { apertura: "Les escribo por el puesto de cajera que publicaron.", porQueEncajo: "Trabajé cinco años en caja en un supermercado.", porQueLaEmpresa: "Me gusta que la tienda quede cerca de mi casa.", cierre: "Puedo ir a una entrevista cualquier día.", asunto: "Puesto de cajera" });
  assert.equal(cartaDesdeTexto("Hola"), "corta");
  assert.equal(cartaDesdeTexto("palabra ".repeat(400)), "larga");
});
test("los párrafos del documento terminan parejos a la derecha, menos la última línea", async () => {
  const c = cv({ resumen: "Trabajo en caja y atiendo a las personas que llegan a la tienda todos los días. ".repeat(5) + "**Fin** del texto." });
  const m = maquetar(new jsPDF({ unit: "pt", format: "letter" }), c);
  const ops = m.paginas[0].filter((o) => o.t === "texto" && /caja y atiendo|personas|tienda|días/.test(o.s) && o.seccion === "resumen");
  const lineas = Object.values(Object.groupBy(ops, (o) => o.y)).map((l) => Math.max(...l.map((o) => o.x + o.ancho)));
  assert.ok(lineas.length >= 3, String(lineas.length));
  for (const fin of lineas.slice(0, -1)) assert.ok(Math.abs(fin - lineas[0]) < 0.6, lineas.join(" "));
  const pdf = Buffer.from(await pdfDelCvEnBytes(c, jsPDF)).toString("latin1");
  assert.match(pdf, /[\d.]+ Tw/);
  assert.equal((pdf.match(/^0 Tw$/gm) ?? []).length, (pdf.match(/^\d+\.\d{3} Tw$/gm) ?? []).length);
});
