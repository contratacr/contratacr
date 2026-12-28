import { expect, test, type Page } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, regressionAdminClient } from "./seed";

// From the last step the entries of the form leave the history and then the page moves to what was published. That move was
// asked inside `popstate` and Next lost it when it was a push («Enviar propuesta», 2026-12-25): the form stayed on screen.
let pro: DisposableAccount;
test.skip(!canRunSeededRegression(), "Requires the isolated regression database.");
test.beforeAll(async () => { pro = await createDisposableAccount({ prefix: "pasos-pro", professional: true, publicDiscoverable: true }); });
test.afterAll(async () => {
  if (!pro) return;
  await regressionAdminClient().from("job_posts").delete().eq("employer_id", pro.professionalId!);
  await regressionAdminClient().from("professional_offers").delete().eq("professional_id", pro.professionalId!);
  await cleanupDisposableAccount(pro);
});
const siguiente = (page: Page) => page.locator("[data-pasos-siguiente]").click();

test("publicar un empleo paso a paso lleva a su ficha, y atrás no reabre el formulario", async ({ page }) => {
  test.setTimeout(150_000);
  await loginAs(page, pro.email, pro.password);
  await gotoOK(page, "/empleos");
  await gotoOK(page, "/empleos/publicar");
  await waitForInteractivePage(page);
  const titulo = `Ayudante por pasos ${Date.now()}`;
  await page.locator('input[name="title"]').fill(titulo);
  await page.locator("text=/Ej\\.: fontanería/").first().click();
  await page.getByPlaceholder(/Buscar servicio/).fill("Desarrollo web");
  await page.getByRole("button", { name: /^Desarrollo web$/ }).first().click();
  for (let i = 0; i < 9 && !(await page.locator("[data-pasos-publicar]").isVisible()); i++) {
    const descripcion = page.locator('textarea[name="description"]');
    if (await descripcion.isVisible()) await descripcion.fill("Ayudar en instalaciones de lunes a viernes, con almuerzo incluido.");
    const remoto = page.getByText(/^Remoto$/).filter({ visible: true });
    if (await remoto.count()) await remoto.first().click();
    await siguiente(page);
    await page.waitForTimeout(400);
  }
  await page.locator("[data-pasos-publicar]").click();
  await expect(page).toHaveURL(/\/empleos\/ayudante-por-pasos-/, { timeout: 45_000 });
  await expect(page.locator("body")).toContainText(titulo);
  await expect(page.locator("[data-form-pasos]")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/empleos$/);
});

test("editar una promoción desde su resumen lleva a su ficha", async ({ page }) => {
  test.setTimeout(150_000);
  const manana = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const { data } = await regressionAdminClient().from("professional_offers").insert({ professional_id: pro.professionalId!, title: "Promoción por pasos", description: "Incluye materiales y garantía.", offer_type: "service_offer", service_label: "Plomería", service_category_id: "plomeria", price_now: 15000, price_before: 20000, currency: "CRC", valid_until: manana, status: "published", image_urls: ["https://assets.contratacr.com/prueba.jpg"] }).select("id").single().throwOnError();
  await loginAs(page, pro.email, pro.password);
  await gotoOK(page, "/promociones");
  await gotoOK(page, `/promociones/${data!.id}/editar`);
  await waitForInteractivePage(page);
  await expect(page.locator("[data-pasos-resumen]")).toBeVisible();
  await page.locator("[data-pasos-resumen]").getByRole("button", { name: /Editar/ }).first().click();
  await page.locator('input[name="title"]').fill("Promoción por pasos editada");
  await siguiente(page);
  for (let i = 0; i < 9 && !(await page.locator("[data-pasos-publicar]").isVisible()); i++) { await siguiente(page); await page.waitForTimeout(400); }
  await page.locator("[data-pasos-publicar]").click();
  await expect(page).toHaveURL(/\/promociones\/promocion-por-pasos-editada-[0-9a-f]{8}(?:\?.*)?$/, { timeout: 45_000 });
  await expect(page.locator("body")).toContainText("Promoción por pasos editada");
});

// The WhatsApp is at the end of a long summary: without it «Publicar empleo» did nothing in sight (iPhone simulator, 2026-12-27).
test("si falta el WhatsApp, publicar lleva a ese campo", async ({ page }) => {
  test.setTimeout(120_000);
  const cliente = await createDisposableAccount({ prefix: "pasos-cli" });
  try {
    await loginAs(page, cliente.email, cliente.password);
    await gotoOK(page, "/empleos/publicar");
    await waitForInteractivePage(page);
    const aviso = page.locator("[data-empleo-cliente-revision]");
    await expect(aviso).toBeVisible();
    await page.locator('input[name="title"]').fill("Ayudante sin WhatsApp");
    await page.locator("text=/Ej\\.: fontanería/").first().click();
    await page.getByPlaceholder(/Buscar servicio/).fill("Desarrollo web");
    await page.getByRole("button", { name: /^Desarrollo web$/ }).first().click();
    for (let i = 0; i < 9 && !(await page.locator("[data-pasos-publicar]").isVisible()); i++) {
      if (i > 0) await expect(aviso).toHaveCount(0);
      const descripcion = page.locator('textarea[name="description"]');
      if (await descripcion.isVisible()) await descripcion.fill("Ayudar en instalaciones de lunes a viernes, con almuerzo incluido.");
      const remoto = page.getByText(/^Remoto$/).filter({ visible: true });
      if (await remoto.count()) await remoto.first().click();
      await siguiente(page);
      await page.waitForTimeout(400);
    }
    await page.locator("[data-pasos-publicar]").click();
    const error = page.locator("[data-campo-con-error]").filter({ visible: true }).first();
    await expect(error).toHaveText(/WhatsApp/);
    await expect(error).toBeInViewport();
    await page.locator('input[type="tel"]').filter({ visible: true }).fill("88887777");
    await expect(page.locator("[data-campo-con-error]").filter({ visible: true })).toHaveCount(0);
    await expect(page).toHaveURL(/\/empleos\/publicar/);
  } finally { await cleanupDisposableAccount(cliente); }
});

// Someone who offers no services published a job, was told to look in «Mis empleos», and Mi panel had no such row (2026-12-27).
test("quien no ofrece servicios encuentra Mis empleos en Mi panel, y atrás vuelve al panel", async ({ page }) => {
  test.setTimeout(90_000);
  const cliente = await createDisposableAccount({ prefix: "panel-empleos" });
  try {
    await loginAs(page, cliente.email, cliente.password);
    await gotoOK(page, "/dashboard/profesional");
    await waitForInteractivePage(page);
    const fila = page.getByTestId("panel-tab-jobs").filter({ visible: true });
    await expect(fila).toHaveText("Mis empleos");
    await fila.click();
    await expect(page).toHaveURL(/\/empleos\/mis-empleos/);
    await expect(page.getByText("Todavía no ha publicado empleos")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard\/profesional/);
    await expect(fila).toBeVisible();
  } finally { await cleanupDisposableAccount(cliente); }
});
