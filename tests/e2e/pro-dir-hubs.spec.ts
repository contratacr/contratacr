import { PHONE_DIRECTORY_HEADER } from "@/lib/directory/phone-header";
import { test, expect } from "playwright/test";
import { expectNoHorizontalOverflow, gotoOK, isMobileProject, waitForInteractivePage } from "./helpers";

// IA 2026-11-21 (owner decision): "Lugares" hub, "Para negocios y profesionales" page and the Categorias menu.
// Owner of those two pages in verify-app-surface-ownership.mjs. Needs the directory ON (DIR_ENABLED): without it the
// hubs answer 404 and the navbar keeps the classic "Explorar" menu (covered by public-smoke).
// Owner 2026-12-07: every directory section that is on is a category of /servicios whether or not it has places yet, so
// nothing is seeded here: the local stack has no OSM data and the place categories must still be offered.

for (const language of ["es", "en"] as const) {
  const prefix = language === "en" ? "/en" : "";

  test(`/lugares no longer exists: the old address goes to Servicios [${language}]`, async ({ page }) => {
    await page.goto(`${prefix}/lugares`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(new RegExp(`${prefix}/servicios$`));
    await expect(page.locator("[data-places-hub-group]")).toHaveCount(0);
  });

  test(`/negocios-y-profesionales no longer exists: old links go to the professional registration [${language}]`, async ({ page }) => {
    await page.goto(`${prefix}/negocios-y-profesionales`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(new RegExp(`${prefix}/registro/profesional$`));
  });
}

// Phones (owner 2026-12-07): /servicios is production's list of group rows (icon, name, chevron), never photo tiles.
test("phone /servicios: group rows like production; Comida y bebida opens its places even without listings", async ({ page }, testInfo) => {
  test.skip(!isMobileProject(testInfo), "Phone layout only");
  await gotoOK(page, "/servicios");
  await waitForInteractivePage(page);
  await expect(page.locator("[data-services-tiles], [data-group-service-tiles], [data-place-tiles]")).toHaveCount(0);
  await expect(async () => {
    await page.getByTestId("services-mobile-group-option").filter({ hasText: /Comida y bebida/ }).first().click({ timeout: 5_000 });
    await expect(page.locator('[data-group-service-rows] a[href$="/restaurantes"]')).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 40_000 });
  for (const s of ["cafes", "supermercados", "pulperias", "mercados-y-carnicerias"]) await expect(page.locator(`[data-group-service-rows] a[href$="/${s}"]`)).toBeVisible();
  // Group tree (2026-12-09): Comida y bebida also holds trades (cakes and meals to order), so its professional search exists.
  await expect(page.getByRole("link", { name: /Ver todo en Comida y bebida/ })).toHaveAttribute("href", /grupo=comer/);
});

test("desktop navbar: Categorías opens the service categories; the directory sections are categories inside it", async ({ page }, testInfo) => {
  test.skip(isMobileProject(testInfo), "Desktop navigation only");
  await page.setViewportSize({ width: 1366, height: 900 });
  await gotoOK(page, "/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: /^Lugares$/ })).toHaveCount(0);
  await expect(header.locator("[data-nav-business]")).toHaveCount(0);
  // Services first (owner 2026-12-02): one categories page at /servicios; the directory sections are categories in it.
  // 2026-12-11 (testing-notes «Computadora igual que el teléfono: filtros y nombres» and «Categorías ▾»): the header says
  // «Categorías» (no «Servicios» link any more) and opens the mega-menu, whose «Ver todas las categorías» goes to /servicios.
  await expect(header.getByRole("link", { name: /^Servicios$/ })).toHaveCount(0);
  const trigger = header.locator("button[data-nav-categorias]").filter({ visible: true });
  await expect(trigger).toHaveText(/^Categorías/);
  const all = page.locator("[data-mega-menu] [data-mega-all]");
  // Before hydration a click does nothing: repeated until the menu shows (a click right after a hover keeps it open).
  await expect(async () => {
    if (!(await all.isVisible())) await trigger.click();
    await expect(all).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(all).toHaveAttribute("href", "/servicios");
  await all.click();
  await expect(page).toHaveURL(/\/servicios$/);
  await expect(page.getByTestId("services-mega-menu")).toHaveCount(0);
  await expect(page.getByTestId("services-group-option").first()).toBeVisible();
  await expect(page.locator("[data-categorias-tabs]")).toHaveCount(0);
  await expect(page.locator("[data-place-tiles]")).toHaveCount(0);
  // Place groups come after the service trades, as categories that open their own pages (/restaurantes, /farmacias...).
  const grupos = await page.getByTestId("services-group-option").filter({ visible: true }).evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
  const primerLugar = grupos.findIndex((t) => /Comida y bebida|Food and drink/.test(t));
  expect(primerLugar, `grupos: ${JSON.stringify(grupos)}`).toBeGreaterThan(0);
  // The group buttons paint with the server HTML before React attaches their handlers; a click in that window is a no-op,
  // so the click is repeated until the group's places show (same assertion, no weaker).
  await expect(async () => {
    await page.getByTestId("services-group-option").filter({ hasText: /Comida y bebida|Food and drink/ }).filter({ visible: true }).first().click({ timeout: 5_000 });
    await expect(page.locator('a[href$="/restaurantes"], a[href$="/cafes"], a[href$="/supermercados"], a[href$="/pulperias"], a[href$="/mercados-y-carnicerias"]').filter({ visible: true }).first()).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 40_000 });
  // No separate directory entries in the Explorar menu.
  await header.getByRole("button", { name: /^Explorar$/ }).click();
  await expect(header.locator("[data-explore-negocios]")).toHaveCount(0);
  await expect(header.getByRole("link", { name: /Negocios y lugares/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("Categorías ▾ mega-menu (desktop): every group of the tree, categories with icons, hover intent, keyboard, no row under the header", async ({ page }, testInfo) => {
  test.skip(isMobileProject(testInfo), "Desktop header");
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoOK(page, "/restaurantes");
  // Owner 2026-12-11: no row of group menus (or quick links) under the header on computers.
  await expect(page.locator("[data-group-menus]")).toHaveCount(0);
  await expect(page.locator("[data-quick-nav]").filter({ visible: true })).toHaveCount(0);
  const header = page.getByTestId("landing-navbar").filter({ visible: true });
  const trigger = header.locator("button[data-nav-categorias]");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  // Hover opens after the intent delay; leaving closes it. A hover before hydration does nothing, so it is repeated
  // (moving away first, or the pointer never re-enters).
  await expect(async () => {
    await page.mouse.move(640, 880);
    await trigger.hover();
    await expect(page.locator("[data-mega-menu]")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const menu = page.locator("[data-mega-menu]");
  await expect(menu.locator("[data-mega-group]").first()).toBeVisible();
  expect(await menu.locator("[data-mega-group]").count()).toBeGreaterThan(10);
  await menu.locator('[data-mega-group="comer"]').hover();
  await expect(menu.locator('a[href="/restaurantes"]')).toBeVisible();
  await expect(menu.locator("[data-mega-all]")).toHaveAttribute("href", "/servicios");
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  await page.mouse.move(640, 880);
  await expect(menu).toHaveCount(0);
  // Keyboard: Enter opens and focuses the first group, Escape closes and returns focus to the trigger.
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(menu.locator("[data-mega-group]").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test("quick links row on phones: none with the production navbar; with PHONE_DIRECTORY_HEADER Profesionales, Restaurantes, Gasolineras, Farmacias and Más", async ({ page }, testInfo) => {
  test.skip(!isMobileProject(testInfo), "Mobile only");
  await gotoOK(page, "/");
  const row = page.locator("[data-quick-nav]").filter({ visible: true });
  // 89804ad79 (owner 2026-11-26): phones show the production navbar; the quick links row comes back only with PHONE_DIRECTORY_HEADER.
  if (!PHONE_DIRECTORY_HEADER) {
    await expect(row).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    return;
  }
  await expect(row).toHaveCount(1);
  const keys = await row.locator("[data-quick-nav-link]").evaluateAll((links) => links.map((l) => l.getAttribute("data-quick-nav-link")));
  expect(keys).toEqual(["pros", "restaurantes", "gasolineras", "farmacias", "more"]);
  await expectNoHorizontalOverflow(page);
});

test("footer: cookie and privacy settings is a discreet link in the legal row", async ({ page }) => {
  await gotoOK(page, "/");
  const footer = page.locator("footer.ccr-app-footer");
  const privacy = footer.getByRole("link", { name: /^Política de Privacidad$/ });
  const settings = footer.locator("[data-advertising-preferences]");
  await settings.scrollIntoViewIfNeeded();
  await expect(settings).toHaveText(/Configurar cookies y privacidad/);
  expect(await settings.evaluate((el) => getComputedStyle(el).fontSize)).toBe(await privacy.evaluate((el) => getComputedStyle(el).fontSize));
  expect(await settings.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
  await expectNoHorizontalOverflow(page);
});

test("mobile drawer: same entries as the computer Explorar menu, in the same order, with no directory entries", async ({ page }, testInfo) => {
  test.skip(!isMobileProject(testInfo), "Mobile navigation only");
  await gotoOK(page, "/");
  await waitForInteractivePage(page);
  await page.getByRole("button", { name: /Abrir men[uú]|Open menu|Mi cuenta y men[uú]|My account and menu/i }).filter({ visible: true }).first().click();
  const drawer = page.getByRole("dialog", { name: /Men[uú]|Menu/i });
  // 2026-12-11 (testing-notes «Menú: Categorías primero»): «Buscar servicios» left the menu (the search is in the header)
  // and «Categorías» (/servicios) is the first row: Categorías, Empleos, Promociones, Solicitudes, Herramientas.
  await expect(drawer.getByRole("link", { name: /^Categorías$|^Categories$/ })).toBeVisible();
  await expect(drawer.getByRole("button", { name: /^Buscar servicios$|^Find services$/ })).toHaveCount(0);
  const orden = await drawer.locator("a, button").evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
  const posicion = (re: RegExp) => orden.findIndex((t) => re.test(t));
  const entradas = [/^Categorías$|^Categories$/, /^Empleos$|^Jobs$/, /^Promociones$|^Promotions$/, /^Solicitudes$|^Requests$/, /^Herramientas$|^Tools$/].map(posicion);
  expect(entradas.every((n) => n >= 0), `entradas del menu: ${JSON.stringify(orden)}`).toBe(true);
  expect([...entradas].sort((a, b) => a - b)).toEqual(entradas);
  await expect(drawer.getByRole("link", { name: /Negocios y lugares|Businesses and places/ })).toHaveCount(0);
  // 2026-12-11: the categories row is named «Categorías» (was «Servicios»); it still opens /servicios.
  await expect(drawer.getByRole("link", { name: /^Categorías$|^Categories$/ })).toHaveAttribute("href", /\/servicios$/);
  await expect(drawer.getByRole("link", { name: /^Servicios$|^Services$/ })).toHaveCount(0);
  await expect(drawer.getByRole("link", { name: /Para negocios y profesionales|For businesses and professionals/ })).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: /^Lugares$|^Places$/ })).toHaveCount(0);
});
