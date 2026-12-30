import { expect, test } from "playwright/test";
import { apiJson, expectHealthyPage, expectVisibleText, gotoOK, loginAs } from "./helpers";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { canRunSeededRegression, E2E_USERS, ensureRegressionSeed, regressionAdminClient, type RegressionSeedState } from "./seed";

test.describe.configure({ mode: "serial" });

test.describe("@seeded interaction surfaces", () => {
  test.skip(!canRunSeededRegression(), "Set E2E_FIXTURES_READY=1 with the test Supabase secrets to run interaction regression.");

  let seed: RegressionSeedState;

  test.beforeAll(async () => {
    seed = await ensureRegressionSeed();
  });

  test("create project modal opens from client projects without submitting", async ({ page }) => {
    await loginAs(page, E2E_USERS.client.email, E2E_USERS.client.password);
    await gotoOK(page, "/dashboard/profesional?tab=sent_projects");

    const publish = page.getByRole("button", { name: /Publicar solicitud|Post a request|Crear/i }).first();
    await expect(publish).toBeVisible();
    await publish.click();

    // El nombre accesible sigue el título visible del formulario.
    const dialog = page.getByRole("dialog", { name: /Cuéntenos qué necesita|Tell us what you need|Crear (?:una )?solicitud|Create a request/i });
    await expect(dialog).toBeVisible();
    await expectVisibleText(
      dialog,
      // El formulario se simplificó: ahora pregunta qué necesitas, qué hay que
      // hacer y dónde, en lenguaje llano.
      /.Qu. necesita\?|What do you need\?|Cuéntenos qu. hay que hacer|Tell us what needs doing|.D.nde\?|Where\?|T.tulo|Descripci.n|Provincia|Cant.n/i,
    );
    // The first of its steps asks for the service (e7ae5b84, 2026-12-28): it cannot be left without one.
    await expect(dialog.locator('[data-publicar-paso="1"]')).toBeVisible();
    const submit = dialog.getByRole("button", { name: /^(Siguiente|Next)$/ });
    // Sin servicio el botón espera (antes se tocaba y avisaba junto al campo): escribir la frase no alcanza, elegirlo sí.
    await expect(submit).toBeDisabled();
    await dialog.locator("#publicar-frase").fill("Zqx");
    await expect(submit).toBeDisabled();
    const lista = dialog.getByText(/^¿Qué servicio necesita\?$|^What service do you need\?$/);
    await expect(lista).toBeVisible();
    const opcion = dialog.locator("[data-servicio-opcion]").first();
    await opcion.click();
    await expect(submit).toBeEnabled();
    await expect(dialog.locator('[data-publicar-paso="1"]')).toBeVisible();
    await expectHealthyPage(page);
  });

  // Guardar en la ficha profesional: botón propio donde hay sitio, opción del
  // «...» donde no. Devuelve cuando el gesto ya se disparó.
  async function alternarGuardado(page: import("playwright/test").Page) {
    const boton = page.locator("[data-save-button]").filter({ visible: true }).first();
    const opciones = page.getByRole("button", { name: /^(Options|Opciones|More|Más|Más opciones|More options)$/i }).filter({ visible: true }).first();
    // Esperar a que aparezca UNO de los dos antes de decidir: `count()` no
    // espera, y con la ficha todavía cargando daba 0 y la prueba se iba a
    // buscar el «···» del teléfono en computadora (15 s colgada, a veces).
    await expect(boton.or(opciones)).toBeVisible({ timeout: 15_000 });
    if (await boton.count()) {
      const antes = await boton.getAttribute("aria-pressed");
      await boton.click();
      await expect(boton).not.toHaveAttribute("aria-pressed", antes ?? "false");
      return;
    }
    await page.getByRole("button", { name: /^(Options|Opciones|More|Más|Más opciones|More options)$/i }).filter({ visible: true }).first().click();
    await page.getByRole("menuitem", { name: /Save|Saved|Guardar|Guardado/i }).first().click();
  }

  test("favorite actions persist, render and remove for a disposable client", async ({ page }) => {
    // Seguir se retiró del producto en 553536d1: guardar quedó como el único
    // gesto de «lo quiero a mano», y esta prueba lo cubre de punta a punta.
    const admin = regressionAdminClient();
    let account: DisposableAccount | undefined;
    try {
      account = await createDisposableAccount({ prefix: "save-only" });
      await loginAs(page, account.email, account.password);
      await gotoOK(page, `/en/profesionales/${seed.professionalSlug}`);

      // Guardar vive en dos sitios según el ancho: botón propio en la ficha de
      // computadora, y opción del «...» en el teléfono, donde comparte hoja con
      // Compartir y Reportar. La prueba usa el que esté a la vista.
      await alternarGuardado(page);
      await expect.poll(async () => {
        const { count } = await admin.from("saved_professionals").select("id", { count: "exact", head: true })
          .eq("client_id", account!.id).eq("professional_id", seed.professionalId);
        return count ?? 0;
      }).toBe(1);
      // Y no revive el gesto retirado.
      await expect(page.locator("[data-follow-button]")).toHaveCount(0);

      await gotoOK(page, "/en/dashboard/profesional?tab=saved&mode=use");
      await expect(page.getByText(/Redes Bahía/i).first()).toBeVisible();

      await gotoOK(page, `/en/profesionales/${seed.professionalSlug}`);
      await alternarGuardado(page);
      await expect.poll(async () => {
        const { count } = await admin.from("saved_professionals").select("id", { count: "exact", head: true })
          .eq("client_id", account!.id);
        return count ?? 0;
      }).toBe(0);
      await expectHealthyPage(page);
    } finally {
      await cleanupDisposableAccount(account);
    }
  });

  test("empty favorites keep the type filters in English", async ({ page }) => {
    let account: DisposableAccount | undefined;
    try {
      account = await createDisposableAccount({ prefix: "empty-saved" });
      await loginAs(page, account.email, account.password);
      await gotoOK(page, "/en/dashboard/profesional?tab=saved&mode=use");

      // The first tab is «Profiles» when businesses can be saved too (0c34d956).
      for (const label of [/^(?:Professionals|Profiles) ?0?$/i, /^Promotions ?0?$/i, /^Jobs ?0?$/i]) {
        await expect(page.getByRole("button", { name: label }).filter({ visible: true }).first()).toBeVisible();
      }
      await expect(page.getByRole("button", { name: /^All(?: 0)?$/i })).toHaveCount(0);
      await expectHealthyPage(page);
    } finally {
      await cleanupDisposableAccount(account);
    }
  });
});
