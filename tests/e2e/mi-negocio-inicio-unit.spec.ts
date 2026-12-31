// «Mi negocio» sin la aplicación (dueño, 2026-12-30): el marco y el inicio reales, con la sesión y las respuestas de mentira.
// Revisa que el logo no se mueva al abrir el menú, que Mensajes y la campana estén arriba, las secciones con sus números y la lista
// «Para hoy».
import { readFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { expect, test, type Page } from "playwright/test";

const MENSAJES = JSON.parse(readFileSync("messages/es.json", "utf8"));
const STUBS: Record<string, string> = {
  "next/navigation": "const p=new URLSearchParams();export const usePathname=()=>'/dashboard/pro';export const useRouter=()=>({push(){},replace(){},prefetch(){}});export const useSearchParams=()=>p;export const useParams=()=>({});",
  "next/dynamic": "import {createElement,useEffect,useState} from 'react';export default function dynamic(cargar,o){return function Aparte(p){const [C,poner]=useState(null);const cuerpo=o.loading&&!String(cargar).includes('NotificationBell');useEffect(()=>{if(!cuerpo)cargar().then((c)=>poner(()=>c));},[]);if (cuerpo) return window.__cuerpo(); return C ? createElement(C, p) : null;};}",
  "next-intl": "export const useLocale=()=>'es';export const useTranslations=(ns)=>{const t=(k)=>k.split('.').reduce((o,p)=>o&&o[p],ns.split('.').reduce((o,p)=>o&&o[p],window.__mensajes))||k;return t;};",
  "@/i18n/navigation": "import {createElement} from 'react';export const Link=({prefetch,...p})=>createElement('a',p);export const useRouter=()=>({push(){},replace(){},prefetch(){}});export const usePathname=()=>'/';",
  "@/hooks/use-auth": "const user={id:'u'};export const useAuth=()=>({user});",
  "@/components/notifications/notification-bell": "import {createElement} from 'react';export const NotificationBell=()=>createElement('button',{'data-campana':'',className:'grid h-10 w-10 place-items-center'},'2');",
  "@/hooks/use-direct-message-unread": "export const useDirectMessageUnread=()=>3;",
  "@/components/site-features": "export const useSiteFeatures=()=>({directorySections:['x']});",
  "./management-shell": "export const openProMenuItem=()=>{};export const ProHubNav=()=>null;",
  "./use-local-pro-access": "export const ProAccessConfirmed={Provider:({children})=>children};",
  "./use-cuenta-del-negocio": "const cuenta={user:{id:'u'},loading:false};export const useCuentaDelNegocio=()=>cuenta;export const NegocioDelMiembro={Provider:({children})=>children};",
  "./pro-welcome": "export const ProWelcome=()=>null;",
};

let guion = "", estilos = "";
test.beforeAll(async () => {
  test.setTimeout(120_000);
  const entrada = `
    import {createRoot} from 'react-dom/client';
    import {NegocioPanel} from '@/components/pro/negocio-panel';
    import {ProTools} from '@/components/pro/simple-workspace';
    // The real home, with its real parts: only the answers of the server are made up.
    window.__cuerpo=()=><ProTools taskCenter/>;
    createRoot(document.getElementById('raiz')).render(<NegocioPanel inicial={{nombre:'Pinturas Herrera',sencillo:false,lugar:null}}><></></NegocioPanel>);`;
  const resultado = await build({
    stdin: { contents: entrada, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
    loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' }, banner: { js: "window.process={env:{}};" }, tsconfig: "tsconfig.json", logLevel: "silent",
    plugins: [{ name: "stubs", setup(b) {
      // Las secciones se cargan aparte en la aplicación y aquí no se dibujan.
      b.onResolve({ filter: /.*/ }, (a) => (a.kind === "dynamic-import" && !(a.path in STUBS) ? { path: a.path, namespace: "vacio" } : undefined));
      b.onLoad({ filter: /.*/, namespace: "vacio" }, () => ({ contents: "export default {}", loader: "js" }));
      b.onResolve({ filter: /.*/ }, (a) => (a.path in STUBS ? { path: a.path, namespace: "stub" } : undefined));
      b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path], loader: "js", resolveDir: process.cwd() }));
    } }],
  });
  guion = resultado.outputFiles[0].text;
  const hoja = path.resolve("src/app/globals.css");
  estilos = (await postcss([tailwind()]).process(readFileSync(hoja, "utf8"), { from: hoja })).css;
});

const manana = new Date(Date.now() + 2 * 86_400_000).toISOString();
const hoyCR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date());
const cita = { id: "c1", client: "Lucía Méndez", service: "Pintar la sala", stage: "scheduled", start: manana, end: manana, clientId: "k1", cancelled: false };
const citaDeHoy = { ...cita, id: "c0", service: "Revisar el techo", start: `${hoyCR}T15:00:00Z`, end: `${hoyCR}T16:00:00Z` };
const solicitud = (n: number) => ({ id: `s${n}`, status: "requested", side: "provider", service: n ? `Trabajo ${n}` : "Pintar el portón", clientName: "Marta Rojas" });
const orden = { workId: "w1", service: "Portón eléctrico", client: "Ana Mora", status: "En taller", ready: false, balanceCents: 4_500_000 };

/** A list in pages of 20, as the server answers it. */
const pagina = (todas: unknown[], url: URL) => { const desde = Number(url.searchParams.get("after") ?? 0); return { items: todas.slice(desde, desde + 20), nextCursor: desde + 20 < todas.length ? desde + 20 : null }; };
type Datos = { espera?: Promise<void>;  hoy?: unknown[]; citas?: unknown[]; solicitudes?: unknown[]; cotizaciones?: unknown[]; seguimientos?: unknown[]; cobros?: object; ordenes?: unknown[]; pasos?: boolean; sugerencias?: unknown[] };
async function abrir(page: Page, datos: Datos = {}) {
  await page.route("https://negocio.local/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/") && datos.espera) await datos.espera;
    if (url.pathname === "/api/pro/agenda") return route.fulfill({ json: { work: (url.searchParams.get("mode") === "day" ? datos.hoy : datos.citas) ?? [] } });
    if (url.pathname === "/api/pro/appointment-requests") return route.fulfill({ json: pagina(datos.solicitudes ?? [], url) });
    if (url.pathname === "/api/pro/lead-followups") return route.fulfill({ json: { fingerprint: "0".repeat(32), asOfDayCR: hoyCR, summary: { open: datos.seguimientos?.length ?? 0, overdue: 0, today: datos.seguimientos?.length ?? 0 }, items: datos.seguimientos ?? [], nextCursor: null } });
    if (url.pathname === "/api/pro/work-tracking") return route.fulfill({ json: { statuses: ["En taller"], orders: datos.ordenes ?? [], pendingCents: 4_500_000, readyCount: 0 } });
    if (url.pathname === "/api/pro/home-guide") return route.fulfill({ json: { scope: "u:u", memory: null, suggestions: datos.sugerencias ?? [], steps: datos.pasos ? [{ key: "business", done: false, missing: "logo" }, { key: "product", done: true, missing: null }] : null } });
    if (url.pathname === "/api/pro/private-estimates") return route.fulfill({ json: { items: datos.cotizaciones ?? [], nextCursor: null } });
    if (url.pathname === "/api/pro/finance-reports") return datos.cobros ? route.fulfill({ json: datos.cobros }) : route.fulfill({ status: 403, json: {} });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: {} });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/e.css"><div id="raiz"></div><script src="/g.js"></script>' });
  });
  await page.route("https://negocio.local/e.css", (route) => route.fulfill({ contentType: "text/css", body: estilos }));
  await page.route("https://negocio.local/g.js", (route) => route.fulfill({ contentType: "text/javascript; charset=utf-8", body: `window.__mensajes=${JSON.stringify(MENSAJES)};${guion}` }));
  await page.route("https://negocio.local/logo-mark-*.png", (route) => route.fulfill({ path: `public${new URL(route.request().url()).pathname}` }));
  await page.goto("https://negocio.local/dashboard/pro?tab=pro_tools");
}

test("al abrir el menú el logo no se mueve y la ✕ queda donde estaba el ☰", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 1024, "En computadora el menú es la columna.");
  await abrir(page);
  const cabecera = page.locator("[data-negocio-cabecera]");
  const logo = (await cabecera.locator("[data-negocio-marca]").boundingBox())!;
  const boton = (await cabecera.locator("[data-negocio-menu]").boundingBox())!;
  await cabecera.locator("[data-negocio-menu]").click();
  const menu = page.locator("[data-negocio-menu-abierto]");
  await page.waitForTimeout(500);
  for (const [antes, despues] of [[logo, (await menu.locator("[data-negocio-marca]").boundingBox())!], [boton, (await menu.locator("[data-negocio-cerrar]").boundingBox())!]] as const)
    for (const lado of ["x", "y", "width", "height"] as const) expect(Math.abs(antes[lado] - despues[lado]), lado).toBeLessThanOrEqual(0.5);
});

test("Mensajes y la campana están arriba, con su número y sin cortar el título", async ({ page }) => {
  await abrir(page);
  const avisos = page.locator("[data-negocio-avisos]").filter({ visible: true });
  await expect(avisos).toHaveCount(1);
  await expect(avisos.locator("[data-nav-messages]")).toHaveAttribute("aria-label", "Mensajes (3)");
  await expect(avisos.locator("[data-campana]")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("con el asistente, el título no se corta ni se parte en teléfonos angostos", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 1024, "La cabecera es del teléfono.");
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 700 });
    await abrir(page, { hoy: [citaDeHoy] });
    await expect(page.locator("[data-asistente-cabecera]")).toBeVisible();
    await expect(page.locator('[data-pro-fila="cita"]')).toBeVisible();
    const titulo = page.locator("[data-negocio-cabecera] [data-panel-section-title]");
    expect(await titulo.evaluate((e) => ({ cortado: e.scrollWidth > e.clientWidth, lineas: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) })), String(width)).toEqual({ cortado: false, lineas: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/inicio-${width}.png` });
  }
});

test("el inicio sin pendientes lo dice y no muestra botones de opciones", async ({ page }) => {
  await abrir(page);
  await expect(page.locator("[data-pro-hoy-vacio]")).toContainText("Hoy no tiene pendientes");
  await expect(page.locator("main [data-pro-start-button], main [data-pro-hub-entry]")).toHaveCount(0);
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/inicio-vacio-${test.info().project.name}.png` });
});

const cotizacion = { kind: "standard", id: "q1", key: "standard:q1", title: "Cocina", client: "Andrés Solano", clientId: null, status: "sent", currency: "CRC", totalCents: 8_500_000, at: manana };
const sinPagos = { count: 0, collectedCents: 0, reversedCents: 0, refundedCents: 0 };
const cobros = { today: hoyCR, from: null, to: null, customers: [{ clientId: "k1", clientName: "Carlos Vega", openCents: 3_200_000, d0_30: 3_200_000, d31_60: 0, d61_90: 0, d90_plus: 0, openInvoices: 1, oldestDays: 12 }], payments: [], paymentTotals: sinPagos, vat: [], vatTotals: { baseCents: 0, taxCents: 0, exoneratedCents: 0 }, paymentsTruncated: false };
const seguimiento = { kind: "manual", id: "11111111-1111-4111-8111-111111111111", dueDate: hoyCR, note: "Llamar por la tarde", status: "open", revision: 1, updatedAt: `${hoyCR}T12:00:00Z`, title: "Remodelar el baño", clientName: "José Vargas" };

test("una sola lista «Para hoy» en orden de urgencia, con un número en cada sección que tiene pendientes", async ({ page }) => {
  await abrir(page, {
    pasos: true, cobros, hoy: [citaDeHoy, { ...citaDeHoy, id: "hecha", stage: "completed" }], citas: [cita], solicitudes: [solicitud(0)], cotizaciones: [cotizacion], seguimientos: [seguimiento], ordenes: [orden],
    sugerencias: [{ kind: "quote_waiting", id: "q1", name: "Andrés Solano", days: 5 }, { kind: "customer_without_contact", id: "k9", name: "Ana Mora", days: null }],
  });
  const filas = page.locator("[data-pro-hoy] [data-pro-fila]");
  await expect(filas).toHaveCount(7);
  // The quote and its suggestion are one row, in the place of the quote; the appointment that is done is not listed.
  expect(await filas.evaluateAll((todas) => todas.map((fila) => fila.getAttribute("data-pro-fila")))).toEqual(["cita", "seguimiento", "solicitud", "sugerencia", "cobro", "orden", "sugerencia"]);
  // Each row says which section it is from.
  await expect(filas.locator("[data-fila-seccion]")).toHaveText(["Citas", "Seguimientos", "Solicitudes", "Cotizaciones", "Cobros", "Órdenes", "Clientes"]);
  await expect(page.locator('[data-pro-suggestion="quote_waiting"]')).toContainText("Cocina");
  await expect(page.locator("[data-pro-hoy]")).not.toContainText("Pintar la sala");
  await expect(page.locator("[data-pro-hoy-vacio], [data-ver-todas]")).toHaveCount(0);
  // Tiles in the order of the approved picture; a number only where something is pending.
  const secciones = page.locator("[data-pro-tile]");
  expect(await secciones.evaluateAll((todas) => todas.map((a) => [a.getAttribute("data-pro-tile"), a.querySelector("[data-pro-tile-badge]")?.textContent ?? ""]))).toEqual([["leads", "1"], ["quotes", "1"], ["agenda", "1"], ["projects", "1"], ["customers", "1"], ["billing", "1"]]);
  const [pasos, cuadricula, lista] = await Promise.all(["[data-pro-steps]", "[data-pro-tiles]", "[data-pro-hoy]"].map(async (parte) => (await page.locator(parte).first().boundingBox())!.y));
  expect(pasos).toBeLessThan(cuadricula);
  expect(cuadricula).toBeLessThan(lista);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/inicio-con-datos-${test.info().project.name}.png`, fullPage: true });
  await page.locator("[data-lead-followup] button").click();
  await expect.poll(() => page.url()).toContain("solicitudManual=");
});

test("el número cuenta todo lo pendiente, hasta 99+, y «Ver todo» abre la lista entera", async ({ page }) => {
  await abrir(page, { solicitudes: Array.from({ length: 27 }, (_, n) => solicitud(n)) });
  const numero = page.locator('[data-pro-tile="leads"] [data-pro-tile-badge]'), filas = page.locator("[data-pro-fila]");
  await expect(numero).toHaveText("27");
  await expect(filas).toHaveCount(8);
  await expect(page.locator("[data-pro-tile-badge]")).toHaveCount(1);
  await page.locator("[data-ver-todas]").click();
  await expect(filas).toHaveCount(27);
  await page.unrouteAll();
  await abrir(page, { solicitudes: Array.from({ length: 130 }, (_, n) => solicitud(n)) });
  await expect(numero).toHaveText("99+");
});

test("la cuadrícula se pinta de una vez y los números llegan sin mover nada", async ({ page }) => {
  let contestar = () => {};
  const espera = new Promise<void>((listo) => { contestar = listo; });
  await abrir(page, { espera, hoy: [citaDeHoy], solicitudes: [solicitud(0)] });
  await expect(page.locator("[data-pro-tile]")).toHaveCount(6);
  await expect(page.locator("[data-pro-tile-badge]")).toHaveCount(0);
  const lugares = () => page.locator("[data-pro-tile], #pro-hoy-titulo, [data-pro-tiles]").evaluateAll((todas) => todas.map((e) => JSON.stringify(e.getBoundingClientRect())));
  const antes = await lugares();
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/inicio-esperando-${test.info().project.name}.png` });
  contestar();
  await expect(page.locator("[data-pro-tile-badge]")).toHaveCount(2);
  await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible();
  expect(await lugares()).toEqual(antes);
});

test("cada sección y cada fila llevan a su pantalla", async ({ page }) => {
  await abrir(page, { cotizaciones: [cotizacion] });
  await page.locator('[data-pro-fila="cotizacion"] button').click();
  await expect.poll(() => page.url()).toContain("tab=pro_estimates");
  await abrir(page);
  await page.locator('[data-pro-tile="agenda"]').click();
  await expect.poll(() => page.url()).toContain("tab=pro_agenda");
});

test("el menú muestra cada grupo con su título y «Volver a ContrataCR» aparte al final", async ({ page }) => {
  await abrir(page);
  if ((page.viewportSize()?.width ?? 0) < 1024) await page.locator("[data-negocio-menu]").click();
  const menu = (page.viewportSize()?.width ?? 0) < 1024 ? page.locator("[data-negocio-menu-abierto]") : page.locator("[data-negocio-lateral]");
  await expect(menu.locator("[data-pro-menu-group] > p")).toHaveText(["Clientes y ventas", "Trabajo", "Finanzas", "Negocio", "Marketing", "Configuración", "Ayuda"]);
  await expect(menu.locator("[data-negocio-salir]")).toContainText("Volver a ContrataCR");
  if (process.env.FOTOS) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.FOTOS}/menu-negocio-${test.info().project.name}.png` });
    await menu.locator("nav").evaluate((nav) => { nav.scrollTop = nav.scrollHeight; });
    await page.screenshot({ path: `${process.env.FOTOS}/menu-negocio-final-${test.info().project.name}.png` });
  }
});
