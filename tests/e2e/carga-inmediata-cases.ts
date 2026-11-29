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
 * The cases, shared by carga-inmediata.spec.ts (regression-tests.yml: directory off there) and
 * pro-carga-inmediata.spec.ts (Pro Local Regression: directory ON, so the phone slides are covered in CI too).
 */
export function defineCargaInmediataTests() {
  test("home: hero photo, headline and button are in the first HTML and paint without JavaScript", async ({ browser, request }, testInfo) => {
    const mobile = isMobileProject(testInfo);
    const directory = await directoryEnabled(request);
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    await page.goto("/", { waitUntil: "load" });
    const heroSelector = mobile && directory ? "[data-home-hero-slides]" : ".ccr-hero-foto";
    const hero = page.locator(heroSelector).first();
    await expect(hero).toBeVisible();
    const photo = await hero.locator("img").first().evaluate((img: HTMLImageElement) => ({ complete: img.complete, width: img.naturalWidth, src: img.currentSrc }));
    expect(photo.complete && photo.width > 1, `hero photo decoded without JS: ${JSON.stringify(photo)}`).toBe(true);
    expect(new URL(photo.src).pathname, "hero photo is self-hosted").toMatch(/^\/hero\//);
    const title = hero.locator("[data-titular-portada]").filter({ visible: true }).first();
    await expect(title).toBeVisible();
    // No entry animation on the first headline: fully opaque from the first paint.
    const opacity = await title.evaluate((el) => { let o = 1; for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; });
    expect(opacity).toBeGreaterThan(0.99);
    if (mobile && directory) {
      await expect(hero.locator("[data-hero-slide-search]")).toBeVisible();
      // The slides come with the first HTML (no Suspense fallback waiting for the database) with a matching preload.
      const html = await (await request.get("/", { headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" } })).text();
      const heroAt = html.indexOf("data-home-hero-slides");
      expect(heroAt, "hero slides are server-rendered").toBeGreaterThan(0);
      expect(heroAt, "hero slides come before the rest of the page, not streamed after the footer").toBeLessThan(html.indexOf("ccr-fin-de-portada"));
      expect(html).toMatch(/<link rel="preload" as="image"[^>]*imageSrcSet="\/hero\/slides\/[a-z]+-p-640\.avif 640w[^"]*"[^>]*media="\(max-width: 639px\)"/);
      expect(html, "the computer-only hero photo is not preloaded on phones").not.toMatch(/<link rel="preload" as="image"(?![^>]*media=)[^>]*liniero/);
    }
    await context.close();
  });

  test("home: hero photo decoded and headline visible within budget, no flicker", async ({ page, request }, testInfo) => {
    const mobile = isMobileProject(testInfo);
    const directory = await directoryEnabled(request);
    // Media hidden at a breakpoint must not download there: the phone slides on computers, the computer hero on phones.
    const images: string[] = [];
    page.on("request", (r) => { if (r.resourceType() === "image") images.push(new URL(r.url()).pathname); });
    const m = await expectInstantLoad(page, "/");
    if (directory) {
      if (mobile) {
        expect(images.filter((u) => u.includes("liniero")), "computer hero photo downloaded on a phone").toEqual([]);
        // Every slide photo on a 390 px phone is the portrait cut: never the landscape one too (double download).
        expect(images.filter((u) => /^\/hero\/slides\/[a-z]+-l-/.test(u)), "landscape slide photo downloaded on a phone").toEqual([]);
      }
      else expect(images.filter((u) => u.startsWith("/hero/slides/")), "phone slide photo downloaded on a computer").toEqual([]);
    }
    expect(m.heroTitleFirstOpacity, "headline drawn opaque at its first frame").toBeGreaterThan(0.99);
    expect(m.heroImageReadyAt, `hero photo decoded within ${HERO_IMAGE_BUDGET_MS} ms of the first byte`).not.toBeNull();
    expect(m.heroImageReadyAt!).toBeLessThan(HERO_IMAGE_BUDGET_MS);
    expect(new URL(m.heroImageSrc!).pathname).toMatch(/^\/hero\//);
  });

  // Key public pages: what paints first stays; skeletons show once; no empty state before the data.
  const PAGES = ["/directorio", "/restaurantes", "/solicitudes", "/promociones", "/empleos", "/vehiculos", "/profesionales", "/categorias?vista=negocios", "/solicitudes?vista=comunidad&q=plomero"];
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
