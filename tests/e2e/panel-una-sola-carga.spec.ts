import { test, expect, type BrowserContext, type Page } from "playwright/test";
import { createServerClient } from "@supabase/ssr";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { gotoOK } from "./helpers";

// 2026-12-23: signed-in screens load ONCE. Three sections of «Mi panel» drew a skeleton for something almost nobody has
// (moderation decisions, quotes to choose, approved service requests); it vanished and the list below jumped up.
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => { await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const }))); } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}
/** Every different arrangement of skeleton pieces seen on screen, in order: one entry = one loading state. */
async function vigilar(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __cargas: string[] };
    w.__cargas = [];
    const paso = () => {
      const piezas = [...document.querySelectorAll<HTMLElement>("main .ccr-skeleton-shimmer")].filter((e) => e.getClientRects().length && e.checkVisibility({ opacityProperty: true }));
      const forma = piezas.map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.top + window.scrollY)}:${Math.round(r.height)}`; }).join(",");
      if (forma && w.__cargas.at(-1) !== forma) w.__cargas.push(forma);
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}
// «Mis citas» belongs to Pro open to everybody (src/lib/pro/enabled-client.ts): on in local development, and in a build only when
// both variables say so. Without it the panel has no such row and its address opens «Mis solicitudes».
const construida = process.env.PLAYWRIGHT_LOCAL_PRODUCTION === "1";
const encendida = (valor: string | undefined, si: string, no: string) => valor === si || (valor !== no && !construida);
const conCitas = encendida(process.env.NEXT_PUBLIC_PRO_ENABLED, "true", "false") && encendida(process.env.NEXT_PUBLIC_PRO_ACCESS, "all", "admins");
const SIN_SOLICITUDES = "Todavía no ha pedido ningún profesional";
const cargas = (page: Page) => page.evaluate(() => (window as unknown as { __cargas: string[] }).__cargas);
const lento = (page: Page, ruta: string, ms: number) => page.route(ruta, async (r) => { await new Promise((ok) => setTimeout(ok, ms)); await r.continue(); });

test("las secciones de Mi panel cargan una sola vez y la lista no brinca", async ({ page, context, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321", "local stack only");
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "una-carga", professional: true });
    await entrar(context, baseURL!, cuenta);
    // What was drawn first and taken away answers in the middle of the wait for the list.
    await lento(page, "**/api/moderation/decisions**", 700);
    await lento(page, "**/api/support", 1600);
    await lento(page, "**/api/categories/requests", 1600);
    await gotoOK(page, "/dashboard/profesional?tab=home");
    await expect(page.getByTestId("panel-tab-soporte").filter({ visible: true })).toBeVisible({ timeout: 30_000 });
    const abrir = async (seccion: string) => {
      await vigilar(page);
      await page.getByTestId(`panel-tab-${seccion}`).filter({ visible: true }).click();
      await expect(page).toHaveURL(new RegExp(`tab=${seccion}`));
    };
    await abrir("soporte");
    await expect(page.getByText("Todavía no tiene casos").filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    expect(await cargas(page), "Soporte").toHaveLength(1);

    await page.locator("[data-ccr-section-back]").filter({ visible: true }).first().click();
    await abrir("services");
    const agregar = page.getByRole("button", { name: "Agregar servicio" }).filter({ visible: true }).first();
    await expect(agregar).toBeVisible();
    await page.waitForTimeout(700);
    const antes = (await agregar.boundingBox())!.y;
    await page.waitForTimeout(1800);
    expect((await agregar.boundingBox())!.y, "Servicios").toBe(antes);
    expect(await cargas(page), "Servicios").toHaveLength(0);
  } finally { await cleanupDisposableAccount(cuenta); }
});

test("Mis citas pinta cotizaciones y citas juntas", async ({ page, context, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321" || process.env.NEXT_PUBLIC_PRO_ENABLED === "false", "local stack with Pro only");
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "una-carga-citas" });
    await entrar(context, baseURL!, cuenta);
    await lento(page, "**/api/pro/quote-choices**", 700);
    await lento(page, "**/api/pro/appointment-requests**", 1600);
    await gotoOK(page, "/dashboard/profesional?tab=home");
    const fila = page.getByTestId("panel-tab-appointments").filter({ visible: true });
    if (!conCitas) {
      await expect(page.getByTestId("panel-tab-sent_projects").filter({ visible: true })).toBeVisible({ timeout: 30_000 });
      await expect(fila).toHaveCount(0);
      await gotoOK(page, "/dashboard/profesional?tab=appointments");
      await expect(page.getByText(SIN_SOLICITUDES).filter({ visible: true })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText("Todavía no tiene citas")).toHaveCount(0);
      return;
    }
    await expect(fila).toBeVisible({ timeout: 30_000 });
    await vigilar(page);
    await fila.click();
    await expect(page.getByText("Todavía no tiene citas").filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    expect(await cargas(page)).toHaveLength(1);
    await expect(page.getByText(/^Cargando/)).toHaveCount(0);
  } finally { await cleanupDisposableAccount(cuenta); }
});

test("Mensajes dice su nombre en la cabecera del teléfono, en los dos idiomas", async ({ page, context, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321", "local stack only");
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "titulo-mensajes" });
    await entrar(context, baseURL!, cuenta);
    for (const [ruta, titulo] of [["/mensajes", "Mensajes"], ["/en/mensajes", "Messages"]] as const) {
      await gotoOK(page, ruta);
      await expect(page.getByTestId("landing-navbar").first().getByText(titulo, { exact: true }).filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    }
  } finally { await cleanupDisposableAccount(cuenta); }
});

// Opening the address of a section drew one skeleton for the page and another, with a different shape, for the section;
// «Ofrecer mis servicios» showed a spinner on an empty screen and then another one inside the card.
test("abrir la dirección de una sección enseña un solo esqueleto, sin ruedas", async ({ page, context, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321" || process.env.NEXT_PUBLIC_PRO_ENABLED === "false", "local stack with Pro only");
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "una-carga-directa" });
    await entrar(context, baseURL!, cuenta);
    const listas = { appointments: page.getByText(conCitas ? "Todavía no tiene citas" : SIN_SOLICITUDES), soporte: page.getByText("Todavía no tiene casos"), cv: page.getByText("¿Cómo quiere hacer su CV?") };
    for (const seccion of Object.keys(listas)) await gotoOK(page, `/dashboard/profesional?tab=${seccion}`); // compiled before measuring
    await page.addInitScript(() => {
      const w = window as unknown as { __formas: string[]; __ruedas: number; __sinTitulo: number; __huesosArriba: number };
      w.__formas = []; w.__ruedas = 0; w.__sinTitulo = 0; w.__huesosArriba = 0;
      const paso = () => {
        const ve = (e: Element) => e.getClientRects().length > 0 && e.checkVisibility({ opacityProperty: true });
        // Below the header: its own pieces become the title and the arrow in place.
        // While one skeleton relieves the other both are there for a moment, piece over piece: that counts once.
        const forma = [...new Set([...document.querySelectorAll(".ccr-skeleton-shimmer")].filter((e) => ve(e) && e.getBoundingClientRect().top > 66).map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.top)}:${Math.round(r.height)}`; }))].join(",");
        if (forma && w.__formas.at(-1) !== forma) w.__formas.push(forma);
        // The header is the real one from the first frame (QA 2026-12-23: a full-screen skeleton covered it): while the
        // body is a skeleton the bar already shows the section's name, and no skeleton piece sits in the header's row.
        if (forma) {
          if (![...document.querySelectorAll("[data-ccr-section-title], [data-panel-section-title]")].some((e) => ve(e) && !!e.textContent?.trim())) w.__sinTitulo += 1;
          if ([...document.querySelectorAll(".ccr-skeleton-shimmer")].some((e) => ve(e) && e.getBoundingClientRect().bottom <= 64)) w.__huesosArriba += 1;
        }
        w.__ruedas = Math.max(w.__ruedas, [...document.querySelectorAll(".animate-spin")].filter(ve).length);
        requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
    await lento(page, "**/api/pro/appointment-requests**", 1200);
    await lento(page, "**/api/support", 1200);
    await lento(page, "**/api/cv/documento", 1200);
    for (const [seccion, vacio] of Object.entries(listas)) {
      await page.goto(`/dashboard/profesional?tab=${seccion}`);
      await expect(vacio.filter({ visible: true })).toBeVisible({ timeout: 30_000 });
      expect(await page.evaluate(() => (window as unknown as { __formas: string[] }).__formas), seccion).toHaveLength(1);
      expect(await page.evaluate(() => { const w = window as unknown as { __sinTitulo: number; __huesosArriba: number }; return [w.__sinTitulo, w.__huesosArriba]; }), `${seccion}: header`).toEqual([0, 0]);
    }
    await page.goto("/registro/profesional");
    await expect(page.getByText("Número de identificación").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => (window as unknown as { __ruedas: number }).__ruedas)).toBe(0);
  } finally { await cleanupDisposableAccount(cuenta); }
});

// The two pages between signing in and the panel: an existing account saw a blank page at /onboarding, and
// /completar-perfil turned a wheel on an empty screen.
test("después de entrar no hay pantalla en blanco ni rueda: /onboarding y /completar-perfil", async ({ page: pestana, context, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321", "local stack only");
  test.setTimeout(150_000);
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "una-carga-entrar" });
    await entrar(context, baseURL!, cuenta);
    await pestana.goto("/completar-perfil"); await expect(pestana.locator('input[type="tel"]')).toBeVisible({ timeout: 60_000 }); // compiled first
    await pestana.goto("/onboarding"); await pestana.waitForURL(/\/dashboard\//, { timeout: 60_000 });
    let soltar = () => {};
    const retenido = new Promise<void>((ok) => { soltar = ok; });
    await context.route("**/api/me/profile", async (r) => { await retenido; await r.continue().catch(() => {}); });
    // Each one in its own tab: leaving /onboarding cuts its held question, and in Safari it answered by going to the panel over the next page.
    const otra = await context.newPage();
    try {
      for (const [ruta, page] of [["/onboarding", otra], ["/completar-perfil", pestana]] as const) {
        await page.goto(ruta);
        await expect(page.locator(".ccr-skeleton-shimmer").filter({ visible: true }).first(), ruta).toBeVisible({ timeout: 15_000 });
        await expect(page.locator(".animate-spin").filter({ visible: true }), ruta).toHaveCount(0);
      }
    } finally { soltar(); }
    await expect(pestana.locator('input[type="tel"]')).toBeVisible({ timeout: 30_000 });
  } finally { await cleanupDisposableAccount(cuenta); }
});
