import { expect, test, type Page } from "playwright/test";
import { gotoOK, loginAs } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/**
 * The top bar always answers (owner 2026-12-23: in Mi panel the menu, the bell and the logo stopped answering).
 * Walks the panel the way a person does, quickly and with the arrow and the gesture, and after every step the control
 * under the finger must be the one that is drawn there; the menu must open and close.
 */
const PRO = E2E_USERS.professional;

async function app(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "ccr_platform", value: "native", url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, "Capacitor", { configurable: true, get: () => bridge, set: (value) => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

/** Controls drawn in the top bar whose centre belongs to something else, and anything left locked on the page. */
const tapados = (page: Page) => page.evaluate(() => {
  const mal: string[] = [];
  const cabeceras = [...document.querySelectorAll<HTMLElement>("header.ccr-app-header, .ccr-cabecera-pegada")].filter((h) => h.getClientRects().length && getComputedStyle(h).visibility !== "hidden" && h.getBoundingClientRect().top < 80 && h.getBoundingClientRect().bottom > 0);
  for (const h of cabeceras) for (const el of h.querySelectorAll<HTMLElement>("a[href], button")) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width < 8 || r.height < 8 || r.bottom < 4 || r.left < 0 || r.right > innerWidth || s.visibility === "hidden" || s.opacity === "0" || (el as HTMLButtonElement).disabled) continue;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !(top === el || el.contains(top) || top.contains(el) && top.tagName === "A")) mal.push(`${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 30)} <- ${top?.tagName}.${String((top as HTMLElement)?.className).slice(0, 90)}`);
  }
  if (getComputedStyle(document.body).pointerEvents === "none") mal.push("body pointer-events:none");
  if (document.body.style.position === "fixed" && !document.querySelector(".ccr-menu-abierto, [role=dialog][data-state=open], .app-modal-screen")) mal.push("body locked");
  return mal;
});

for (const modo of ["app", "web"] as const) {
  test(`@seeded the top bar of Mi panel always answers (${modo})`, async ({ page, baseURL }) => {
    test.skip(!canRunSeededRegression(), "Needs the regression accounts.");
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    if (modo === "app") await app(page, baseURL!);
    await loginAs(page, PRO.email, PRO.password);
    // As a page opened from the site itself: an address from nowhere is the app's launch, and going back to it by history
    // loaded it again under the launch cover (the panel changes without loading a page).
    const referer = new URL("/", baseURL!).href;
    await page.goto("/dashboard/profesional?tab=home", { referer });
    const fallos: string[] = [];
    const revisar = async (donde: string) => { for (const f of await tapados(page)) fallos.push(`${donde}: ${f}`); };
    const menu = async (donde: string) => {
      const boton = page.locator("[data-ccr-menu-burger], [data-ccr-brand-menu]").filter({ visible: true }).first();
      if (!(await boton.count())) return;
      const abierto = page.locator(".ccr-menu-completo.ccr-menu-abierto");
      if (!(await boton.click({ timeout: 4_000 }).then(() => true, () => false))) { fallos.push(`${donde}: the menu button cannot be tapped`); return; }
      if (!(await abierto.waitFor({ timeout: 3_000 }).then(() => true, () => false))) { fallos.push(`${donde}: the menu does not open`); return; }
      await page.locator(".ccr-menu-abierto [data-menu-close]").click();
      await expect(abierto).toHaveCount(0);
      await page.waitForTimeout(350);
    };
    await expect(page.locator("header.ccr-app-header").filter({ visible: true }).first()).toBeVisible();
    await page.waitForTimeout(1_500);
    await revisar("start"); await menu("start");

    for (const tab of ["profile", "services", "photos", "quotes", "cv", "carta", "jobs", "offers", "soporte", "tools", "saved"]) {
      const fila = page.locator(`main [data-panel-tab="${tab}"], main a[href*="tab=${tab}"]`).filter({ visible: true }).first();
      if (await fila.count()) await fila.click().catch(() => {}); else await page.goto(`/dashboard/profesional?tab=${tab}`, { referer });
      await page.waitForTimeout(450);
      await revisar(`${tab}, just opened`);
      await page.waitForTimeout(1_300);
      await revisar(tab);
      const flecha = page.locator("[data-ccr-section-back], [data-native-back]").filter({ visible: true }).first();
      if (await flecha.count()) await flecha.click({ timeout: 4_000 }).catch(() => fallos.push(`${tab}: the arrow cannot be tapped`)); else await page.goBack();
      // The screens cross-fade for 200-240 ms and the browser takes no taps meanwhile (a second tap would go back twice).
      await page.waitForTimeout(450);
      await revisar(`back from ${tab}, at once`);
      await page.waitForTimeout(900);
      await revisar(`back from ${tab}`); await menu(`back from ${tab}`);
    }
    expect(fallos.join("\n"), "every control of the top bar can be tapped").toBe("");
  });
}

/** What a person does over the panel: windows, sheets, the bell, coming back to the app, quick repeated taps. */
for (const modo of ["app", "web"] as const) {
  test(`@seeded the top bar answers after windows, sheets and coming back (${modo})`, async ({ page, baseURL }) => {
    test.skip(!canRunSeededRegression(), "Needs the regression accounts.");
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 390, height: 844 });
    if (modo === "app") await app(page, baseURL!);
    await loginAs(page, PRO.email, PRO.password);
    await gotoOK(page, "/dashboard/profesional?tab=home");
    await expect(page.locator("header.ccr-app-header").filter({ visible: true }).first()).toBeVisible();
    await page.waitForTimeout(1_200);
    const fallos: string[] = [], hechos: string[] = [];
    const visible = (css: string) => page.locator(css).filter({ visible: true }).first();
    const abierto = page.locator(".ccr-menu-completo.ccr-menu-abierto");
    const comprobar = async (donde: string) => {
      hechos.push(donde);
      await page.waitForTimeout(450);
      for (const x of await tapados(page)) fallos.push(`${donde}: ${x}`);
      const boton = visible("[data-ccr-menu-burger], [data-ccr-brand-menu]");
      if (!(await boton.count())) { fallos.push(`${donde}: no menu button on ${page.url()}`); return; }
      await boton.click({ timeout: 4_000 }).catch(() => fallos.push(`${donde}: the menu button cannot be tapped`));
      if (!(await abierto.waitFor({ timeout: 3_000 }).then(() => true, () => false))) { fallos.push(`${donde}: the menu does not open`); return; }
      await page.locator(".ccr-menu-abierto [data-menu-close]").click();
      await expect(abierto).toHaveCount(0);
    };
    const paso = async (nombre: string, hacer: () => Promise<unknown>) => { const ok = await hacer().then(() => true, (e) => { hechos.push(`${nombre} NOT DONE: ${String(e).split("\n")[0].slice(0, 120)}`); return false; }); if (ok) await comprobar(nombre); };
    const corto = { timeout: 4_000 };

    await paso("menu closed at once", async () => { await visible("[data-ccr-menu-burger], [data-ccr-brand-menu]").click(corto); await page.locator("[data-menu-close]").first().click(corto); });
    await paso("menu link to another tab of the panel", async () => {
      await visible("[data-ccr-menu-burger], [data-ccr-brand-menu]").click(corto);
      await page.locator('.ccr-menu-abierto a[href*="/dashboard/profesional"]').first().click(corto);
      await page.waitForTimeout(1_500); await gotoOK(page, "/dashboard/profesional?tab=home"); await page.waitForTimeout(900);
    });
    await paso("bell and back", async () => {
      await visible('header button[aria-label*="otificac"], header a[aria-label*="otificac"]').click(corto); await page.waitForTimeout(900);
      if (/notificaciones/.test(page.url())) await page.goBack(); else await page.keyboard.press("Escape");
      await page.waitForTimeout(900);
    });
    if (modo === "app") await paso("the + sheet", async () => {
      await visible(".ccr-native-bottom-nav button").click(corto); await expect(page.getByTestId("native-create-sheet")).toBeVisible(corto);
      await page.mouse.click(195, 120); await expect(page.getByTestId("native-create-sheet")).toHaveCount(0, corto);
    });
    await paso("coming back to the app", async () => page.evaluate(() => {
      for (const estado of ["hidden", "visible"]) { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado }); document.dispatchEvent(new Event("visibilitychange")); }
      window.dispatchEvent(new Event("focus"));
    }));
    await paso("coming back with the menu open", async () => {
      await visible("[data-ccr-menu-burger], [data-ccr-brand-menu]").click(corto); await abierto.waitFor(corto);
      await page.evaluate(() => { window.dispatchEvent(new Event("focus")); }); await page.locator(".ccr-menu-abierto [data-menu-close]").click(corto);
    });
    await paso("two sections tapped in a row", async () => {
      const filas = page.locator("main button, main a[href]").filter({ visible: true }); const n = await filas.count();
      await filas.nth(Math.min(2, n - 1)).click(corto); await page.waitForTimeout(30); await page.goBack(); await page.waitForTimeout(1_500);
      if (!/tab=home|profesional$/.test(page.url())) await gotoOK(page, "/dashboard/profesional?tab=home"); await page.waitForTimeout(700);
    });
    await paso("assistant and back", async () => {
      await visible('header [aria-label*="sistente"], .ccr-native-bottom-nav [aria-label*="sistente"]').click(corto); await page.waitForTimeout(1_200);
      if (/asistente/.test(page.url())) await page.goBack(); else await page.keyboard.press("Escape");
      await page.waitForTimeout(1_200);
    });
    test.info().annotations.push({ type: "steps", description: hechos.join(" | ") });
    console.log(modo, hechos.join(" | "));
    expect(fallos.join("\n"), "every control of the top bar can be tapped").toBe("");
  });
}

test("@seeded a tap on the menu button that produces no click is repeated by the page", async ({ page }) => {
  test.skip(!canRunSeededRegression(), "Needs the regression accounts.");
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, PRO.email, PRO.password);
  await gotoOK(page, "/dashboard/profesional?tab=home");
  const boton = page.locator("[data-ccr-menu-burger], [data-ccr-brand-menu]").filter({ visible: true }).first();
  await expect(boton).toBeVisible();
  await page.waitForTimeout(1_500);
  const aviso = page.waitForRequest((r) => r.url().includes("/api/client-error") && (r.postData() ?? "").includes("Top bar tap lost"));
  const toque = (conVentana: boolean) => boton.evaluate((el, tapada) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (tapada) { const v = document.createElement("div"); v.id = "qa-ventana"; v.style.cssText = "position:fixed;inset:0;z-index:99999"; document.body.append(v); }
    // The touch arrives at the page but no click follows, which is what the phone does when it fails.
    for (const tipo of ["pointerdown", "pointerup"]) document.body.dispatchEvent(new PointerEvent(tipo, { bubbles: true, pointerType: "touch", isPrimary: true, clientX: x, clientY: y }));
  }, conVentana);
  await toque(true);
  await page.waitForTimeout(900);
  await expect(page.locator(".ccr-menu-completo.ccr-menu-abierto"), "a window over the bar keeps its taps").toHaveCount(0);
  await page.evaluate(() => document.getElementById("qa-ventana")?.remove());
  await toque(false);
  await expect(page.locator(".ccr-menu-completo.ccr-menu-abierto")).toBeVisible({ timeout: 3_000 });
  await aviso;
});
