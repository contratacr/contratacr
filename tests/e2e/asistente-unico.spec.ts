import { test, expect, type Page } from "playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gotoOK, loginAs, waitForInteractivePage } from "./helpers";

// Asistente único (/api/asistente, docs/asistente/plan.md) contra el sitio de prueba EN VIVO (Workers AI de verdad).
// Correr: PLAYWRIGHT_BASE_URL=https://test.contratacr.com npx playwright test tests/e2e/asistente-unico.spec.ts --project=chromium-mobile --workers=1
// En CI (servidor local, sin Workers AI ni cuentas manuales) se salta con motivo declarado.
// La cuenta cliente.manual se lee del archivo privado en el momento (scripts/seed-cuentas-manuales.mjs); nunca se imprime,
// y en este archivo no hay trazas, videos ni capturas (registrarían lo que se escribe en el formulario de ingreso).
// Si el ingreso falla, el «error-context» de Playwright copia la página con el campo lleno: borre la carpeta de salida.

const BASE = process.env.PLAYWRIGHT_BASE_URL || "";
const LIVE = /^https:\/\/test\.contratacr\.com\/?$/.test(BASE);
const CUENTAS = join(homedir(), "contratacr-archivo", "cuentas-de-prueba.md");

test.use({ trace: "off", video: "off", screenshot: "off" });
test.describe.configure({ mode: "serial" });

test.beforeEach(({}, info) => {
  test.skip(!LIVE, "Solo contra https://test.contratacr.com en vivo (asistente con Workers AI y cuentas manuales).");
  test.skip(info.project.name !== "chromium-mobile", "Una sola pasada, en el teléfono: la hoja del asistente es del teléfono.");
});

function cuentaCliente(): { email: string; password: string } | null {
  if (!existsSync(CUENTAS)) return null;
  const texto = readFileSync(CUENTAS, "utf8");
  const bloque = texto.split(/\n## /).find((parte) => /cliente\.manual@/i.test(parte));
  // Los valores pueden venir entre comillas invertidas (`…`) en el archivo.
  const limpio = (v?: string) => v?.replace(/^`+|`+$/g, "");
  const email = limpio(bloque?.match(/Correo:\s*(\S+@\S+)/)?.[1]);
  const password = limpio(bloque?.match(/Contrase(?:ñ|n)a:\s*(\S+)/)?.[1]);
  return email && password ? { email, password } : null;
}

async function abrirAsistente(page: Page) {
  await gotoOK(page, "/asistente");
  await waitForInteractivePage(page);
  // Conversación nueva: lo que quedó en la sesión de otra corrida no cuenta.
  // El botón solo existe con una conversación empezada; después de tocarlo ya no está.
  await expect(page.locator("[data-assistant-form] textarea")).toBeVisible();
  const nueva = page.locator("[data-assistant-new]");
  if (await nueva.isVisible()) await nueva.click();
  await expect(nueva).toHaveCount(0);
}

async function enviar(page: Page, texto: string) {
  const respuesta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/asistente" && r.request().method() === "POST", { timeout: 60_000 });
  await page.locator("[data-assistant-form] textarea").fill(texto);
  await page.locator("[data-assistant-form] button[type=submit]").click();
  return respuesta;
}

test("visitante: busca un electricista en Heredia, ve resultados y «Ver todos» abre la búsqueda con los filtros puestos", async ({ page }) => {
  await abrirAsistente(page);
  const respuesta = await enviar(page, "Busco un electricista en Heredia");
  expect(respuesta.status()).toBe(200);
  const cuerpo = await respuesta.json() as { replies?: { kind: string; href?: string | null }[] };
  expect(cuerpo.replies?.length ?? 0).toBeGreaterThan(0);
  const hilo = page.locator("[data-assistant-thread]");
  // Resultados: filas con enlace (herramientas), tarjetas de profesionales («Ver perfil») o «Ver N profesionales».
  const resultado = hilo.locator("[data-asistente-items] a").or(hilo.getByRole("button", { name: /Ver perfil|Ver \d+ profesional/ })).first();
  await expect(resultado).toBeVisible({ timeout: 30_000 });
  await expect(hilo).not.toContainText("No pude responder");
  // «Ver todos»: la página de resultados abre con el servicio y la zona ya filtrados.
  const verTodos = hilo.getByRole("button", { name: /Ver todas las opciones|Ver todos|Ver \d+ profesional/ }).last();
  await expect(verTodos).toBeVisible();
  await verTodos.click();
  await page.waitForURL((url) => !url.pathname.startsWith("/asistente"), { timeout: 30_000 });
  await waitForInteractivePage(page);
  const url = decodeURIComponent(page.url()).toLowerCase();
  expect(url, url).toMatch(/electric/);
  expect(url, url).toMatch(/heredia/);
  await expect(page.getByRole("main").getByText(/Electricidad|Electricista/i).first()).toBeVisible();
  await expect(page.getByRole("main").getByText(/Heredia/).first()).toBeVisible();
});

test("visitante: dos turnos («Busco un electricista» y luego «en Heredia») siguen la misma búsqueda", async ({ page }) => {
  await abrirAsistente(page);
  expect((await enviar(page, "Busco un electricista")).status()).toBe(200);
  const segunda = await enviar(page, "en Heredia");
  expect(segunda.status()).toBe(200);
  const cuerpo = await segunda.json() as { replies?: { kind: string; text?: string }[] };
  expect(JSON.stringify(cuerpo.replies)).toMatch(/Heredia/);
  await expect(page.locator("[data-assistant-thread]")).not.toContainText("No pude responder");
});

test.describe("cliente.manual con sesión", () => {
  test.beforeEach(async ({ page }) => {
    const cuenta = cuentaCliente();
    test.skip(!cuenta, "Falta el archivo privado de cuentas de prueba (scripts/seed-cuentas-manuales.mjs).");
    await loginAs(page, cuenta!.email, cuenta!.password, { adminMfa: false });
  });

  test("publicar una solicitud: el asistente da el botón del formulario y no arma ninguna tarjeta", async ({ page }) => {
    await abrirAsistente(page);
    const respuesta = await enviar(page, "Quiero publicar una solicitud: ocupo un fontanero en Heredia para arreglar una fuga debajo del fregadero de la cocina");
    expect(respuesta.status()).toBe(200);
    const replies = ((await respuesta.json()) as { replies?: { kind: string; href?: string }[] }).replies ?? [];
    expect(replies.map((r) => r.kind)).not.toContain("confirm");
    expect(replies.at(-1)?.href).toBe("/publicar-solicitud");
    await expect(page.locator("[data-asistente-confirm]")).toHaveCount(0);
  });
});
