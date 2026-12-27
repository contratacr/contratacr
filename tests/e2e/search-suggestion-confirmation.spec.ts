import { test, expect } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";

for (const locationFirst of [false, true]) {
  test(`second suggestion submits immediately (${locationFirst ? "location" : "service"} first)`, async ({ page }) => {
    await gotoOK(page, "/profesionales");
    await waitForInteractivePage(page);
    const mobile = (page.viewportSize()?.width ?? 1280) < 1024;
    if (mobile) await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
    const service = page.getByRole("combobox", { name: /^(Servicio|Servicios, restaurantes y más)$/ }).filter({ visible: true }).first();
    const location = page.getByRole("combobox", { name: "Ubicación", exact: true }).filter({ visible: true }).first();
    const before = page.url();
    const selectService = async () => {
      await service.fill("Desarrollo web");
      await page.getByRole("option").filter({ hasText: /^Desarrollo web/ }).filter({ visible: true }).first().click();
    };
    const selectLocation = async () => {
      await location.fill("Alajuela");
      await page.getByRole("option").filter({ hasText: /^Alajuela/ }).filter({ visible: true }).first().click();
    };
    if (locationFirst) {
      await selectLocation();
      await expect(service).toBeFocused();
      expect(page.url()).toBe(before);
      await selectService();
    } else {
      await selectService();
      await expect(location).toBeFocused();
      expect(page.url()).toBe(before);
      await selectLocation();
    }
    await expect(page).toHaveURL(/\/profesionales\/desarrollo-web\/alajuela/);
    if (mobile) await expect(page.locator(".ccr-native-search-panel")).toHaveCount(0);
  });
}

test("a recent service submits immediately with an existing location", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "Recent services live in the mobile sheet");
  await page.addInitScript(() => localStorage.setItem("ccr-search-recents", JSON.stringify([{ termino: "Desarrollo web", at: Date.now() }])));
  await gotoOK(page, "/profesionales?provincia=al");
  await waitForInteractivePage(page);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  const panel = page.locator(".ccr-native-search-panel");
  await panel.getByRole("button", { name: "Desarrollo web", exact: true }).click();
  await expect(page).toHaveURL(/\/profesionales\/desarrollo-web\/alajuela/);
});

test("desktop home submits when a suggestion completes both fields", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) < 1024, "Desktop home fields; mobile uses the sheet");
  await gotoOK(page, "/");
  await waitForInteractivePage(page);
  const hero = page.locator(".ccr-hero-foto");
  const service = hero.getByRole("combobox").nth(0);
  const location = hero.getByRole("combobox").nth(1);
  const before = page.url();
  await location.fill("Alajuela");
  await page.getByRole("option").filter({ hasText: /^Alajuela/ }).filter({ visible: true }).first().click();
  expect(page.url()).toBe(before);
  await service.fill("Desarrollo web");
  await page.getByRole("option").filter({ hasText: /^Desarrollo web/ }).filter({ visible: true }).first().click();

  await expect(page).toHaveURL(/\/profesionales\/desarrollo-web\/alajuela/);
});

for (const field of ["Servicio", "Ubicación"]) {
  test(`Enter submits ${field} immediately with suggestions open`, async ({ page }) => {
    await gotoOK(page, "/profesionales");
    await waitForInteractivePage(page);
    if ((page.viewportSize()?.width ?? 1280) < 1024) await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
    const service = page.getByRole("combobox", { name: /^(Servicio|Servicios, restaurantes y más)$/ }).filter({ visible: true }).first();
    const location = page.getByRole("combobox", { name: "Ubicación", exact: true }).filter({ visible: true }).first();
    const input = field === "Servicio" ? service : location;
    await input.fill(field === "Servicio" ? "Desarrollo web" : "Alajuela");
    await input.press("Enter");
    if (field === "Servicio") {
      await expect(page).toHaveURL(/\/profesionales\/desarrollo-web(?:[/?#]|$)/);
    } else {
      await expect(page).toHaveURL(/(?:provincia=al|\/alajuela)/);
    }
  });
}

test("a recent professional opens directly without requiring search fields", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "Recent profiles live in the mobile sheet");
  await gotoOK(page, "/profesionales");
  await waitForInteractivePage(page);
  const href = await page.locator("article h3 a").first().getAttribute("href");
  expect(href).toBeTruthy();
  await page.evaluate(href => localStorage.setItem("ccr-recent-visits:profesionales", JSON.stringify([{id:"test-recent",titulo:"Profesional reciente",href,at:Date.now()}])), href);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  await page.locator(".ccr-native-search-panel").getByRole("link", { name: "Profesional reciente" }).click();
  // The profile then rewrites its own address to the short shareable one (/<slug>, since 4-oct-2026, profile-client.tsx);
  // on a slow server that can happen before the first check, so either address of THAT profile counts.
  const slug = new URL(href!, "http://x").pathname.split("/").pop()!;
  await expect(page).toHaveURL(new RegExp(`(?:${href!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|/${slug}(?:[?#]|$))`));
});

for (const field of ["Servicio", "Ubicación"]) {
  test(`home: Enter in the empty field searches with ${field} alone`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 1280) < 1024, "Mobile home uses the shared navbar sheet");
    await gotoOK(page, "/");
    await waitForInteractivePage(page);
    const fields = page.locator(".ccr-hero-foto").getByRole("combobox");
    const filled = fields.nth(field === "Servicio" ? 0 : 1);
    const empty = fields.nth(field === "Servicio" ? 1 : 0);
    await filled.fill(field === "Servicio" ? "Desarrollo web" : "Alajuela");
    await empty.focus();
    await empty.press("Enter");
    if (field === "Servicio") await expect(page).toHaveURL(/\/profesionales\/desarrollo-web(?:[/?#]|$)/);
    else await expect(page).toHaveURL(/(?:provincia=al|\/alajuela)/);
  });
}

for (const field of ["Servicio", "Ubicación"]) {
  // Owner 2026-12-12 (again 2026-12-14, like Yelp and Hulihealth): an empty search does not list everything; Enter stays on
  // the field with its suggestions and does not navigate.
  test(`Enter with both fields empty stays on the field from ${field}`, async ({ page }) => {
    await gotoOK(page, "/profesionales?provincia=al");
    await waitForInteractivePage(page);
    const mobile = (page.viewportSize()?.width ?? 1280) < 1024;
    if (mobile) await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
    const service = page.getByRole("combobox", { name: /^(Servicio|Servicios, restaurantes y más)$/ }).filter({ visible: true }).first();
    const location = page.getByRole("combobox", { name: "Ubicación", exact: true }).filter({ visible: true }).first();
    await service.fill(""); await location.fill("");
    const before = page.url();
    await (field === "Servicio" ? service : location).press("Enter");
    await page.waitForTimeout(1_000);
    expect(page.url()).toBe(before);
    if (mobile) await expect(page.locator(".ccr-native-search-panel")).toBeVisible();
  });
}


test("a recent service alone focuses location; the second selection submits", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "Mobile recents");
  await page.addInitScript(() => localStorage.setItem("ccr-search-recents", JSON.stringify([{ termino: "Desarrollo web", at: Date.now() }])));
  await gotoOK(page, "/profesionales");await waitForInteractivePage(page);
  const before = page.url();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  const panel = page.locator(".ccr-native-search-panel");
  await panel.getByRole("button", { name: "Desarrollo web", exact: true }).click();
  const location = panel.getByRole("combobox", { name: "Ubicación", exact: true });
  await expect(location).toBeFocused();expect(page.url()).toBe(before);
  await location.fill("Alajuela");
  await panel.getByRole("option").filter({ hasText: /^Alajuela/ }).first().click();
  await expect(page).toHaveURL(/\/profesionales\/desarrollo-web\/alajuela/);
});

for (const changeService of [true, false]) test(`replacing the ${changeService ? "service" : "location"} submits the fresh selection`, async ({ page }) => {
  await gotoOK(page, changeService ? "/profesionales?categoria=redes_internet&provincia=al" : "/profesionales/desarrollo-web/alajuela");
  await waitForInteractivePage(page);
  if ((page.viewportSize()?.width ?? 1280) < 1024) await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  const field = page.getByRole("combobox", { name: changeService ? /^(Servicio|Servicios, restaurantes y más)$/ : /^Ubicación$/ }).filter({ visible: true }).first();
  await field.fill(changeService ? "Desarrollo web" : "Heredia");
  await page.getByRole("option").filter({ hasText: changeService ? /^Desarrollo web/ : /^Heredia/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(changeService ? /\/profesionales\/desarrollo-web\/alajuela/ : /\/profesionales\/desarrollo-web\/heredia/);
});

test("near me completes the search and a later place selection replaces its coordinates", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "Mobile location sheet");
  await page.addInitScript(() => Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (ok: (position: unknown) => void) => ok({coords:{latitude:9.99,longitude:-84.2}}) } }));
  await gotoOK(page, "/profesionales/desarrollo-web/alajuela");await waitForInteractivePage(page);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  let panel = page.locator(".ccr-native-search-panel");
  await panel.getByRole("combobox", { name: "Ubicación", exact: true }).fill("");
  await panel.getByRole("button", { name: /Buscar cerca de mí/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("lat")).toBe("9.99000");
  await waitForInteractivePage(page);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  panel = page.locator(".ccr-native-search-panel");
  await panel.getByRole("combobox", { name: "Ubicación", exact: true }).fill("Heredia");
  await panel.getByRole("option").filter({ hasText: /^Heredia/ }).first().click();
  await expect(page).toHaveURL(/\/profesionales\/desarrollo-web\/heredia/);
  expect(new URL(page.url()).searchParams.has("lat")).toBe(false);
});

for (const [query, locale] of [["Flete", "es"], ["Freight", "en"]]) {
  test(`literal service name leads autocomplete API: ${query}`, async ({ request }) => {
    const response = await request.get(`/api/search/suggestions?q=${encodeURIComponent(query)}&locale=${locale}`);
    expect(response.status()).toBe(200);
    const { suggestions } = await response.json();
    expect(suggestions[0]?.id).toBe("fletes");
    expect(new Set(suggestions.map((item: { id: string }) => item.id)).size).toBe(suggestions.length);
    if (locale === "es") expect(suggestions.some((item: { id: string }) => item.id === "mudanzas")).toBe(true);
  });
}

// Owner 2026-12-21 (iPhone app, production): «rante» + «Restaurantes y comida» left «ranteRestaurantes y comida» in the
// field. The typed word was still being composed by the keyboard when the suggestion was tapped, and the keyboard
// committed it afterwards, glued to the label (and that change dropped the chosen service). Picking a suggestion
// replaces the text completely and a late keyboard echo cannot bring the typed word back.
test("a picked suggestion replaces the typed text even when the keyboard commits it late", async ({ page }) => {
  await gotoOK(page, "/profesionales");
  await waitForInteractivePage(page);
  if ((page.viewportSize()?.width ?? 1280) < 1024) await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  const service = page.getByRole("combobox", { name: /^(Servicio|Servicios, restaurantes y más)$/ }).filter({ visible: true }).first();
  const location = page.getByRole("combobox", { name: "Ubicación", exact: true }).filter({ visible: true }).first();
  await service.fill("desarrollo");
  await service.dispatchEvent("compositionstart", { data: "desarrollo" });
  await page.getByRole("option").filter({ hasText: /^Desarrollo web/ }).filter({ visible: true }).first().click();
  await service.evaluate((el: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "desarrolloDesarrollo web");
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", data: "desarrollo" }));
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "desarrollo" }));
  });
  await expect(service).toHaveValue("Desarrollo web");
  await location.fill("Alajuela");
  await page.getByRole("option").filter({ hasText: /^Alajuela/ }).filter({ visible: true }).first().click();
  // The chosen service survived the echo: the search goes to the service, not to the glued text.
  await expect(page).toHaveURL(/\/profesionales\/desarrollo-web\/alajuela/);
});

// Owner 2026-12-27: the row of a kind of business («Veterinarias») went straight to the whole country; a service asks for the place first.
test("the suggested kind of business focuses location; the place completes the search", async ({ page }) => {
  await gotoOK(page, "/profesionales");
  await waitForInteractivePage(page);
  if ((page.viewportSize()?.width ?? 1280) < 1024) await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  const service = page.getByRole("combobox", { name: /^(Servicio|Servicios, restaurantes y más)$/ }).filter({ visible: true }).first();
  const location = page.getByRole("combobox", { name: "Ubicación", exact: true }).filter({ visible: true }).first();
  const before = page.url();
  await service.fill("veterinarias");
  await page.locator("[data-search-named-place]").filter({ visible: true }).first().click();
  await expect(location).toBeFocused();
  expect(page.url()).toBe(before);
  await location.fill("Alajuela");
  await page.getByRole("option").filter({ hasText: /^Alajuela/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/veterinarias.*(?:Alajuela|alajuela)/);
});

// The category that was searched and its place are not filters: nothing to clear until one is chosen.
test("a category of businesses opens without a filter on, and clearing keeps the category and the place", async ({ page }) => {
  for (const path of ["/veterinarias?kind=veterinary", "/restaurantes?cuisine=pizza&province=Alajuela"]) {
    await gotoOK(page, path);
    await expect(page.locator("[data-filters-clear]").filter({ visible: true })).toHaveCount(0);
    await expect(page.locator("a, button").filter({ hasText: /^Limpiar( \(\d+\))?$/ }).filter({ visible: true })).toHaveCount(0);
  }
});

test("the same thing is suggested once, and a denied location leaves the places to choose", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "Mobile sheet");
  await page.addInitScript(() => Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (_ok: unknown, no: (e: unknown) => void) => no({ code: 1 }) } }));
  await gotoOK(page, "/profesionales");
  await waitForInteractivePage(page);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ccr:open-native-search")));
  const panel = page.locator(".ccr-native-search-panel");
  await panel.getByRole("combobox", { name: /^(Servicio|Servicios, restaurantes y más)$/ }).fill("veterinarias");
  await expect(panel.locator("[data-search-named-place]")).toHaveCount(1);
  await expect(panel.getByRole("option").filter({ hasText: /^Veterinarias?(?:Mascotas|Negocio)/ })).toHaveCount(1);
  await panel.locator("[data-search-named-place]").click();
  await panel.getByRole("button", { name: /Buscar cerca de mí/ }).click();
  await expect(panel.getByRole("status")).toHaveText(/No pudimos obtener su ubicación/);
  await expect(panel.getByRole("combobox", { name: "Ubicación", exact: true })).toHaveValue("");
  await panel.getByRole("option").filter({ hasText: /^Heredia/ }).first().click();
  await expect(page).toHaveURL(/\/veterinarias.*Heredia/);
});

test("a category with no businesses in a place speaks of that place, not of filters", async ({ page }) => {
  await gotoOK(page, "/tours?kind=gallery&province=Lim%C3%B3n&canton=Talamanca");
  const empty = page.locator('[role="status"]').filter({ hasText: /^No encontramos/ }).filter({ visible: true });
  test.skip((await empty.count()) === 0, "This database has some there.");
  await expect(empty).toContainText("en Talamanca.");
  await expect(empty).not.toContainText("filtros");
  await expect(page.locator("[data-map-canvas], .maplibregl-map, .ccr-buscar-pagina canvas").first()).toBeAttached();
  if ((page.viewportSize()?.width ?? 1280) < 1024) await expect(page.locator("[data-floating-title]").first()).toContainText("Talamanca");
  await empty.getByRole("link", { name: "Buscar en todo el país" }).click();
  await expect(page).toHaveURL(/\/tours\?kind=gallery$/);
});
