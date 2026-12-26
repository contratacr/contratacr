import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "playwright/test";
import { apiJson, gotoOK, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { canRunSeededRegression, regressionAdminClient } from "./seed";
import { completeAdminMfa } from "./admin-mfa-helper";

// What one account does on a device is seen on the other, and two accounts of one browser never share anything. The same with everything in
// Supabase and with the sessions, the bar and the notices in D1 (docs/infra/union-2026-12-26.md): there, E2E_COPY_WAIT_MS (75000) gives the copy
// the minute that it needs to know a new session. Without it, the accounts server would answer all of them.
const COPY_WAIT_MS = Number(process.env.E2E_COPY_WAIT_MS ?? 0);
const PHOTO = (color: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${color}"/></svg>`)}`;

const copied = (page: Page) => (COPY_WAIT_MS ? page.waitForTimeout(COPY_WAIT_MS) : Promise.resolve());
// Without a session /yo answers with the sign-in form, at the same address or at /login.
const signedOut = async (page: Page) => { await gotoOK(page, "/yo"); await expect(page.locator(".ccr-login-portada, main input[type=password]").filter({ visible: true }).first()).toBeVisible(); await expect(page.locator("[data-me-home]")).toHaveCount(0); };
const signedIn = async (page: Page) => { await gotoOK(page, "/yo"); await expect(page.locator("[data-me-home]")).toBeVisible(); };
const bar = async (page: Page) => ({
  photo: (await apiJson<{ profile?: { avatar_url: string | null } }>(page, "/api/me/profile?campos=avatar")).body.profile?.avatar_url,
  business: (await apiJson<{ professional?: { business_name: string | null } | null }>(page, "/api/me/professional?campos=resumen")).body.professional?.business_name ?? null,
});
async function otherDevice(browser: Browser, page: Page, account: DisposableAccount) {
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize(), storageState: undefined });
  const other = await context.newPage();
  await loginAs(other, account.email, account.password);
  return other;
}

test.describe("one account on two devices, two accounts on one browser", () => {
  test.skip(!canRunSeededRegression(), "Requires prepared ContrataCR/SG test fixtures.");
  test.setTimeout(150_000 + 3 * COPY_WAIT_MS);

  test("each account of the same browser sees its own photo and business", async ({ page }) => {
    const accounts: DisposableAccount[] = [];
    try {
      for (const [prefix, professional, color] of [["bar-one", true, "red"], ["bar-two", false, "blue"]] as const) {
        const account = await createDisposableAccount({ prefix, professional });
        accounts.push(account);
        const { error } = await regressionAdminClient().from("profiles").update({ avatar_url: PHOTO(color) }).eq("id", account.id);
        expect(error).toBeNull();
      }
      const [one, two] = accounts;
      await loginAs(page, one.email, one.password);
      await copied(page);
      expect(await bar(page)).toEqual({ photo: PHOTO("red"), business: one.businessName });
      // Out by the button, not by clearing the cookies: what the account leaves behind is part of the check.
      await gotoOK(page, "/yo");
      await waitForInteractivePage(page);
      await page.locator("[data-me-home]").getByRole("button", { name: /^Salir$/ }).click({ noWaitAfter: true });
      await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
      await signedOut(page);
      await loginAs(page, two.email, two.password);
      expect(await bar(page)).toEqual({ photo: PHOTO("blue"), business: null });
      await copied(page);
      expect(await bar(page)).toEqual({ photo: PHOTO("blue"), business: null });
      // A change of the account itself is seen at once.
      const saved = await page.evaluate(async (avatar_url) => (await fetch("/api/me/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values: { avatar_url } }) })).status, PHOTO("green"));
      expect(saved).toBe(200);
      expect((await bar(page)).photo).toBe(PHOTO("green"));
    } finally {
      for (const account of accounts) await cleanupDisposableAccount(account);
    }
  });

  test("closing the account on one device signs out the other at the next page", async ({ page, browser }) => {
    let account: DisposableAccount | undefined, other: Page | undefined;
    try {
      account = await createDisposableAccount({ prefix: "closed-elsewhere" });
      await loginAs(page, account.email, account.password);
      other = await otherDevice(browser, page, account);
      await copied(page);
      await signedIn(other);
      const closed = await page.evaluate(async () => (await fetch("/api/account/disable", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "disable", reason: "Regression" }) })).status);
      expect(closed).toBe(200);
      // The session is still open, but the account is not: nothing of it is painted or answered.
      await gotoOK(other, "/");
      await expect(other.locator("[data-account-menu-button], [data-menu-account]").filter({ visible: true })).toHaveCount(0);
      expect((await other.request.post("/api/saved", { data: {} })).status()).toBeGreaterThanOrEqual(400);
    } finally {
      await other?.context().close();
      await cleanupDisposableAccount(account);
    }
  });

  test("a new password signs out the other device", async ({ page, browser }) => {
    let account: DisposableAccount | undefined, other: Page | undefined;
    try {
      account = await createDisposableAccount({ prefix: "password-elsewhere" });
      const next = `Changed!${Date.now()}aA1`;
      await loginAs(page, account.email, account.password);
      other = await otherDevice(browser, page, account);
      await copied(page);
      await signedIn(other);
      await gotoOK(page, "/en/dashboard/profesional?tab=cuenta&mode=use");
      await page.getByRole("button", { name: /Change password/i }).filter({ visible: true }).click();
      await page.getByPlaceholder(/Current password/i).fill(account.password);
      await page.getByPlaceholder(/^New password/i).fill(next);
      await page.getByPlaceholder(/Repeat (?:the )?new password|Confirm password/i).fill(next);
      await page.getByRole("button", { name: /Save password/i }).filter({ visible: true }).click();
      await expect(page.getByPlaceholder(/Current password/i)).toBeHidden({ timeout: 15_000 });
      await signedOut(other);
      await signedIn(page);
    } finally {
      await other?.context().close();
      await cleanupDisposableAccount(account);
    }
  });

  test("a second factor added on one device is missing on the other", async ({ page, browser }) => {
    let account: DisposableAccount | undefined, other: Page | undefined;
    try {
      account = await createDisposableAccount({ prefix: "factor-elsewhere" });
      await loginAs(page, account.email, account.password);
      other = await otherDevice(browser, page, account);
      await copied(page);
      await signedIn(other);
      await gotoOK(page, "/dashboard/profesional?tab=cuenta");
      const security = page.locator("[data-account-mfa]");
      await security.getByRole("button", { name: "Activar", exact: true }).click();
      await completeAdminMfa(page, account.email, false);
      await expect(security.getByText("Activada", { exact: true })).toBeVisible();
      // The accounts server closes the sessions without it, or they are asked for it: never again as before.
      expect([401, 403]).toContain((await other.request.get("/api/direct-chat")).status());
      await gotoOK(other, "/yo");
      await expect(other.locator("[data-me-home]").filter({ visible: true })).toHaveCount(0);
      expect((await page.request.get("/api/direct-chat")).status()).toBe(200);
    } finally {
      await other?.context().close();
      await cleanupDisposableAccount(account);
    }
  });

  test("the recovery link of the e-mail signs out the other device", async ({ page, browser }) => {
    let account: DisposableAccount | undefined, other: Page | undefined;
    try {
      account = await createDisposableAccount({ prefix: "recovery-elsewhere" });
      await loginAs(page, account.email, account.password);
      other = await otherDevice(browser, page, account);
      await copied(page);
      await signedIn(other);
      // The token that the e-mail would carry, without a mailbox (as auth-support.spec.ts).
      const { data: link, error } = await regressionAdminClient().auth.admin.generateLink({ type: "recovery", email: account.email });
      if (error) throw error;
      const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: verified, error: verifyError } = await anon.auth.verifyOtp({ type: "recovery", token_hash: link.properties!.hashed_token });
      if (verifyError) throw verifyError;
      await resetAuth(page);
      await page.goto(`/reset-password#access_token=${verified.session!.access_token}&refresh_token=${verified.session!.refresh_token}&type=recovery`);
      const next = `Recovered!${Date.now()}aA1`;
      const fields = page.locator('main input[type="password"]');
      await fields.first().fill(next);
      await fields.nth(1).fill(next);
      await page.locator("main").getByRole("button", { name: /Guardar|Actualizar|Cambiar/ }).first().click();
      await expect(fields).toHaveCount(0, { timeout: 20_000 });
      await signedOut(other);
    } finally {
      await other?.context().close();
      await cleanupDisposableAccount(account);
    }
  });

  test("who stops being an administrator loses the panel at once", async ({ page }) => {
    let account: DisposableAccount | undefined;
    try {
      account = await createDisposableAccount({ prefix: "admin-removed", admin: true });
      await loginAs(page, account.email, account.password, { adminMfa: false });
      await gotoOK(page, "/admin");
      await completeAdminMfa(page, account.email);
      expect((await page.request.get("/api/admin/pending-counts")).status()).toBe(200);
      await copied(page);
      const { error } = await regressionAdminClient().from("profiles").update({ role: "client" }).eq("id", account.id);
      expect(error).toBeNull();
      expect([401, 403]).toContain((await page.request.get("/api/admin/pending-counts")).status());
    } finally {
      await cleanupDisposableAccount(account);
    }
  });
});
