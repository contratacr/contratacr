import { test, expect, type Page } from "playwright/test";
import { createDisposableAccount, cleanupDisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";

// Owner 2026-12-30: «la primera vez que logueo y entra a mi panel hay parpadeo de muchas cosas». Signing in with nothing saved, on a
// slow network: every frame of Mi panel that shows its rows must be the same one, and the identity card of the skeleton must be as tall as the real one.
type Seen = { states: string[]; skeleton: number | null; card: number | null };
const watch = () => {
  const seen: Seen = { states: [], skeleton: null, card: null };
  const bottom = (selector: string) => { const el = [...document.querySelectorAll(selector)].find((one) => one.getClientRects().length); return el ? Math.round(el.getBoundingClientRect().bottom) : null; };
  (window as unknown as { __panel: Seen }).__panel = seen;
  const look = () => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid^="panel-tab-"]')].filter((el) => el.getClientRects().length);
    if (!rows.length) seen.skeleton = bottom("[data-panel-skeleton-card]") ?? seen.skeleton;
    if (rows.length) {
      seen.card ??= bottom("[data-dashboard-identity-card]");
      const state = [...document.querySelectorAll<HTMLElement>('[data-testid="dashboard-identity-name"], [data-testid="dashboard-identity-actions"], [data-testid^="dashboard-mobile-"], [data-testid^="panel-tab-"], [data-panel-instant]')]
        .filter((el) => el.getClientRects().length)
        .map((el) => `${el.dataset.testid ?? "instant"}:${el.innerText.replace(/\s+/g, " ").trim()}@${Math.round(el.getBoundingClientRect().top)}`).join(" | ");
      if (state !== seen.states.at(-1)) seen.states.push(state);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};

async function slow(page: Page) {
  await page.route((url) => url.pathname.startsWith("/api/") || url.pathname.startsWith("/rest/") || url.pathname.startsWith("/auth/v1/"), async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue().catch(() => {});
  });
}

test.use({ serviceWorkers: "block" });
for (const app of [false, true]) for (const professional of [true, false]) {
  test(`The first entry to Mi panel after signing in is painted once (${app ? "app" : "browser"}, ${professional ? "professional" : "client"})`, async ({ page, baseURL }, info) => {
    test.skip(info.project.name.includes("desktop"), "Mi panel of a phone.");
    test.setTimeout(150_000);
    const account = await createDisposableAccount({ prefix: "primer-ingreso", professional });
    try {
      // A name of one line, like most: the skeleton cannot know how long it is.
      const db = regressionAdminClient();
      await db.from("profiles").update({ full_name: "Ana Mora" }).eq("id", account.id).throwOnError();
      if (professional) await db.from("professionals").update({ business_name: "Redes Sur" }).eq("profile_id", account.id).throwOnError();
      if (app) {
        await page.context().addCookies([{ name: "ccr_platform", value: "native", url: baseURL! }]);
        await page.addInitScript(() => localStorage.setItem("ccr:native-first-run-onboarding:v12", "1"));
      }
      await page.addInitScript(watch);
      await page.goto("/login");
      await page.locator('input[type="email"]').fill(account.email);
      await page.locator('input[type="password"]').fill(account.password);
      await slow(page);
      await page.locator('form:has(input[type="password"]) button[type="submit"]').click();
      await expect(page).toHaveURL(/\/dashboard\/profesional/, { timeout: 60_000 });
      await expect(page.getByTestId("dashboard-identity-name")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(6_000);
      const seen = await page.evaluate(() => (window as unknown as { __panel: Seen }).__panel);
      expect(seen.states, seen.states.join("\n")).toHaveLength(1);
      if (seen.skeleton !== null) expect(Math.abs(seen.skeleton - seen.card!), "the foot of the skeleton card and of the real one").toBeLessThanOrEqual(8);

      // Entering without the sign-in screen and with nothing saved in the tab: names and labels still appear once.
      await page.evaluate(() => sessionStorage.clear());
      await page.goto("/dashboard/profesional");
      await expect(page.getByTestId("dashboard-identity-name")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(5_000);
      const cold = await page.evaluate(() => (window as unknown as { __panel: Seen }).__panel);
      const named = cold.states.filter((state) => state.includes("dashboard-identity-name"));
      expect(new Set(named.map((state) => state.match(/dashboard-identity-name:[^|]*/)![0])).size, cold.states.join("\n")).toBe(1);
      expect(cold.states.join("\n")).not.toContain(professional ? "Mis empleos" : "\u0000");
    } finally {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await cleanupDisposableAccount(account);
    }
  });
}
