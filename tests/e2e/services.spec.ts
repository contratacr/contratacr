import { expect, test, type Page } from "playwright/test";
import { expectHealthyPage, gotoOK, isMobileProject, waitForInteractivePage } from "./helpers";

function servicesSearch(page: Page, mobile: boolean) {
  return page
    .getByTestId(mobile ? "services-page-mobile-search" : "services-page-search")
    .locator("input");
}

test.describe("@smoke services catalog", () => {
  test("service search finds a known service without leaving the page", async ({ page }, testInfo) => {
    await gotoOK(page, "/servicios");
    await waitForInteractivePage(page);

    const search = servicesSearch(page, isMobileProject(testInfo));
    await search.fill("Plomer");
    const result = page.locator("main").getByRole("link", { name: /Fontaner[ií]a/i }).filter({ visible: true }).first();
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute("href", /\/profesionales\/plomeria/);

    await search.fill("");
    await expect(search).toHaveValue("");
    await expect(page).toHaveURL(/\/servicios\/?\??$/);
    await expect(page.locator("body")).not.toContainText(/servicesPage\./i);
    await expectHealthyPage(page);
  });

  test("unknown service shows one consistent suggestion CTA", async ({ page }, testInfo) => {
    await gotoOK(page, "/servicios");
    await waitForInteractivePage(page);

    const search = servicesSearch(page, isMobileProject(testInfo));
    await search.fill(`Servicio inexistente ${Date.now()}`);

    await expect(page.locator("main").getByText("¿No ve su categoría?", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator("main").getByText("Cuéntenos cuál falta. La revisamos antes de agregarla.", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Sugerir categoría|Suggest a category)$/ }).first()).toBeVisible();
  });

  // Many suggestions were of something that already existed (owner 2026-12-26).
  test("a suggestion shows the categories that look like it before it is sent", async ({ page }, testInfo) => {
    let sent = 0;
    await page.route("**/api/categories/suggest", (route) => { sent++; return route.fulfill({ json: { ok: true } }); });
    await gotoOK(page, "/servicios");
    await waitForInteractivePage(page);
    await servicesSearch(page, isMobileProject(testInfo)).fill("zzqqx");
    const open = page.getByRole("button", { name: "Sugerir categoría", exact: true }).filter({ visible: true });
    await expect(open).toHaveCount(1);
    await open.click();
    const name = page.getByRole("textbox", { name: "Nombre de la categoría", exact: true }).filter({ visible: true });
    await expect(name).toHaveValue("zzqqx");
    const similar = page.locator("[data-suggestion-similar]").filter({ visible: true });
    await expect(similar).toHaveCount(0);
    await name.fill("electrisista");
    await expect(similar.getByRole("link", { name: "Electricidad", exact: true })).toHaveAttribute("href", /\/electricidad$/);
    expect(sent).toBe(0);
    await page.getByRole("button", { name: "Enviar", exact: true }).filter({ visible: true }).click();
    await expect(page.getByText("Gracias. Recibimos su sugerencia y la vamos a revisar.")).toBeVisible();
    expect(sent).toBe(1);
    await expect(page.locator("body")).not.toContainText(/servicesPage\./i);
    await expectHealthyPage(page);
  });

  test("ungrouped approved services are not exposed as Otras categorías", async ({ page }) => {
    await page.route("**/api/categories/approved", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          categories: [
            {
              id: "servicio_especial_e2e",
              label: "Servicio especial E2E",
              labelEn: "E2E special service",
              isHidden: false,
              esSalud: false,
              supportsVideoconsulta: false,
            },
          ],
          categoryFlags: [],
          groups: [],
        }),
      });
    });

    await gotoOK(page, "/servicios");
    await waitForInteractivePage(page);

    const groupOptions = page.getByTestId("services-group-option");
    await expect(groupOptions.filter({ hasText: /Otras categor/i })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Servicio especial E2E/i })).toHaveCount(0);
    await expectHealthyPage(page);
  });

  test("Shopping (Moda with the directory off) and travel use distinct group icons", async ({ page }, testInfo) => {
    await gotoOK(page, "/servicios");
    await waitForInteractivePage(page);

    const groups = page.getByTestId(isMobileProject(testInfo) ? "services-mobile-group-option" : "services-group-option");
    if (isMobileProject(testInfo)) {
      await expect(groups.filter({ hasText: /Moda|Compras/i }).first()).toBeVisible();
      await expect(groups.filter({ hasText: /Turismo|Hoteles y viajes/i }).first()).toBeVisible();
      await expectHealthyPage(page);
      return;
    }
    const fashionIcon = await groups.filter({ hasText: /Moda|Compras/i }).locator("svg").first().evaluate((svg) => svg.innerHTML);
    const tourismIcon = await groups.filter({ hasText: /Turismo|Hoteles y viajes/i }).locator("svg").first().evaluate((svg) => svg.innerHTML);

    expect(fashionIcon).not.toBe(tourismIcon);
    await expectHealthyPage(page);
  });

  test("selected service groups do not create a large empty gap before the service list", async ({ page }, testInfo) => {
    await gotoOK(page, "/servicios");
    await waitForInteractivePage(page);

    const mobile = isMobileProject(testInfo);
    const target = page
      .getByTestId(mobile ? "services-mobile-group-option" : "services-group-option")
      .filter({ hasText: /Eventos|Seguridad|Technology|Events/i })
      .first();
    await target.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: "auto" }));
    if (mobile) {
      await target.click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(10);
      const title = page.getByRole("heading", { name: /Eventos|Seguridad|Technology|Events/i }).first();
      // 2026-12-11: no «Todos los servicios de X» row; the whole group is the «Ver todo» link on the bar.
      await expect(page.locator("[data-group-see-all]")).toBeVisible();
      const firstService = page.locator("[data-group-service-rows] a").first();
      await expect(title).toBeVisible();
      await expect(firstService).toBeVisible();

      const headerBox = await page.locator("main header").first().boundingBox();
      const serviceBox = await firstService.boundingBox();
      expect(headerBox, "Mobile services header should have a bounding box").not.toBeNull();
      expect(serviceBox, "First mobile service should have a bounding box").not.toBeNull();
      expect(serviceBox!.y - (headerBox!.y + headerBox!.height), "The mobile service list should begin directly below its header.").toBeLessThan(40);
    } else {
      const groupBox = await target.boundingBox();
      await target.click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(10);
      const title = page.getByRole("heading", { name: /Eventos|Seguridad|Technology|Events/i }).last();
      await expect(title).toBeVisible();
      const titleBox = await title.boundingBox();

      expect(groupBox, "Selected group should have a bounding box").not.toBeNull();
      expect(titleBox, "Selected group title should have a bounding box").not.toBeNull();
      expect(
        titleBox!.y - (groupBox!.y + groupBox!.height),
        "The service list should start close to the selected group.",
      ).toBeLessThan(180);
    }
    await expectHealthyPage(page);
  });
});
