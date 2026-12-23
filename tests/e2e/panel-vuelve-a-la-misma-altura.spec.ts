import { test, expect, type BrowserContext } from "playwright/test";
import { createServerClient } from "@supabase/ssr";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { gotoOK } from "./helpers";

// 2026-12-23: «Mi panel» on a phone. Opening a section from the bottom of the list and pressing «←» showed the top of the list
// again. The arrow and the browser's back return to the same height; every section still opens at its top.
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => { await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const }))); } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}

test("Mi panel en el teléfono vuelve a la misma altura de la lista", async ({ page, context, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321", "local stack only");
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 700 });
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "panel-altura", professional: true });
    await entrar(context, baseURL!, cuenta);
    await gotoOK(page, "/dashboard/profesional?tab=home");
    const fila = page.getByTestId("panel-tab-statistics").filter({ visible: true });
    await expect(fila).toBeVisible({ timeout: 30_000 });
    const altura = () => page.evaluate(() => Math.round(Math.max(window.scrollY, document.querySelector("main")?.scrollTop ?? 0)));
    for (const volver of ["flecha", "navegador"] as const) {
      // Every row fits on the screen from here; the exact height is what has to come back.
      // (A screen that just opened holds its top for 600 ms: that is over first.)
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.scrollTo({ top: 260, behavior: "instant" }));
      await page.waitForTimeout(200);
      expect(await altura()).toBe(260);
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="panel-tab-statistics"]')].find((e) => e.offsetParent)!.click());
      await expect(page).toHaveURL(/tab=statistics/);
      await expect.poll(altura).toBe(0);
      await page.waitForTimeout(700);
      if (volver === "flecha") await page.locator("[data-ccr-section-back]").filter({ visible: true }).first().click();
      else await page.goBack();
      await expect(fila).toBeVisible();
      await page.waitForTimeout(700);
      expect(await altura(), `al volver con ${volver}`).toBe(260);
    }
  } finally { await cleanupDisposableAccount(cuenta); }
});
