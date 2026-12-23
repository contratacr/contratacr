import { expect, test } from "playwright/test";
import { gotoOK } from "./helpers";

// Computers: «Categorías», «Explorar» and «Sobre ContrataCR» open when the mouse rests on them. Going from one to the next,
// the menu that was closing also closed the one that had just opened.
test("moving the mouse from one menu to the next leaves the last one open", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1280, "Menus of the computers' bar.");
  await gotoOK(page, "/");
  await page.waitForTimeout(1500);
  const barra = page.locator("header").filter({ visible: true }).first();
  const boton = (nombre: string) => barra.locator("button[aria-expanded]").filter({ hasText: nombre }).first();
  for (const nombre of ["Categorías", "Explorar", "Sobre ContrataCR", "Categorías", "Sobre ContrataCR", "Explorar", "Categorías"]) {
    const caja = (await boton(nombre).boundingBox())!;
    await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2, { steps: 6 });
    await page.waitForTimeout(700);
    await expect(boton(nombre)).toHaveAttribute("aria-expanded", "true");
    await expect(barra.locator('button[aria-expanded="true"]')).toHaveCount(1);
  }
  await page.mouse.move(700, 895, { steps: 10 });
  await expect(barra.locator('button[aria-expanded="true"]')).toHaveCount(0);
});
