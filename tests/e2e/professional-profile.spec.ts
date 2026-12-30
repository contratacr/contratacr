import { expect, test } from "playwright/test";
import { expectNoHorizontalOverflow, firstProfessionalHref, gotoOK, loginAs, nombreEnLaFicha, seccionesDelPerfil, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, ensureRegressionSeed, regressionAdminClient, E2E_USERS, type RegressionSeedState } from "./seed";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";

test.describe("@seeded professional profile", () => {
  let seed: RegressionSeedState | null = null;

  test.beforeAll(async () => {
    if (canRunSeededRegression()) seed = await ensureRegressionSeed();
  });

  test("first search result opens a complete public profile", async ({ page }) => {
    const href = await firstProfessionalHref(page);
    expect(href, "The verified production mirror must expose at least one professional").toBeTruthy();

    await gotoOK(page, href!);
    // Desde el 4-oct-2026 la barra muestra la dirección corta (contratacr.com/nombre).
    await expect(page).toHaveURL(/\/profesionales\/|\/[a-z0-9-]+$/);
    await expect(page.getByTestId("professional-profile-name").filter({ visible: true })).toBeVisible();
    await expect(page.locator("main").getByRole("heading", { name: /^(Servicios ofrecidos|Servicios|Reseñas.*|Casos de éxito)$/i }).filter({ visible: true }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("professional share image is generated as a PNG", async ({ page, request }) => {
    test.setTimeout(45_000);
    const href = await firstProfessionalHref(page);
    expect(href, "The verified production mirror must expose at least one professional").toBeTruthy();

    const profileUrl = new URL(href!, page.url());
    profileUrl.pathname = `${profileUrl.pathname.replace(/\/$/, "")}/opengraph-image`;
    profileUrl.search = `e2e=${Date.now()}`;
    const response = await request.get(profileUrl.toString(), { timeout: 30_000 });

    expect(response.status()).toBe(200);
    // Despite the name, the shared cards are drawn as JPEG so WhatsApp keeps them light (src/lib/seo/tarjeta.tsx).
    expect(response.headers()["content-type"]).toMatch(/^image\/(png|jpeg)/);
    expect((await response.body()).byteLength).toBeGreaterThan(10_000);
  });

  test("long professional names remain readable on responsive profile headers", async ({ page }) => {
    const href = await firstProfessionalHref(page);
    expect(href).toBeTruthy();
    await gotoOK(page, href!);
    const name = await nombreEnLaFicha(page);
    await expect(name).toHaveCount(1);
    await expect(name).toBeVisible();

    if ((page.viewportSize()?.width ?? 1280) < 640) {
      await name.evaluate((element) => {
        element.textContent = "Constructora de Costa Rica instalación de proyectos especializados";
      });
      const layout = await name.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          fontSize: Number.parseFloat(style.fontSize),
          lineHeight: Number.parseFloat(style.lineHeight),
          height: element.getBoundingClientRect().height,
        };
      });
      // 26 px over the cover (owner 2026-12-10), 22 px without it (PROFILE_NAME_PHONE): bigger than before, never cut.
      expect(layout.fontSize).toBe(await page.locator("[data-cover-hero]").filter({ visible: true }).count() ? 26 : 22);
      expect(layout.height).toBeGreaterThan(layout.lineHeight * 1.5);
      expect(layout.height).toBeLessThanOrEqual(layout.lineHeight * 5.1);
      expect(await name.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    }
    await expectNoHorizontalOverflow(page);
  });

  test("verification stays beside the last word of wrapped profile names", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "Needs the isolated verified regression professional.");
    const state = await ensureRegressionSeed();
    await gotoOK(page, `/profesionales/${state.professionalSlug}`);
    const name = await nombreEnLaFicha(page);
    const seal = name.locator("[data-verification-badge]");
    await expect(seal).toBeVisible();
    for (const label of ["JVR TECHNICAL SOLUTIONS", "Constructora de Costa Rica servicios especializados", "Redes Bahía"]) {
      // Measure one rendered frame: background profile revalidation can restore
      // the real name between two independent boundingBox calls.
      const { last, badge, letra } = await name.evaluate((heading, label) => {
        const split = label.lastIndexOf(" ");
        heading.querySelector("[data-profile-name-start]")!.textContent = label.slice(0, split + 1);
        const lastWord = heading.querySelector("[data-profile-name-last-word]")!;
        lastWord.textContent = label.slice(split + 1);
        const rect = (element: Element) => {
          const box = element.getBoundingClientRect();
          return { x: box.x, y: box.y, width: box.width, height: box.height };
        };
        return { last: rect(lastWord), badge: rect(heading.querySelector("[data-verification-badge]")!), letra: Number.parseFloat(getComputedStyle(heading).fontSize) };
      }, label);
      expect(last.width).toBeGreaterThan(0);
      expect(badge.width).toBeGreaterThan(0);
      expect(badge!.x - (last!.x + last!.width)).toBeGreaterThanOrEqual(0);
      expect(badge!.x - (last!.x + last!.width)).toBeLessThanOrEqual(letra * 0.3 + 0.5); // SEAL_BESIDE_NAME: ml-[0.3em]
      expect(Math.abs(badge!.y + badge!.height / 2 - (last!.y + last!.height / 2))).toBeLessThanOrEqual(6);
      await expectNoHorizontalOverflow(page);
    }
    await seal.click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("reviews never freeze navigation back to results or home", async ({ page }) => {
    const href = await firstProfessionalHref(page);
    expect(href, "The verified production mirror must expose at least one professional").toBeTruthy();

    const profile = new URL(href!, page.url());
    const reviewsHref = `${profile.pathname}?tab=resenas&from=${encodeURIComponent("/profesionales/enfermeria")}#resenas`;

    await gotoOK(page, reviewsHref);
    await expect(page.getByRole("heading", { name: /Reseñas|Reviews/i }).first()).toBeVisible();
    // En el teléfono el «volver» vive en la barra superior (un botón con flecha
    // junto al título); en computadora es el enlace de la página. Los dos llevan
    // al mismo sitio, así que la prueba toma el que exista.
    const enTelefono = (page.viewportSize()?.width ?? 1280) < 1024;
    // En computadora la ficha NO dibuja «Volver a resultados»: la flecha del
    // navegador ya hace eso (ver sin-volver-en-computadora.spec.ts). En el
    // teléfono el «volver» vive en la barra superior y sí se comprueba.
    if (enTelefono) {
      await page.locator("[data-ccr-section-back]").first().click();
      await expect(page).toHaveURL(/\/profesionales\/enfermeria$/);
    } else {
      // Sin ese viaje, volver a la misma dirección sería solo un cambio de
      // ancla (#resenas) y no habría respuesta que esperar.
      await gotoOK(page, "/");
    }

    await gotoOK(page, reviewsHref);
    await expect(page.getByRole("heading", { name: /Reseñas|Reviews/i }).first()).toBeVisible();
    // El logo que lleva al inicio solo está en la barra de computadora: en el
    // teléfono esa barra la ocupa el «volver» con el título de la ficha, que ya
    // se comprobó arriba.
    if (!enTelefono) {
      await page.getByRole("banner").getByRole("link", { name: "ContrataCR", exact: true }).click();
      await expect(page).toHaveURL(/^https?:\/\/[^/]+\/?$/);
    }
  });

  test("profile reviews use a compact inline form instead of an isolated modal", async ({ page }) => {
    test.skip(!seed, "Requires protected regression actors.");
    let account: DisposableAccount | undefined;
    try {
      account = await createDisposableAccount({ prefix: "profile-review-inline" });
      await loginAs(page, account.email, account.password);
      await gotoOK(page, `/profesionales/${seed!.professionalSlug}?tab=resenas#resenas`);
      // The stars and tabs are React state: wait for hydration before the first click.
      await waitForInteractivePage(page);

      await expect(page.getByText(/^Deje su reseña de Redes Bahía$/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Escribir reseña" })).toHaveCount(0);
      await expect(page.getByPlaceholder(/Cuéntenos sobre su experiencia/i)).toHaveCount(0);
      await page.getByRole("button", { name: "5 estrellas", exact: true }).click();
      await expect(page.getByPlaceholder(/Cuéntenos sobre su experiencia/i)).toBeVisible();
      await expect(page.getByRole("button", { name: /Enviar reseña|Actualizar reseña/i })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // Selecting stars already changes the draft, even before writing text.
      // Back and tab changes must ask before dropping that rating.
      await page.evaluate(() => window.history.back());
      await expect(page.getByRole("dialog").getByText("Tiene cambios sin guardar")).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Seguir editando" }).click();
      await expect(page.getByRole("button", { name: "5 estrellas", exact: true })).toBeVisible();
      const { seccion, marcada } = seccionesDelPerfil(page);
      await seccion("Servicios").click();
      if (await page.locator("[data-spy-tabs]").count()) {
        // One page (owner 2026-12-10): the bar only scrolls, so nothing is dropped and nothing is asked.
        await expect(marcada).toHaveText(/Servicios/);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByPlaceholder(/Cuéntenos sobre su experiencia/i)).toHaveCount(1);
        await expect(page.getByRole("button", { name: /Enviar reseña|Actualizar reseña/i })).toHaveCount(1);
        await expectNoHorizontalOverflow(page);
        // Leaving the page still asks, and «Salir sin guardar» leaves.
        const ficha = new URL(page.url()).pathname;
        await page.evaluate(() => window.history.back());
        await expect(page.getByRole("dialog").getByText("Tiene cambios sin guardar")).toBeVisible();
        await page.getByRole("dialog").getByRole("button", { name: "Salir sin guardar" }).click();
        await expect.poll(() => new URL(page.url()).pathname).not.toBe(ficha);
      } else {
        await expect(page.getByRole("dialog").getByText("Tiene cambios sin guardar")).toBeVisible();
        await page.getByRole("dialog").getByRole("button", { name: "Salir sin guardar" }).click();
        await expect(marcada).toHaveText(/Servicios/);
      }
      await expectNoHorizontalOverflow(page);
    } finally {
      await cleanupDisposableAccount(account);
    }
  });

  test("a late profile refresh preserves the section chosen after opening reviews", async ({ page }) => {
    test.skip(!seed, "Requires protected regression actors.");
    let releaseRefresh!: () => void;
    const heldRefresh = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    await page.route("**/api/professionals/*", async (route) => {
      const response = await route.fetch();
      const profile = await response.json();
      await heldRefresh;
      await route.fulfill({ response, json: { ...profile, businessName: "Perfil actualizado regresión" } });
    });
    try {
      await gotoOK(page, `/profesionales/${seed!.professionalSlug}?tab=resenas#resenas`);
      // A click before hydration is lost; the held refresh is what this test is about.
      await waitForInteractivePage(page);
      const { seccion, marcada } = seccionesDelPerfil(page);
      await expect(marcada).toHaveText(/Reseñas/);
      await seccion("Servicios").click();
      await expect(marcada).toHaveText(/Servicios/);
      releaseRefresh();
      // Wait for the held data to commit, rather than sleeping or merely
      // checking the tab before the asynchronous profile refresh arrives.
      await expect(page.getByTestId("professional-profile-name").filter({ visible: true })).toContainText("Perfil actualizado regresión");
      await expect(marcada).toHaveText(/Servicios/);
      await expect(marcada).toHaveCount(1);
    } finally {
      releaseRefresh();
    }
  });

  test("reviews keep their place among the profile sections and do not label review provenance", async ({ page }) => {
    const href = await firstProfessionalHref(page);
    expect(href).toBeTruthy();
    await gotoOK(page, href!);

    // Una sola página (dueño, 2026-12-10 y 2026-12-24): Información abre, los trabajos van antes de las Reseñas y el CV
    // cierra. Con pestañas, las Reseñas van pegadas a Servicios.
    const { todas, seccion } = seccionesDelPerfil(page);
    const resenas = seccion(/Reseñas|Reviews/i);
    await expect(seccion(/Servicios|Services/i)).toBeVisible();
    await expect(resenas).toBeVisible();
    const deCorrido = (await page.locator("[data-spy-tabs]").count()) > 0;
    if (deCorrido) {
      const orden = ["sobre", "servicios", "promociones", "empleos", "casos", "resenas", "certificaciones"].map((id) => `perfil-${id}`);
      const barra = await todas.evaluateAll((nodos) => nodos.map((n) => n.getAttribute("data-spy-tab")!));
      expect(barra).toEqual(orden.filter((id) => barra.includes(id)));
      expect(barra).toEqual(expect.arrayContaining(["perfil-sobre", "perfil-servicios", "perfil-resenas"]));
      // La barra y la página cuentan las mismas secciones, en el mismo orden.
      expect(await page.locator("[data-profile-section]").evaluateAll((nodos) => nodos.map((n) => n.id))).toEqual(barra);
    } else {
      const posiciones = await todas.evaluateAll((nodos) => nodos.map((n) => n.textContent?.trim() ?? ""));
      const iServicios = posiciones.findIndex((texto) => /Servicios|Services/i.test(texto));
      expect(posiciones.findIndex((texto) => /Reseñas|Reviews/i.test(texto))).toBe(iServicios + 1);
    }

    await resenas.click();
    await expect(page.getByText(/Contratación verificada|Contacto confirmado|Experiencia no verificada|Verified booking|Confirmed contact|Unverified experience/i)).toHaveCount(0);
  });

  test("no puedo guardarme a mí mismo aunque pulse apenas abre", async ({ page }) => {
    const seed = await ensureRegressionSeed();
    const admin = regressionAdminClient();
    await admin.from("saved_professionals").delete().eq("client_id", seed.professionalUserId).eq("professional_id", seed.professionalId);
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, `/profesionales/${seed.professionalSlug}`);
    // Sin esperar: se pulsa apenas la ficha aparece, que es cuando se rompía.
    // En computadora Guardar es un botón; en el teléfono vive en el «···».
    const boton = page.locator("[data-save-button]").filter({ visible: true }).first();
    const conBoton = (await boton.count()) > 0;
    if (conBoton) {
      await boton.click({ timeout: 10_000 });
    } else {
      // En el teléfono Guardar vive en el «···» y en la ficha propia no se
      // ofrece: lo que se prueba es que no esté.
      await page.getByRole("button", { name: /^(Options|Opciones|More|Más|Más opciones|More options)$/i }).filter({ visible: true }).first().click({ timeout: 10_000 });
      // «Compartir» donde hay hoja del sistema, «Copiar enlace» donde no.
      await expect(page.getByRole("menuitem", { name: /Compartir|Share|Copiar enlace|Copy link/i }).first()).toBeVisible();
      await expect(page.getByRole("menuitem", { name: /^(Save|Saved|Guardar|Guardado)$/i })).toHaveCount(0);
    }
    await page.waitForTimeout(1500);
    const { count } = await admin.from("saved_professionals")
      .select("id", { count: "exact", head: true })
      .eq("client_id", seed.professionalUserId)
      .eq("professional_id", seed.professionalId);
    expect(count ?? 0).toBe(0);
    if (conBoton) await expect(page.getByText(/sus propios favoritos|your own favorites/i).first()).toBeVisible();
  });
});
