import { createServerClient } from "@supabase/ssr";
import { expect, test, type Page } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { canRunSeededRegression } from "./seed";

// Report of 2026-12-22: a verified professional opened «Ofrecer mis servicios», saw step 1 asking for the business name and
// the page jumped. Someone who already offers services goes to the panel and never sees the form, with a bad signal too.
test.skip(!canRunSeededRegression(), "Needs the regression database (admin key).");
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function signIn(page: Page, baseURL: string, account: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => { await page.context().addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const }))); } } });
  expect((await auth.auth.signInWithPassword({ email: account.email, password: account.password })).error).toBeNull();
}
/** Notes every moment the form is on screen, from the first paint. */
const watchForm = (page: Page) => page.addInitScript(() => {
  const look = () => { if (document.querySelector("form input, input[name]") && location.pathname.includes("/registro/profesional")) sessionStorage.setItem("saw-form", "1"); requestAnimationFrame(look); };
  look();
});
const LOOKUP = /\/rest\/v1\/professionals\?select=id&profile_id/;

for (const signal of ["good", "slow", "failing"] as const) {
  test(`a professional never sees the registration form (${signal} connection)`, async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    const account = await createDisposableAccount({ prefix: `ya-pro-${signal}`, professional: true });
    try {
      await signIn(page, baseURL!, account);
      await watchForm(page);
      let lookups = 0;
      await page.route(LOOKUP, async (route) => {
        lookups += 1;
        if (signal === "slow") await new Promise((r) => setTimeout(r, 2_500));
        if (signal === "failing") return route.abort("failed");
        return route.continue();
      });
      await page.goto("/registro/profesional", { waitUntil: "domcontentloaded" });
      await page.waitForURL(/\/dashboard\/profesional/, { timeout: 40_000 });
      expect(lookups).toBeGreaterThan(0);
      expect(await page.evaluate(() => sessionStorage.getItem("saw-form"))).toBeNull();
    } finally { await cleanupDisposableAccount(account); }
  });
}

test("a client still gets the form", async ({ page, baseURL }) => {
  const account = await createDisposableAccount({ prefix: "ya-pro-cliente" });
  try {
    await signIn(page, baseURL!, account);
    await page.goto("/registro/profesional", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#registro-nombre-negocio")).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/registro\/profesional/);
  } finally { await cleanupDisposableAccount(account); }
});
