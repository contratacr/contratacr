// The image of a shared link (src/lib/seo/tarjeta.tsx). Fails when a public page type loses its own image, when an image file
// changes its size, or when a page writes an `openGraph` without going through the shared helper. Node built-ins only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const APP = "src/app/[locale]";
const read = (file) => readFileSync(file, "utf8");
const files = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files(full, out); else out.push(full);
  }
  return out;
};
const all = files(APP);

test("every page type that people share draws its own image", () => {
  for (const dir of ["", "profesionales", "profesionales/[slug]", "buscar/[servicio]/[lugar]", "categorias/[seccion]", "negocios/[slug]", "marca/[slug]", "empleos", "empleos/[id]",
    "promociones", "promociones/[id]", "solicitudes", "solicitudes/[id]", "publicar-solicitud", "cotizar", "guias-de-precios", "guias-de-precios/[servicio]", "vehiculos/v/[slug]", "inmuebles/i/[slug]"]) {
    assert.ok(existsSync(join(APP, dir, "opengraph-image.tsx")), `${dir || "home"} has no opengraph-image.tsx`);
  }
});

test("every image is 1200x630, with literal metadata for the main build stub", () => {
  assert.match(read("src/lib/seo/tarjeta-de-ficha.ts"), /OG_TAMANO = \{ width: 1200, height: 630 \}/);
  assert.match(read("src/lib/seo/tarjeta.tsx"), /TAMANO = \{ width: 1200, height: 630 \}/);
  assert.match(read("src/lib/seo/imagen-social.ts"), /IMAGEN_ANCHO = 1200, IMAGEN_ALTO = 630/);
  for (const file of all.filter((f) => /opengraph-image\.tsx$/.test(f))) {
    const source = read(file);
    assert.match(source, /export const size = (OG_TAMANO|\{ width: 1200, height: 630 \});/, `${file}: size`);
    assert.match(source, /export const contentType = (OG_TIPO|"image\/png");/, `${file}: contentType`);
    assert.match(source, /export const alt = "[^"]+";/, `${file}: alt`);
  }
});

test("the pages point to their own image", () => {
  const uses = {
    "buscar/page.tsx": /rutaDeImagenDeBusqueda\(\{ servicio: categoriaValida/, "profesionales/[slug]/layout.tsx": /`\/profesionales\/\$\{pro\.slug\}`/,
    "negocios/[slug]/page.tsx": /tarjetaSocial\(locale,place\.name,description,path\)/, "negocios/[slug]/menu/page.tsx": /tarjetaSocial\([^)]*`\/negocios\/\$\{slug\}`\)/,
    "marca/[slug]/page.tsx": /tarjetaSocial\([^)]*,path\)/, "vehiculos/v/[slug]/page.tsx": /tarjetaSocial\([^)]*,path\)/, "inmuebles/i/[slug]/page.tsx": /tarjetaSocial\([^)]*,path\)/,
    "empleos/[id]/page.tsx": /imagen: ruta/, "promociones/[id]/page.tsx": /imagen: ruta/, "solicitudes/[id]/page.tsx": /imagen: ruta/, "guias-de-precios/[servicio]/page.tsx": /imagen: priceGuidePath/,
    "empleos/layout.tsx": /imagen: "\/empleos"/, "promociones/layout.tsx": /imagen: "\/promociones"/, "solicitudes/layout.tsx": /imagen: "\/solicitudes"/, "guias-de-precios/page.tsx": /imagen: "\/guias-de-precios"/,
    "cotizar/page.tsx": /"\/cotizar"\)/, "publicar-solicitud/page.tsx": /"\/publicar-solicitud"\)/, "asistente/page.tsx": /rutaDeImagenDeSeccion\('asistente'\)/, "herramientas/page.tsx": /rutaDeImagenDeSeccion\("herramientas"\)/,
  };
  for (const [file, pattern] of Object.entries(uses)) assert.match(read(join(APP, file)), pattern, `${file} does not point to its own image`);
  // Each directory section: its page names its own section, directly or through the shared metadata of the sections.
  assert.match(read("src/lib/seo/section-metadata.ts"), /\.\.\.tarjetaSocial\(locale, full, about, rutaDeImagenDeSeccion\(section\)\)/);
  for (const [, section] of read("src/lib/directory/place-verticals.ts").matchAll(/^\s*\{section:'([a-z-]+)'/gm)) {
    const source = read(join(APP, section, "page.tsx"));
    assert.ok(source.includes(`rutaDeImagenDeSeccion('${section}')`) || source.includes(`return sectionMetadata('${section}',`), `/${section} does not point to its own image`);
  }
});

test("no page writes an openGraph without an image", () => {
  // The professional's own website (/sitio) is not a ContrataCR page and keeps its own card.
  for (const file of all.filter((f) => /(page|layout)\.tsx$/.test(f) && !f.includes("/sitio/"))) {
    const source = read(file);
    if (/openGraph\s*:/.test(source)) assert.match(source, /openGraph: \{ \.\.\.social\.openGraph|images: (social\.openGraph\.images|\[\{ url: socialImage, width: 1200, height: 630, alt)/, `${file}: openGraph without the shared image`);
  }
});

test("the texts of the cards exist in both languages", () => {
  const list = /PANTALLAS_CON_IMAGEN = \[([\s\S]*?)\] as const/.exec(read("src/lib/seo/tarjeta-de-seccion.ts"))[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  for (const locale of ["es", "en"]) {
    const texts = JSON.parse(read(`messages/${locale}.json`)).tarjetaSocial.pantallas;
    for (const key of list) assert.ok(texts[key]?.titulo && texts[key]?.detalle, `${locale}: ${key}`);
  }
});

test("the main build stub carries the image version, so a redraw gets a new address", () => {
  const script = read("scripts/cloudflare/select-worker-routes.mjs");
  assert.match(script, /Image version: \$\{imageVersion\}/);
  assert.match(read("src/lib/seo/imagen-social.ts"), /VERSION_DE_IMAGEN = "[\w-]+"/);
});
