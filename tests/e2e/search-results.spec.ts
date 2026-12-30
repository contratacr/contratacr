import { expect, test, type Page, type TestInfo } from "playwright/test";
import { getCategoryLabel } from "../../src/lib/data/categories";
import { expectHealthyPage, expectNoHorizontalOverflow, directoryEnabled, directoryPhoneSearchEntry, firstProfessionalHref, gotoOK, isMobileProject, waitForInteractivePage } from "./helpers";
import { cleanupDisposableAccount, createDisposableAccount } from "./disposable-account";
import { canRunSeededRegression, E2E_USERS, ensureRegressionSeed, regressionAdminClient } from "./seed";

async function openFiltersIfNeeded(page: Page, testInfo: TestInfo) {
  if (!isMobileProject(testInfo)) return;

  const closeMenu = page.getByRole("button", { name: /Cerrar men|Close menu/i }).first();
  const closeBox = await closeMenu.boundingBox().catch(() => null);
  const viewport = page.viewportSize();
  const closeIsOnScreen =
    closeBox && viewport &&
    closeBox.x < viewport.width &&
    closeBox.x + closeBox.width > 0 &&
    closeBox.y < viewport.height &&
    closeBox.y + closeBox.height > 0;
  if (closeIsOnScreen) await closeMenu.click();

  const filtersButton = page.locator("button:visible").filter({ hasText: /^Filtros$|^Filters$/i }).first();
  if (await filtersButton.isVisible().catch(() => false)) await filtersButton.click();
}

test.describe("@seeded search results", () => {
  test.beforeAll(async () => {
    if (canRunSeededRegression()) await ensureRegressionSeed();
  });

  test("search results render professional cards with primary actions", async ({ page }) => {
    const href = await firstProfessionalHref(page);
    expect(href, "The verified production mirror must expose at least one professional").toBeTruthy();

    const firstCard = page.locator("article:visible").first();
    await expect(firstCard).toBeVisible();
    await expect(firstCard.getByRole("link").first()).toBeVisible();
    await expect(firstCard.getByText(/Verificado|Sin rese|reviews|\d+\.\d/i).filter({ visible: true }).first()).toBeVisible();
    await expect(
      firstCard.getByRole("button", { name: /Ver horario completo|Ver disponibilidad|Enviar mensaje|Contact|Llamar|Solicitar/i }).or(
        firstCard.getByRole("link", { name: /Enviar mensaje|Contact|Llamar|Solicitar/i }),
      ).first(),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("card keeps favorite at the outer edge without colliding with price", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const href = await firstProfessionalHref(page);
    expect(href, "The verified production mirror must expose at least one professional").toBeTruthy();

    const cards = page.locator("[data-pro-id]");
    const count = Math.min(await cards.count(), 6);
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      const card = cards.nth(index);
      const favorite = card.getByRole("button", { name: /Guardar profesional|Quitar de favoritos/i });
      const price = card.getByTestId("professional-card-mobile-price-primary");
      await expect(favorite).toBeVisible();
      await expect(price).toBeVisible();

      const [cardBox, favoriteBox, priceBox] = await Promise.all([
        card.boundingBox(),
        favorite.boundingBox(),
        price.boundingBox(),
      ]);
      expect(cardBox).not.toBeNull();
      expect(favoriteBox).not.toBeNull();
      expect(priceBox).not.toBeNull();
      const favoriteRight = favoriteBox!.x + favoriteBox!.width;
      const priceRight = priceBox!.x + priceBox!.width;
      expect(cardBox!.x + cardBox!.width - favoriteRight).toBeGreaterThanOrEqual(8);
      expect(cardBox!.x + cardBox!.width - favoriteRight).toBeLessThanOrEqual(20);
      expect(favoriteRight).toBeGreaterThanOrEqual(priceRight);
      expect(favoriteRight - priceRight).toBeLessThanOrEqual(32);
    }
    await expectNoHorizontalOverflow(page);
  });

  // El orden de la tarjeta (8-oct-2026): nombre → servicios → reseñas y
  // «Cédula verificada» → zona con el precio a la derecha («dónde y cuánto»).
  test("mobile cards keep services above the review row and the price on the location row", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoOK(page, "/profesionales");

    const card = page.locator("[data-pro-id]").first();
    await expect(card).toBeVisible();
    const service = card.getByTestId("professional-card-mobile-service").first();
    const primaryPrice = card.getByTestId("professional-card-mobile-price-primary");
    await expect(service).toBeVisible();
    await expect(primaryPrice).toBeVisible();
    await expect(primaryPrice).toHaveAttribute("aria-label", /.+/);


    const layout = await card.evaluate((node) => {
      const cardBox = node.getBoundingClientRect();
      const rect = (selector: string) => {
        const element = node.querySelector<HTMLElement>(selector);
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      };
      return {
        card: { left: cardBox.left, right: cardBox.right, top: cardBox.top },
        meta: rect('[data-testid="professional-card-mobile-meta-row"]'),
        location: rect('[data-testid="professional-card-location-row"]'),
        serviceRow: rect('[data-testid="professional-card-service-summary"]'),
        service: rect('[data-testid="professional-card-mobile-service"]'),
        primary: rect('[data-testid="professional-card-mobile-price-primary"]'),
      };
    });
    expect(layout.card).not.toBeNull();

    expect(layout.serviceRow).not.toBeNull();
    expect(layout.service).not.toBeNull();
    expect(layout.primary).not.toBeNull();
    if (layout.meta) expect(layout.serviceRow!.top).toBeLessThan(layout.meta.top);
    expect(layout.location).not.toBeNull();
    expect(layout.service!.top).toBeLessThan(layout.primary!.top);
    if (layout.meta) expect(layout.meta.top).toBeLessThan(layout.location!.top);
    // El precio va en la fila de la zona, centrado con ella.
    const centroPrecio = (layout.primary!.top + layout.primary!.bottom) / 2;
    expect(centroPrecio).toBeGreaterThanOrEqual(layout.location!.top);
    expect(centroPrecio).toBeLessThanOrEqual(layout.location!.bottom);
    expect(layout.primary!.right).toBeLessThanOrEqual(layout.card!.right + 1);
  });


  test("mobile experience sort shows experience metric on result cards", async ({ page }, testInfo) => {
    if (!isMobileProject(testInfo)) return;
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoOK(page, "/profesionales?sortBy=experience");

    const card = page.locator("[data-pro-id]").first();
    await expect(card).toBeVisible();
    const experience = card.getByTestId("professional-card-mobile-experience");
    await expect(experience).toBeVisible();
    await expect(experience).toHaveText(/^\d+\s*(?:años? de experiencia|years? of experience)$/i);
  });
  test("long mobile service labels stay readable instead of showing two truncated chips", async ({ page }, testInfo) => {
    if (!isMobileProject(testInfo)) return;
    await firstProfessionalHref(page);

    // Las etiquetas se vuelven a medir cuando entra la tipografía definitiva;
    // leer las cajas antes de eso mide una fila que todavía va a moverse.
    await page.evaluate(() => document.fonts?.ready);
    const rows = page.locator('[data-testid="professional-card-service-summary"]');
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      const row = rows.nth(index);
      await expect(row).toBeVisible();
      const visibleServices = await row.locator('[data-testid="professional-card-mobile-service"]').count();
      expect(visibleServices).toBeGreaterThanOrEqual(1);
      expect(visibleServices).toBeLessThanOrEqual(3);
      // El contador y el "+N" se leen en la misma pasada: la fila se vuelve a
      // medir sola y leerlos por separado comparaba dos estados distintos.
      const { hiddenCount, moreText } = await row.evaluate((el) => ({
        hiddenCount: Number(el.getAttribute("data-hidden-count")),
        moreText: el.querySelector('[data-testid="professional-card-more-services"]')?.textContent ?? "",
      }));
      if (hiddenCount > 0) {
        const more = row.getByTestId("professional-card-more-services");
        expect(moreText).toMatch(new RegExp(`^\\+${hiddenCount}\\b`));
        const lastService = row.locator('[data-testid="professional-card-mobile-service"]').last();
        const [chipBox, moreBox] = await Promise.all([lastService.boundingBox(), more.boundingBox()]);
        expect(chipBox).not.toBeNull();
        expect(moreBox).not.toBeNull();
        const chipBaseline = chipBox!.y + chipBox!.height;
        const moreBaseline = moreBox!.y + moreBox!.height;
        expect(Math.abs(chipBaseline - moreBaseline)).toBeLessThanOrEqual(2);
        expect(moreBox!.x - (chipBox!.x + chipBox!.width)).toBeLessThanOrEqual(10);
      }
    }
    await expectNoHorizontalOverflow(page);
  });

  // 8-oct-2026, en producción: tras bajar por «todos» y buscar «nutrición» con
  // la barra de arriba (sin recargar), las 302 tarjetas que ya se habían
  // cargado seguían debajo de las 8 de nutrición. La lista que crece al bajar
  // tiene que empezar de cero con cada búsqueda.
  test("a new search without reloading drops the cards the previous search had loaded", async ({ page }) => {
    await gotoOK(page, "/profesionales");
    await waitForInteractivePage(page);
    const bajarHastaElFinal = () => page.evaluate(() => {
      document.querySelectorAll<HTMLElement>("*").forEach((el) => {
        if (el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
      });
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    let cargadas = 0;
    for (let intento = 0; intento < 8 && cargadas === 0; intento += 1) {
      await bajarHastaElFinal();
      await page.waitForTimeout(800);
      cargadas = await page.locator("[data-result-id]").count();
    }
    test.skip(cargadas === 0, "La base no tiene resultados suficientes para que la lista crezca.");

    // Navegación del propio app, sin recargar: como la barra de búsqueda.
    await page.evaluate(() => (window as unknown as { next: { router: { push: (href: string) => void } } }).next.router.push("/profesionales?q=nutricion"));
    await expect.poll(() => new URL(page.url()).searchParams.get("q"), { timeout: 20_000 }).toBe("nutricion");
    await page.waitForLoadState("networkidle");
    // El conteo lleva el nombre del oficio («2 nutricionistas en Costa Rica», dueño 2026-12-23); sin nadie, lo dice con palabras.
    await expect(page.locator("[data-search-pending], [data-results-streaming]")).toHaveCount(0, { timeout: 20_000 });
    const { total, enPantalla, deMas } = await page.evaluate(() => ({
      total: Number(document.body.innerText.match(/(?:^|\n)\s*(\d+) [^\n\d]+ (?:en|in) [^\n]+/)?.[1] ?? (/No encontramos resultados|No results found/.test(document.body.innerText) ? "0" : "-1")),
      enPantalla: document.querySelectorAll("[data-pro-id]:not([data-result-id] [data-pro-id])").length,
      deMas: document.querySelectorAll("[data-result-id]").length,
    }));
    expect(total, "el conteo de la búsqueda nueva se lee").toBeGreaterThanOrEqual(0);
    expect(enPantalla + deMas, "nunca más tarjetas que las que la búsqueda encontró").toBeLessThanOrEqual(Math.max(total, 0));
  });

  test("search query can navigate from the header to filtered results", async ({ page }) => {
    await gotoOK(page, "/");
    await waitForInteractivePage(page);
    const search = page.getByRole("combobox", { name: /Qu[eé] servicio|Qu[eé] necesita|What service|What do you need|Servicios, restaurantes y más|Services, restaurants and more|Servicios, restaurantes|Services, restaurants/i }).filter({ visible: true }).first();
    // En el teléfono el campo de la portada abre el buscador a pantalla
    // completa y el cursor pasa ahí: se escribe donde quedó el foco. La portada es la de producción con el directorio
    // encendido o apagado (2026-12-02).
    await search.click();
    await page.keyboard.type("plomeria");
    await page.getByRole("option").filter({ hasText: /Fontaner[ií]a|Plumbing/i }).filter({ visible: true }).first().click();
    const location = page.getByRole("combobox", { name: /Ubicaci[oó]n|Location/i }).filter({ visible: true }).first();
    await location.fill("Alajuela");
    await page.getByRole("option").filter({ hasText: /^Alajuela/ }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/profesionales/);
    await expect(
      page.locator("article").first().or(page.getByText(/No encontramos resultados/i).first()).first(),
    ).toBeVisible();
  });

  test("mobile no-results state uses the full-width search sheet layout", async ({ page }, testInfo) => {
    if (!isMobileProject(testInfo)) return;
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoOK(page, "/profesionales?q=__contratacr_no_results_visual_regression__");
    await waitForInteractivePage(page);

    const emptyState = page.locator("[data-search-empty-state]");
    await expect(emptyState).toBeVisible();
    await expect(page.getByText(/No encontramos resultados/i)).toBeVisible();

    const [viewport, box] = await Promise.all([
      page.viewportSize(),
      emptyState.boundingBox(),
    ]);
    expect(viewport).not.toBeNull();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(viewport!.width - 4);
    await expectNoHorizontalOverflow(page);
  });

  test("location search suggests Costa Rica provinces and cantons", async ({ page }, testInfo) => {
    await gotoOK(page, "/profesionales");
    await waitForInteractivePage(page);

    if (isMobileProject(testInfo)) {
      // Directory on: the floating search card opens the sheet (testing-notes §2); production: the header button.
      if (await directoryEnabled(page.request)) await directoryPhoneSearchEntry(page).click();
      else await page.getByRole("button", { name: /Qu[eé] servicio|What service|Servicios, restaurantes y más|Services, restaurants and more|Servicios, restaurantes|Services, restaurants/i }).filter({ visible: true }).first().click();
      const location = page.getByRole("combobox", { name: /Ubicaci[oó]n|Location/i }).filter({ visible: true }).first();
      await expect(location).toBeVisible();
      // La lista de lugares se vuelve a pintar con CADA letra: el renglón se
      // mueve bajo el dedo y la pulsación cae en otro lado o en nada. Medido:
      // sin reintento falla 3 de cada 5 corridas, con el código intacto. Se
      // reintenta hasta que el lugar quede elegido de verdad.
      await expect(async () => {
        await location.fill("Liber");
        const opcion = page.getByRole("option", { name: /Liberia/i }).filter({ visible: true }).first();
        await expect(opcion).toBeVisible({ timeout: 4_000 });
        await opcion.click();
        await expect(location).toHaveValue(/Liberia/i, { timeout: 2_000 });
      }).toPass({ timeout: 25_000 });

      const service = page.getByRole("combobox", { name: /^Servicio$|^Service$|^Servicios, restaurantes y más$|^Services, restaurants and more$|^Servicios, restaurantes|^Services, restaurants/i }).filter({ visible: true }).first();
      await service.fill("plomeria");
      const plumbing = page.getByRole("option", { name: /Fontaner[ií]a|Plumbing/i }).filter({ visible: true }).first();
      await expect(plumbing).toBeVisible();
      await plumbing.click();
    } else {
      const location = page.getByRole("combobox", { name: /Ubicaci[oó]n|Location/i }).filter({ visible: true }).first();
      await expect(location).toBeVisible();
      // Mismo motivo que en el teléfono: la lista se repinta con cada letra.
      await expect(async () => {
        await location.fill("Liber");
        const opcion = page.getByRole("option", { name: /Liberia/i }).filter({ visible: true }).first();
        await expect(opcion).toBeVisible({ timeout: 4_000 });
        await opcion.click();
        await expect(location).toHaveValue(/Liberia/i, { timeout: 2_000 });
      }).toPass({ timeout: 25_000 });
      const service = page.getByRole("combobox", { name: /^Servicio$|^Service$|^Servicios, restaurantes y más$|^Services, restaurants and more$|^Servicios, restaurantes|^Services, restaurants/i }).filter({ visible: true }).first();
      await service.fill("plomeria");
      await page.getByRole("option", { name: /Fontaner[ií]a|Plumbing/i }).filter({ visible: true }).first().click();

    }

    // El lugar va en la ruta: /profesionales/<servicio o «todos»>/guanacaste/liberia
    // (en el teléfono la prueba además elige Plomería).
    await expect(page).toHaveURL(/\/profesionales\/[^/]+\/guanacaste\/liberia(?:\?|$)/);
    await expectHealthyPage(page);
  });

  test("filters expose the current search controls and retired controls stay gone", async ({ page }, testInfo) => {
    test.skip(!canRunSeededRegression(), "Needs a professional of its own.");
    // A filter offers only what would change THIS list (owner 2026-12-22, opciones-de-filtro.ts): the language needs somebody
    // who speaks another one beside the seeded professional.
    const bilingue = await createDisposableAccount({ prefix: "filtro-idioma", professional: true, publicDiscoverable: true, categoryId: "desarrollo_web" });
    try {
    await regressionAdminClient().from("professionals").update({ languages: ["es", "fr"] }).eq("id", bilingue.professionalId!).throwOnError();
    await gotoOK(page, `/profesionales?categoria=desarrollo_web&regression=${Date.now()}`);
    await waitForInteractivePage(page);
    await openFiltersIfNeeded(page, testInfo);

    const body = page.locator("body");
    // Los mismos grupos en los dos: en el teléfono dentro de la hoja «Filtros» (dueño, 2026-12-10); en computadora, a la vista.
    // Sin el español, que lo hablan todos, y sin ningún idioma marcado de entrada.
    const telefono = isMobileProject(testInfo);
    const donde = telefono ? page.getByRole("dialog", { name: /^(Filtros|Filters)$/i }) : page.locator("main");
    await expect(donde).toBeVisible();
    const idiomas = donde.locator('[data-filter-group="language"]').filter({ visible: true });
    await expect(idiomas).toHaveCount(1);
    await expect(idiomas).toContainText(/Idioma|Language/i);
    await expect(idiomas.locator('[data-filter-option="es"]')).toHaveCount(0);
    const frances = idiomas.locator('[data-filter-option="fr"]');
    await expect(frances).toHaveText(/Francés|French/);
    await expect(frances).toHaveAttribute("aria-pressed", "false");
    if (telefono) await expect(donde.getByRole("button", { name: /Ver \d+ resultados?|Show \d+ results?/i })).toBeVisible();
    await frances.click();
    await expect(page).toHaveURL(/[?&]idioma=fr(?:&|$)/);
    await expect(frances).toHaveAttribute("aria-pressed", "true");
    if (telefono) await expect(donde.getByRole("button", { name: /Ver 1 resultado$|Show 1 result$/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(body).not.toContainText(/Solo verificados|Only verified/i);
    await expect(body).not.toContainText(/Buscar profesionales cerca de m[ií]|Find professionals near me/i);
    await expect(body).not.toContainText(/Cercan[ií]a|Nearest/i);
    await expect(page.getByRole("button", { name: /^(?:Anterior|Siguiente|Previous|Next)$/i })).toHaveCount(0);
    await expect(page.getByText(/^(?:P[aá]gina \d+ de \d+|Page \d+ of \d+)$/i)).toHaveCount(0);
    await expectHealthyPage(page);
    } finally { await cleanupDisposableAccount(bilingue); }
  });

  test("completed searches keep the selected service and location in the mobile search header", async ({ page }, testInfo) => {
    if (!isMobileProject(testInfo)) return;
    await gotoOK(page, "/profesionales?categoria=aire_acondicionado&provincia=al&canton=al-al");
    await waitForInteractivePage(page);

    // Directory on: the navbar (and its summary) steps aside for the floating search card, which carries the same
    // service and place (testing-notes §2); production keeps the header summary.
    const summary = await directoryEnabled(page.request) ? directoryPhoneSearchEntry(page) : page.getByTestId("search-context-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText(/Aire acondicionado/i);
    await expect(summary).toContainText(/Alajuela/i);
    await expect(summary).not.toContainText(/Qué servicio está buscando/i);
  });

  test("mobile search uses spare width for the full province before shortening location", async ({ page }, testInfo) => {
    test.skip(!isMobileProject(testInfo), "Compact search header is mobile only.");
    test.skip(await directoryEnabled(page.request), "Directory on: the compact header summary is replaced by the floating search card (testing-notes §2).");
    await gotoOK(page, "/profesionales?q=Soldadura&ubicacion=Santa%20B%C3%A1rbara%2C%20Heredia");
    await waitForInteractivePage(page);
    const summary = page.getByTestId("search-context-summary");
    await expect(summary).toBeVisible();
    for (const width of [390, 440, 320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => summary.evaluate(el => {
        const service = el.children[0] as HTMLElement;
        const place = el.children[1] as HTMLElement;
        const measure = el.children[2] as HTMLElement;
        const fits = measure.scrollWidth <= el.clientWidth;
        return el.getAttribute("data-lugar") === (fits ? "completo" : "corto") &&
          (!fits || (place.textContent === "Santa Bárbara, Heredia" && place.scrollWidth <= place.clientWidth + 1 && service.scrollWidth <= service.clientWidth + 1));
      })).toBe(true);
      if (width === 440) {
        await expect(summary).toHaveAttribute("data-lugar", "completo");
        await expect(summary.locator(":scope > span").nth(1)).toHaveText("Santa Bárbara, Heredia");
      }
    }
    if (process.env.MENU_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.MENU_EVIDENCE_DIR}/${testInfo.project.name}-search-width.png` });
  });

  test("nationwide video consultations survive a different physical location filter", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "Seeded video professional is required for video/location regression.");
    const seed = await ensureRegressionSeed();
    const cacheBust = Date.now();

    for (const query of [
      `/profesionales?categoria=${seed.videoCategoryId}&provincia=gu&canton=gu-li&lat=10.6346&lng=-85.4404&regression=${cacheBust}`,
      `/profesionales?categoria=${seed.videoCategoryId}&provincia=gu&canton=gu-li&modalidad=video&lat=10.6346&lng=-85.4404&regression=${cacheBust}`,
    ]) {
      await gotoOK(page, query);
      await waitForInteractivePage(page);

      const card = page.locator("article").filter({ hasText: E2E_USERS.videoProfessional.businessName }).first();
      await expect(card).toBeVisible();
      await expect(card).toContainText(/Videoconsulta|Video consultation/i);
      await expect(card).toContainText(/I\.V\.A\.I\.|VAT included/i);
      await expect(card).not.toContainText(/Atenas|Alajuela/i);
      await expect(card.locator('a[href*="/profesionales/"]').filter({ visible: true }).first()).toBeVisible();
      await expectHealthyPage(page);
    }
  });

  test("whole-province coverage survives canton and resolved-address searches", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "The seeded whole-province professional is required for location hierarchy regression.");
    const seed = await ensureRegressionSeed();
    const { data: fixture, error: fixtureError } = await regressionAdminClient()
      .from("professionals")
      .select("coverage_provincias")
      .eq("id", seed.professionalId)
      .single();
    expect(fixtureError).toBeNull();
    expect(fixture?.coverage_provincias).toContain("al");
    const cacheBust = Date.now();
    // The seeded professional's own service: the CI foundation seeds one
    // category, the hosted test project restores the production profile with
    // another. The location hierarchy is what this test is about, not the trade.
    const categoryId = seed.categoryId;
    const categoryLabel = getCategoryLabel(categoryId, "es");

    for (const query of [
      `/profesionales?categoria=${categoryId}&provincia=al&regression=${cacheBust}`,
      `/profesionales?categoria=${categoryId}&provincia=al&canton=al-al&regression=${cacheBust}`,
      `/profesionales?categoria=${categoryId}&provincia=al&canton=al-al&lat=10.01625&lng=-84.21163&regression=${cacheBust}`,
    ]) {
      await gotoOK(page, query);
      await waitForInteractivePage(page);

      const card = page.locator("article").filter({ hasText: E2E_USERS.professional.fullName }).first();
      await expect(card).toBeVisible();
      await expect(card).toContainText(new RegExp(categoryLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
      await expectHealthyPage(page);
    }
  });
});
