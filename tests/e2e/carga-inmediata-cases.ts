import { test, expect } from "playwright/test";
import { directoryEnabled, isMobileProject } from "./helpers";
import { expectInstantLoad, HERO_IMAGE_BUDGET_MS } from "./instant-load";

// Owner report 2026-11-29 (iPhone, test.contratacr.com): «la primera sección de la portada solo muestra el fondo azul
// al refrescar; la foto, el título y el botón llegan tarde». Rule: «todo tiene que cargar inmediato», and no flicker:
// what loads, loads once (skeleton while it does), never content -> gone -> content, never an empty state that flashes.
// Report: docs/qa/carga-inmediata-2026-11-29.md.
//
// Causes fixed on the home: the phone slides waited for the database behind a Suspense whose fallback was the navy box
// (they streamed after the footer); the first photo came from images.unsplash.com without a preload; the first headline
// started at opacity 0. Now the slides come with the first HTML, the first photo is self-hosted and preloaded, and the
// first headline has no entry animation.

/**
 * The cases, shared by carga-inmediata.spec.ts (regression-tests.yml) and
 * pro-carga-inmediata.spec.ts (Pro Local Regression, directory ON: the home must be the same one).
 */
export function defineCargaInmediataTests() {
  test("home: hero photo, headline and button are in the first HTML and paint without JavaScript", async ({ browser, request }, testInfo) => {
    const mobile = isMobileProject(testInfo);
    const directorio = await directoryEnabled(request);
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    await page.goto("/", { waitUntil: "load" });
    const hero = page.locator(".ccr-hero-foto").first();
    await expect(hero).toBeVisible();
    const photo = await hero.locator("img").first().evaluate((img: HTMLImageElement) => ({ complete: img.complete, width: img.naturalWidth, src: img.currentSrc }));
    expect(photo.complete && photo.width > 1, `hero photo decoded without JS: ${JSON.stringify(photo)}`).toBe(true);
    expect(new URL(photo.src).pathname, "hero photo is self-hosted").toMatch(/^\/hero\//);
    // Directory on (owner 2026-12-15): no visible headline, only the photo and the search; the H1 stays, screen-reader only,
    // and what paints first over the photo is the search hint with its first word. Directory off: production's headline.
    if (directorio) {
      await expect(hero.locator("[data-titular-portada]"), "no visible headline on the photo").toHaveCount(0);
      const h1 = hero.locator("h1");
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText(/\S/);
      const box = await h1.evaluate((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height }; });
      expect(box.w <= 1 && box.h <= 1, `H1 is screen-reader only: ${JSON.stringify(box)}`).toBe(true);
    }
    const title = hero.locator(directorio ? "[data-hero-slide-word]" : "[data-titular-portada]").filter({ visible: true }).first();
    await expect(title).toBeVisible();
    // No entry animation on the first headline (or first search word): fully opaque from the first paint.
    const opacity = await title.evaluate((el) => { let o = 1; for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; });
    expect(opacity).toBeGreaterThan(0.99);
    // Directory on (owner 2026-12-09): the hero rotates business and service slides, the first one in the first HTML.
    // Directory off: production's hero, no slides.
    const html = await page.content();
    if (directorio) {
      // Owner 2026-12-09: photo, fixed headline and search come with the first HTML. Owner 2026-12-12: no story bars.
      expect(html, "directory slides in the first HTML").toContain("data-home-hero-slides");
      expect(html, "no slide progress bars").not.toContain("data-hero-slide-bars");
      expect(html, "first slide word inside the search field in the first HTML").toContain("data-hero-slide-word=");
      expect(html, "no headline drawn on the photo").not.toContain("data-hero-slide-headline");
    }
    else expect(html, "no directory slides on the home").not.toContain("data-home-hero-slides");
    await context.close();
  });

  test("home: hero photo decoded and headline visible within budget, no flicker", async ({ page, request }, testInfo) => {
    const images: string[] = [];
    page.on("request", (r) => { if (r.resourceType() === "image") images.push(new URL(r.url()).pathname); });
    const m = await expectInstantLoad(page, "/");
    const slides = images.filter((u) => u.startsWith("/hero/slides/"));
    if (await directoryEnabled(request)) {
      // Directory on: phones get only portrait cuts, computers only landscape ones, and no professional (liniero) photo.
      expect(slides.length, "first slide photo downloaded").toBeGreaterThan(0);
      expect(slides.filter((u) => u.includes(isMobileProject(testInfo) ? "-l-" : "-p-")), "slide cut of the other breakpoint downloaded").toEqual([]);
      expect(images.filter((u) => u.includes("/hero/liniero-")), "production hero photo downloaded with the slides").toEqual([]);
    } else {
      expect(slides, "directory slide photo downloaded on the home").toEqual([]);
    }
    expect(m.heroTitleFirstOpacity, "headline (directory on: first search word) drawn opaque at its first frame").toBeGreaterThan(0.99);
    expect(m.heroImageReadyAt, `hero photo decoded within ${HERO_IMAGE_BUDGET_MS} ms of the first byte`).not.toBeNull();
    expect(m.heroImageReadyAt!).toBeLessThan(HERO_IMAGE_BUDGET_MS);
    expect(new URL(m.heroImageSrc!).pathname).toMatch(/^\/hero\//);
  });

  // Key public pages: what paints first stays; skeletons show once; no empty state before the data.
  const PAGES = ["/directorio", "/restaurantes", "/solicitudes", "/promociones", "/empleos", "/vehiculos", "/profesionales", "/servicios", "/solicitudes?vista=comunidad&q=plomero"];
  for (const path of PAGES) {
    test(`${path}: no flicker, no skeleton re-entry, no empty-state flash`, async ({ page, request }) => {
      const head = await request.get(path, { maxRedirects: 0 });
      test.skip(head.status() >= 300, `${path} is not a page on this server (${head.status()}).`);
      await expectInstantLoad(page, path);
    });
  }

  test("/negocios/<slug>: no flicker, no skeleton re-entry, no empty-state flash", async ({ page, request }) => {
    test.skip(!(await directoryEnabled(request)), "Business pages exist only with the directory on.");
    const listing = await (await request.get("/restaurantes")).text();
    const slug = listing.match(/href="(?:\/en)?\/negocios\/([a-z0-9-]+)"/)?.[1];
    test.skip(!slug, "No published business on this server.");
    await expectInstantLoad(page, `/negocios/${slug}`);
  });
}
