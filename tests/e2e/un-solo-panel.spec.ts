import { test, expect, type Page } from "playwright/test";
import { gotoOK, isMobileProject, loginAs, proOpenFromHome } from "./helpers";

// UN SOLO PANEL. El botón para cambiar entre panel cliente y profesional se
// retiró, pero el modo seguía vivo por dentro: un enlace con ?mode=use metía a
// la cuenta profesional en el panel de cliente (nombre personal, cuatro
// opciones), se guardaba en la pestaña y no había cómo volver.
const opcionesDelMenu = (page: Page) =>
  page.locator("aside a, aside button").filter({ visible: true }).count();

test("la cuenta profesional ve su panel aunque el enlace pida el de cliente", async ({ page }, testInfo) => {
  test.skip(isMobileProject(testInfo), "El menú lateral es de computadora; en el teléfono el panel es una lista.");
  await loginAs(page, "e2e.pro@contratacr.test", process.env.E2E_TEST_PASSWORD ?? "");
  await gotoOK(page, "/dashboard/profesional?tab=sent_projects");
  await expect(page.locator("aside").first()).toBeVisible();
  const completo = await opcionesDelMenu(page);
  expect(completo).toBeGreaterThan(5);

  for (const viejo of ["/dashboard/profesional?tab=sent_projects&mode=use", "/dashboard/profesional?tab=saved&mode=use", "/dashboard/cliente?tab=projects"]) {
    await gotoOK(page, viejo);
    await expect(page.locator("aside").first()).toBeVisible();
    await expect.poll(() => opcionesDelMenu(page), { message: viejo }).toBe(completo);
  }
});

// Mi panel es la lista de producción más UNA fila, «Mi negocio» (decisión del dueño, 2026-12-12): ni
// «Citas» ni los grupos del negocio van en la lista; todo eso está en esa pantalla, y «←» vuelve paso a paso.
test("Mi panel: la lista de producción y una sola fila «Mi negocio»", async ({ page }, testInfo) => {
  await loginAs(page, "e2e.pro@contratacr.test", process.env.E2E_TEST_PASSWORD ?? "");
  const telefono = isMobileProject(testInfo);
  // La fila depende de la respuesta de acceso a Pro (sin Pro, como en producción, nunca llega): se espera antes de leer.
  const acceso = page.waitForResponse((r) => r.url().includes("/api/pro/access"), { timeout: 45_000 }).catch(() => null);
  await gotoOK(page, telefono ? "/dashboard/profesional?tab=home" : "/dashboard/profesional?tab=sent_projects");
  if ((await acceso)?.ok()) await expect(page.getByTestId("panel-tab-pro_tools").filter({ visible: true })).toHaveCount(1);
  const filas = page.locator('[data-testid^="panel-tab-"]').filter({ visible: true });
  await expect(filas.first()).toBeVisible();
  const ids = await filas.evaluateAll((nodos) => nodos.map((nodo) => nodo.getAttribute("data-testid")!.replace("panel-tab-", "")));
  // Si Pro está apagado (producción) no aparece; si está encendido es una fila, justo después de Herramientas.
  const conPro = ids.includes("pro_tools");
  expect(ids.filter((id) => id.startsWith("pro_") && id !== "pro_tools")).toEqual([]);
  if (conPro) expect(ids[ids.indexOf("tools") + 1]).toBe("pro_tools");
  await expect(page.locator("[data-panel-pro-groups], [data-pro-side-nav], [data-pro-hub-group]").filter({ visible: true })).toHaveCount(0);
  if (!conPro) return;
  await page.getByTestId("panel-tab-pro_tools").filter({ visible: true }).click();
  await expect(page).toHaveURL(/tab=pro_tools$/);
  // Es otro panel (2026-12-29): sin el menú ni la tarjeta de Mi panel.
  await expect(page.locator("[data-negocio-panel]")).toBeVisible();
  await expect(page.locator('[data-testid^="panel-tab-"], [data-dashboard-identity-card]')).toHaveCount(0);
  await proOpenFromHome(page, "Citas");
  await expect(page).toHaveURL(/tab=pro_agenda/);
  await expect(page.locator("[data-appointment-preferences]").first()).toBeVisible();
  const volver = page.locator('[data-native-back="dashboard-section"], [data-ccr-section-back]').filter({ visible: true }).first();
  for (const destino of telefono ? [/tab=pro_tools&grupo=sales$/, /tab=pro_tools$/, /\/dashboard\/profesional/] : [/tab=pro_tools$/]) {
    await volver.click();
    await expect(page).toHaveURL(destino);
  }
});

test("«Mis proyectos» del tablero de Proyectos no pide el panel de cliente", async ({ page }) => {
  await loginAs(page, "e2e.pro@contratacr.test", process.env.E2E_TEST_PASSWORD ?? "");
  await gotoOK(page, "/solicitudes");
  const enlace = page.getByRole("link", { name: /Mis solicitudes/i }).filter({ visible: true }).first();
  await expect(enlace).toBeVisible();
  expect(await enlace.getAttribute("href")).not.toContain("mode=use");
});

// Sin sesión la barra del teléfono no lleva campana —promete avisos que un
// visitante no tiene— ni, desde el 1-oct-2026, la silueta de cuenta: la barra es
// marca + menú, y «Ingresar» vive dentro del menú (y abajo, en el perfil).
test("sin sesión la barra del teléfono lleva a iniciar sesión desde el menú", async ({ page }, testInfo) => {
  test.skip(!isMobileProject(testInfo), "En computadora la barra ya trae Iniciar sesión y Registrarse.");
  for (const ruta of ["/", "/empleos", "/solicitudes"]) {
    await gotoOK(page, ruta);
    await expect(page.getByRole("link", { name: "Notificaciones" }).filter({ visible: true }), ruta).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Abrir menú" }).filter({ visible: true }), ruta).toHaveCount(1);
  }
  // «Ayuda» is a page opened from another one: its bar has the back arrow instead of the menu.
  await gotoOK(page, "/ayuda");
  await expect(page.locator("[data-ccr-section-back]").filter({ visible: true })).toHaveCount(1);
  await gotoOK(page, "/empleos");
  await page.getByRole("button", { name: "Abrir menú" }).filter({ visible: true }).click();
  const ingresar = page.getByRole("link", { name: "Ingresar", exact: true }).filter({ visible: true });
  await expect(ingresar).toHaveCount(1);
  await expect(ingresar).toHaveAttribute("href", /\/login/);
});
