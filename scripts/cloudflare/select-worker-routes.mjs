// Split Workers (docs/infra/pro-worker-split.md, production: docs/infra/prod-worker-split.md). CI-only: prunes the route
// files of a FRESH checkout before `opennextjs-cloudflare build`, so one codebase gives three Worker bundles. Never run it
// in a working tree you keep.
//   main: every page and route except what the Pro and aux Workers serve.
//   pro:  the Pro space pages (/dashboard/pro, /pro-preview), plus the shared root, locale and dashboard layouts, and the
//         social images (opengraph-image, twitter-image), which carry @vercel/og (resvg.wasm, about 0.6 MB gzip).
//   aux:  only routes that draw no page: /api/pro, the assistant and the three server PDFs (public CV, application document, own CV),
//         which carry the Node build of jspdf (about 0.27 MB gzip); /api/pro is about a third of the Pro code.
// In the main build each social image file becomes a stub with the same metadata exports (size, alt, contentType), so the
// pages still print their og:image tags; the image itself is drawn by the Pro Worker (cloudflare-worker.js SOCIAL_IMAGE_PATH).
// Only Next route files are removed (page, route, metadata images, robots, sitemap); other modules stay, unused.
// Usage: node scripts/cloudflare/select-worker-routes.mjs <main|pro|aux>
import { existsSync, readdirSync, rmSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const mode = process.argv[2];
if (!["main", "pro", "aux"].includes(mode)) throw new Error("Usage: select-worker-routes.mjs <main|pro|aux>");
if (!process.env.CI && !process.env.CCR_ALLOW_ROUTE_PRUNE) throw new Error("Refusing to prune routes outside CI (set CCR_ALLOW_ROUTE_PRUNE=1 in a disposable copy).");

const APP = "src/app";
// Pro Worker folders (keep in sync with PRO_PATH in cloudflare-worker.js).
const PRO = [/^\[locale\]\/dashboard\/pro(\/|$)/, /^\[locale\]\/pro-preview(\/|$)/];
// Aux Worker folders and files (keep in sync with AUX_PATH in cloudflare-worker.js).
// The assistant (/api/asistente) and the guided answer it reuses (/api/ai-assistant) live together on aux: one imports the other.
const AUX_DIRS = [/^api\/pro(\/|$)/, /^api\/asistente(\/|$)/, /^api\/ai-assistant(\/|$)/, /^api\/direct-chat\/voz(\/|$)/, /^api\/archivos(\/|$)/, /^api\/aseguradoras(\/|$)/, /^api\/tiempo-real(\/|$)/, /^logos-negocio(\/|$)/];
const SOCIAL_IMAGE = /(^|\/)(opengraph-image|twitter-image)\.(tsx?|jsx?)$/;
const AUX_FILES = [/^\[locale\]\/profesionales\/\[slug\]\/cv\/route\.ts$/, /^api\/jobs\/applications\/\[id\]\/documento\/route\.ts$/, /^api\/support\/guest\/\[id\]\/archivo\/route\.ts$/, /^api\/cv\/documento\/\[id\]\/route\.ts$/];
const ROUTE_FILE = /^(page|route|default|opengraph-image|twitter-image|icon|apple-icon|robots|sitemap|manifest)\.(tsx?|jsx?)$/;
// The assistant's tools (src/lib/asistente) reuse some route handlers in process, e.g. crear_solicitud calls
// POST /api/projects. Those files stay in the aux build too (the main Worker still serves their paths); found by scanning
// the tools for '@/app/…/route' imports so a new tool cannot break the aux build.
function assistantRouteImports(dir = "src/lib/asistente", out = new Set()) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { assistantRouteImports(full, out); continue; }
    if (!/\.tsx?$/.test(name)) continue;
    for (const m of readFileSync(full, "utf8").matchAll(/['"]@\/app\/([^'"]+\/route)(\.tsx?)?['"]/g)) out.add(`${m[1]}${m[2] ?? ".ts"}`);
  }
  return out;
}
const AUX_SHARED = assistantRouteImports();

// The metadata exports of a social image file, as literals: the stub must not import the card helpers (they import next/og).
// Next adds a hash of the FILE to the address of these images (home, /empleos…). A stub never changes, so Facebook and WhatsApp
// would keep the picture they already saved: the stub carries VERSION_DE_IMAGEN, and a new version gives a new address.
const VERSION_FILE = "src/lib/seo/imagen-social.ts";
const imageVersion = existsSync(VERSION_FILE) ? /VERSION_DE_IMAGEN = "([\w-]+)"/.exec(readFileSync(VERSION_FILE, "utf8"))?.[1] : "none";
if (!imageVersion) throw new Error(`${VERSION_FILE}: VERSION_DE_IMAGEN not found.`);
function socialImageStub(source, file) {
  const literals = { OG_TAMANO: "{ width: 1200, height: 630 }", OG_TIPO: '"image/png"' };
  const out = [`// Stub written by scripts/cloudflare/select-worker-routes.mjs (main build): the Pro Worker draws this image.`, `// Image version: ${imageVersion}`];
  if (/generateImageMetadata/.test(source)) throw new Error(`${file}: generateImageMetadata is not supported by the stub.`);
  for (const name of ["size", "contentType", "alt", "revalidate"]) {
    const m = source.match(new RegExp(`export const ${name}\\s*=\\s*([^;]+);`));
    if (!m) continue;
    const value = m[1].trim();
    if (literals[value]) out.push(`export const ${name} = ${literals[value]};`);
    else if (/^(\{[\s\w:,]*\}|"[^"]*"|'[^']*'|\d+)$/.test(value)) out.push(`export const ${name} = ${value};`);
    else throw new Error(`${file}: cannot copy "export const ${name} = ${value}" into the stub; make it a literal.`);
  }
  out.push(`export default function Image() { return new Response(null, { status: 404 }); }`, "");
  return out.join("\n");
}

const removed = [];
const stubbed = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(APP, full).split("\\").join("/");
    if (statSync(full).isDirectory()) {
      const pro = PRO.some((re) => re.test(rel + "/"));
      const aux = AUX_DIRS.some((re) => re.test(rel + "/"));
      if ((mode === "main" && (pro || aux)) || (mode === "pro" && aux) || (mode === "aux" && pro)) {
        rmSync(full, { recursive: true }); removed.push(rel + "/"); continue;
      }
      walk(full);
      continue;
    }
    if (!ROUTE_FILE.test(name)) continue;
    const auxFile = AUX_FILES.some((re) => re.test(rel));
    if (mode === "main" && SOCIAL_IMAGE.test(rel)) { writeFileSync(full, socialImageStub(readFileSync(full, "utf8"), rel)); stubbed.push(rel); }
    if (mode === "main" && auxFile) { rmSync(full); removed.push(rel); }
    // /dashboard/pro is its own panel (components/pro/negocio-panel.tsx, 2026-12-29); its sections are drawn in the browser only.
    if (mode === "pro" && !SOCIAL_IMAGE.test(rel) && !PRO.some((re) => re.test(rel))) { rmSync(full); removed.push(rel); }
    if (mode === "aux" && !auxFile && !AUX_SHARED.has(rel) && !AUX_DIRS.some((re) => re.test(rel))) { rmSync(full); removed.push(rel); }
  }
}
walk(APP);
console.log(`select-worker-routes ${mode}: removed ${removed.length} route entries, stubbed ${stubbed.length} social images${mode === "aux" ? `, kept ${AUX_SHARED.size} shared by the assistant (${[...AUX_SHARED].join(", ")})` : ""}`);
for (const r of [...removed, ...stubbed.map((s) => s + " (stub)")].slice(0, 30)) console.log("  -", r);
if (removed.length + stubbed.length > 30) console.log(`  … and ${removed.length + stubbed.length - 30} more`);
