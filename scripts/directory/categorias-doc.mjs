// Writes docs/categorias.md from the source (src/lib/directory/category-tree.ts) and the catalogue snapshot
// tests/fixtures/catalogo-servicios.json. With --catalogo it first refreshes the snapshot: ONE public GET.
//   node scripts/directory/categorias-doc.mjs [--catalogo]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fixture = path.join(root, "tests/fixtures/catalogo-servicios.json");
if (process.argv.includes("--catalogo")) {
  const r = await fetch("https://contratacr.com/api/categories/approved");
  if (!r.ok) throw new Error(`catalogue: ${r.status}`);
  const rows = (await r.json()).categories.filter((c) => !c.isHidden).map(({ id, label, labelEn, groupId }) => ({ id, label, labelEn, groupId })).sort((a, b) => (a.id < b.id ? -1 : 1));
  fs.writeFileSync(fixture, `[\n${rows.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`);
}
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const tree = await jiti.import(path.join(root, "src/lib/directory/group-tree.ts"));
const { PLACE_SECTIONS } = await jiti.import(path.join(root, "src/lib/directory/place-verticals.ts"));
const { CATEGORY_TREE } = await jiti.import(path.join(root, "src/lib/directory/category-tree.ts"));
const catalogue = JSON.parse(fs.readFileSync(fixture, "utf8"));
const label = new Map(catalogue.map((c) => [c.id, c.label]));
// Every row of the tree, as served today (Salud off: only the opticians).
const enabled = PLACE_SECTIONS.map((s) => s.section).filter((s) => s !== "salud");
const menu = tree.categoryMenu(catalogue, enabled);
const line = (r) => {
  const pad = "  ".repeat(r.depth), yelp = r.row.y.startsWith("~") ? `sin equivalente en Yelp, junto a ${r.row.y.slice(1)}` : r.row.y;
  if (r.type === "title") return `${pad}- **${r.label.es}** (solo título) · ${yelp}`;
  if (r.type === "service") return `${pad}- ${label.get(r.service)} · servicio \`${r.service}\` · ${yelp}`;
  const accounts = (r.row.legacy ?? []).filter((id) => label.has(id));
  return `${pad}- ${r.label.es} · ${r.services.length ? `profesionales de ${r.services.map((id) => `\`${id}\``).join(", ")} y ` : ""}negocios \`${r.href}\`${accounts.length ? ` (cuentas de ${accounts.map((id) => `\`${id}\``).join(", ")})` : ""} · ${yelp}`;
};
const count = (h, type) => h.rows.filter((r) => (type === "both" ? r.type === "place" && r.services.length > 0 : r.type === type && !(r.type === "place" && r.services.length > 0))).length;
const merged = menu.flatMap((h) => h.rows.filter((r) => r.type === "place" && r.services.length).map((r) => `| ${r.label.es} | ${h.label.es} | \`${r.href}\` | ${r.services.map((id) => `${label.get(id)} (\`${id}\`)`).join(", ")} |`));
const exceptions = menu.flatMap((h) => h.rows.filter((r) => r.row.y.startsWith("~")).map((r) => `| ${r.type === "service" ? label.get(r.service) : r.label.es} | ${r.type === "service" ? `\`${r.service}\`` : `\`${r.href}\``} | ${h.label.es} | ${r.row.y.slice(1)} |`));
const rows = (type) => menu.reduce((n, h) => n + count(h, type), 0);
const out = [
  "# Categorías de ContrataCR", "",
  "Archivo generado con `node scripts/directory/categorias-doc.mjs` a partir de `src/lib/directory/category-tree.ts`. No se edita a mano.", "",
  "## Reglas", "",
  "1. Un solo árbol para negocios y servicios, con los mismos 21 encabezados de Yelp y, dentro de cada uno, la categoría madre que usa Yelp (decisión del dueño, 2026-12-22). Solo se comparte la estructura: los textos, los íconos y el diseño son nuestros.",
  "2. Fuentes: https://docs.developer.yelp.com/docs/resources-categories y https://business.yelp.com/resources/articles/yelp_category_list/.",
  "3. Un encabezado abre sus categorías; una categoría abre sus resultados con un toque.",
  "4. Mismo árbol, nombres y orden en la portada, Categorías (`/servicios`), el menú de computadora, \"Más categorías\", las sugerencias y los selectores de servicios.",
  "5. Los 21 encabezados siempre se muestran; uno vacío abre un aviso tranquilo. Una categoría sin contenido no se lista.",
  "6. Una sola fila por intención, como Yelp: el tipo de negocio y el servicio que hace lo mismo son una categoría (\"Talleres mecánicos\" incluye la mecánica automotriz). Una fila es UN tipo de negocio (dueño, 2026-12-26): quien busca panaderías ve solo panaderías. Una sección que junta varios (`/cafes`, `/bancos`) no tiene fila; su página es el \"Todos los tipos\" de su filtro y nunca el destino de una búsqueda. Su página muestra a los profesionales y a los negocios en bloques separados, y las direcciones de antes siguen funcionando.",
  "7. Los servicios conservan el nombre del catálogo. Los id y las direcciones no cambian.",
  "8. En una página de resultados, profesionales y negocios siguen en bloques separados.",
  `9. Orden de los encabezados (dueño, 2026-12-28; HEADING_ORDER): uno de servicios y uno de negocios, por turnos. Los de servicios van por demanda medida (búsquedas en producción, 2 ago a 1 oct 2026); los de negocios son una lista curada, sin medición. Nunca por pago. "Más categorías" abre con cuatro listas cortas, como Yelp: Popular, Bebidas y antojos, Spas y salones, y Servicios para el carro («Popular» son los tres servicios más buscados en ContrataCR).`, "",
  `## Resumen: ${menu.length} encabezados, ${rows("both")} categorías con negocios y profesionales, ${rows("service")} solo de servicios y ${rows("place")} solo de negocios`, "",
  "| Encabezado | Yelp | Id | Las dos cosas | Solo servicios | Solo negocios |", "| --- | --- | --- | --- | --- | --- |",
  ...menu.map((h) => `| ${h.label.es} | ${CATEGORY_TREE.find((x) => x.id === h.id).y} | \`${h.id}\` | ${count(h, "both")} | ${count(h, "service")} | ${count(h, "place")} |`), "",
  ...menu.flatMap((h) => [`## ${h.label.es}`, "", ...(h.rows.length ? h.rows.map(line) : ["Sin contenido por ahora."]), ""]),
  `## Categorías unidas: ${merged.length}`, "",
  "| Categoría | Encabezado | Página | Servicios que incluye |", "| --- | --- | --- | --- |", ...merged, "",
  `## Excepciones: ${exceptions.length} categorías nuestras sin una igual en Yelp`, "",
  "Van junto a la más cercana.", "",
  "| Categoría | Id o dirección | Encabezado | Junto a (Yelp) |", "| --- | --- | --- | --- |", ...exceptions, "",
  "\"Clínicas y consultorios\" (`/salud`) y sus tipos están en el árbol, pero la sección está apagada (`DIR_HEALTH_ENABLED`); mientras tanto se ven los servicios (Odontología, Fisioterapia...) y las ópticas, en Compras.", "",
];
fs.writeFileSync(path.join(root, "docs/categorias.md"), out.join("\n"));
console.log(`docs/categorias.md: ${menu.map((h) => `${h.label.es} ${count(h, "both")}+${count(h, "service")}+${count(h, "place")}`).join(" | ")}; ${exceptions.length} exceptions`);
