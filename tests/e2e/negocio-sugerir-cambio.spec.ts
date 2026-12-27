import { expect, test } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";
import { dirDb, hideSeededPlaces, label, seedPlace } from "./pro-dir-fixture";
import { canRunSeededRegression } from "./seed";

/** On a phone, «Sugerir un cambio» and «Reportar» of the «…» menu bring their form into view: it opened far below and the
 *  page stayed at the top, as if nothing had happened (27-dic-2026). */
test.afterEach(() => hideSeededPlaces());

for (const [opcion, campo] of [["Sugerir un cambio", "¿Qué hay que cambiar?"], ["Reportar", "Motivo"]] as const) {
  test(`${opcion}: the form is on screen`, async ({ page, isMobile }) => {
    test.skip(!isMobile, "Phone menu.");
    test.skip(!canRunSeededRegression(), "Seeds its own business.");
    const slug = `e2e-sugerir-${label()}`;
    await seedPlace(dirDb(), { slug, vertical: "restaurant", name: "Soda Sugerencias", adminArea1: "Cartago", adminArea2: "La Unión" });
    await gotoOK(page, `/negocios/${slug}`);
    await waitForInteractivePage(page);
    // A full listing is much longer than the seeded one.
    await page.addStyleTag({ content: "#reportar{margin-top:2000px}" });
    await page.locator("[data-ccr-section-menu]").filter({ visible: true }).first().click();
    await page.getByRole("menuitem", { name: opcion, exact: true }).click();
    await expect(page.getByLabel(campo)).toBeInViewport();
    await page.waitForTimeout(800);
    await expect(page.getByLabel(campo)).toBeInViewport();
  });
}
