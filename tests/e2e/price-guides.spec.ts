import { test, expect } from "playwright/test";
import { collectPageErrors, expectNoHorizontalOverflow, gotoOK } from "./helpers";
import { expectInstantLoad } from "./instant-load";
import data from "../../src/lib/price-guides/data.json";
import { categorySlug } from "../../src/lib/data/category-slug";

// Price guides of services (2026-12-22): static data. A typical price only with 5 or more sources, an estimated price for
// every job without saying who published each one (owner 2026-12-28), buttons to the professionals and to a request with
// the service chosen, breadcrumbs for search engines.
const guides = data.guides as { service: string; jobs: { id: string; level: string; count: number; sources: { url: string }[] }[] }[];
const withRange = guides.find((g) => g.jobs.some((j) => j.level === "range")) ?? guides[0];

for (const language of ["es", "en"] as const) {
  const prefix = language === "en" ? "/en" : "";
  test(`price guides: index and one guide [${language}]`, async ({ page }) => {
    const errors = collectPageErrors(page);
    await gotoOK(page, `${prefix}/guias-de-precios`);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("[data-price-guide]")).toHaveCount(guides.length);
    await expectNoHorizontalOverflow(page);
    expect(await page.locator("[data-price-top-job]").count()).toBeGreaterThan(0);
    const search = page.locator("[data-price-guide-search]");
    await search.fill(language === "en" ? "unclogging" : "destaqueo de una tuberia");
    await expect(page.locator("[data-price-guide-results] a")).toHaveCount(1);
    await expect(page.locator("[data-price-guides-group]").first()).toBeHidden();
    await search.fill("zzzz");
    await expect(page.locator("[data-price-guide-empty]")).toBeVisible();
    await search.fill("");
    await page.locator(`[data-price-guide="${withRange.service}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${prefix}/guias-de-precios/${categorySlug(withRange.service)}$`));
    await expect(page.locator("h1")).toContainText("Costa Rica");
    for (const job of withRange.jobs) {
      const block = page.locator(job.level === "range" ? `[data-price-job="${job.id}"]` : `[data-price-reference="${job.id}"]`);
      await expect(block).toBeVisible();
      await expect(block.locator("[data-price-estimate]")).toContainText(/[₡$]\d/);
      await expect(block).toContainText(language === "en" ? "Estimated price" : "Precio estimado");
      await expect(block.locator('a[target="_blank"]')).toHaveCount(0);
    }
    await expect(page.locator("[data-price-basis]")).toContainText(language === "en" ? /prices published in Costa Rica, updated in \w+ \d{4}/ : /precios publicados en Costa Rica, actualizado en \w+ de \d{4}/);
    await expect(page.locator("[data-price-job], [data-price-reference]").first().locator("[data-price-guide-request]")).toBeVisible();
    // Who published each price reaches neither the page nor what travels with it.
    const html = await (await page.request.get(page.url())).text();
    for (const source of withRange.jobs.flatMap((job) => job.sources)) expect(html).not.toContain(source.url);
    await expect(page.locator("[data-price-guide-request]").first()).toHaveAttribute("href", `${prefix}/publicar-solicitud?categoria=${withRange.service}`);
    await expect(page.locator("[data-price-guide-professionals]").first()).toHaveAttribute("href", `${prefix}/profesionales/${categorySlug(withRange.service)}`);
    // Common questions computed from the sources; up to 4 professionals, only when there are any; related guides.
    const question = page.locator("[data-price-questions] details").first();
    await question.locator("summary").click();
    await expect(question.locator("p")).toBeVisible();
    expect(await page.locator("[data-price-guide-pros] [data-pro-card], [data-price-guide-pros] .ccr-search-card-slot").count()).toBeLessThanOrEqual(4);
    const crumbs = await page.locator('script[type="application/ld+json"]').evaluateAll((nodes) => nodes.map((n) => JSON.parse(n.textContent ?? "{}")).find((d) => d["@type"] === "BreadcrumbList"));
    expect(crumbs.itemListElement).toHaveLength(3);
    await expectNoHorizontalOverflow(page);
    expect(errors()).toEqual([]);
  });
}

test("price guides: a typical price needs 5 sources; no guide for other services; the old comparator has no menu link", async ({ page }) => {
  for (const job of guides.flatMap((g) => g.jobs)) expect(job.count >= (job.level === "range" ? 5 : 2), job.id).toBe(true);
  expect((await page.request.get("/guias-de-precios/no-existe")).status()).toBe(404);
  await gotoOK(page, "/");
  await expect(page.locator('a[href="/precios"]')).toHaveCount(0);
});

test("price guides: a guide that was withdrawn leads to who does that work", async ({ request }) => {
  for (const [path, to] of [["/guias-de-precios/cuidado-infantil", "/profesionales/cuidado-infantil"], ["/en/guias-de-precios/maquillaje", "/en/profesionales/maquillaje"]] as const) {
    const answer = await request.get(path);
    expect(answer.status()).toBe(200);
    expect(new URL(answer.url()).pathname).toBe(to);
  }
});

test("price guides: painted at once", async ({ page }) => {
  await expectInstantLoad(page, `/guias-de-precios/${categorySlug(withRange.service)}`);
});

test("price guides: the request form shows a typical price only for a job with 5 or more sources", async ({ page }) => {
  const without = guides.find((g) => !g.jobs.some((j) => j.level === "range") && g.service === "pintura");
  for (const [service, count] of [[withRange.service, 1], ...(without ? [[without.service, 0] as const] : [])] as const) {
    await gotoOK(page, `/publicar-solicitud?categoria=${service}`);
    // Before hydration the button does nothing yet; without an answer the next step cannot be skipped by a second click.
    await expect(async () => {
      if (!(await page.locator("[data-guided-question]").count())) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
      await expect(page.locator("[data-guided-question]").first()).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 25000 });
    await expect(page.locator("[data-typical-price]")).toHaveCount(count);
  }
});
