// Writes docs/categorias.md from the source (src/lib/directory/group-tree.ts) and the catalogue snapshot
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
const { businessIdsForView } = await jiti.import(path.join(root, "src/lib/directory/service-business-sections.ts"));
const catalogue = JSON.parse(fs.readFileSync(fixture, "utf8"));
const label = new Map(catalogue.map((c) => [c.id, c.label]));
const divisions = tree.serviceDivisions(catalogue);
const places = tree.firstLevelPlaces(PLACE_SECTIONS.map((s) => s.section).filter((s) => s !== "salud"));
const accounts = (href) => { const [p, q = ""] = href.split("?"); return businessIdsForView(p.slice(1), Object.fromEntries(new URLSearchParams(q))).filter((id) => label.has(id)); };
const out = [
  "# Categorías de ContrataCR", "",
  "Archivo generado con `node scripts/directory/categorias-doc.mjs` a partir de `src/lib/directory/group-tree.ts`. No se edita a mano.", "",
  "## Reglas", "",
  "1. Cada tipo de **negocio** (restaurantes, gasolineras, farmacias) es una sola categoría de primer nivel: un toque y se ven los resultados.",
  "2. Los **servicios** van en divisiones y, dentro de cada una, sus servicios.",
  "3. Profesionales y negocios nunca van en la misma lista, solo en bloques separados.",
  "4. Un servicio nunca se oculta porque exista un negocio parecido: \"Mecánica automotriz\" (servicio) y \"Talleres mecánicos\" (negocio) aparecen los dos.",
  "5. Un solo nombre por categoría en todas las pantallas. Los id y las direcciones no cambian.",
  "6. Las cuentas que son un negocio pero se registraron con perfil profesional salen en la página de su sección, en el bloque \"... con perfil en ContrataCR\".", "",
  `## Servicios: ${divisions.length} divisiones, ${divisions.reduce((n, d) => n + d.services.length, 0)} servicios`, "",
  ...divisions.flatMap((d) => [`### ${d.label.es} (${d.services.length})`, "", `Id de la división: \`${d.id}\``, "", ...d.services.map((id) => `- ${label.get(id)} (\`${id}\`)`), ""]),
  `## Negocios y lugares: ${places.length} categorías de primer nivel`, "",
  "| Categoría | Dirección | Servicios antiguos cuyas cuentas salen aquí |", "| --- | --- | --- |",
  ...places.map((p) => `| ${p.label.es} | \`${p.href}\` | ${accounts(p.href).map((id) => `\`${id}\``).join(", ")} |`), "",
  "\"Clínicas y consultorios\" (`/salud`) existe, pero está apagada (`DIR_HEALTH_ENABLED`); mientras tanto solo se ven las ópticas.", "",
];
fs.writeFileSync(path.join(root, "docs/categorias.md"), out.join("\n"));
console.log(`docs/categorias.md: ${divisions.length} divisions, ${places.length} businesses`);
