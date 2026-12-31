import { test, expect, type Locator } from "playwright/test";
import { createDisposableAccount, cleanupDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";
import { loginAs, gotoOK, expectNoHorizontalOverflow, nombreEnLaFicha } from "./helpers";

// Count text lines, not the heading box: the inline check has its own height.
async function textLineCount(locator: Locator) {
  return locator.evaluate(root => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const tops: number[] = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) if (rect.width) tops.push(Math.round(rect.top));
    }
    // Inline links and the attached seal can shift text fragments by a
    // subpixel without creating another rendered line.
    const lines: number[] = [];
    for (const top of tops.sort((a, b) => a - b)) {
      if (!lines.some(line => Math.abs(line - top) <= 2)) lines.push(top);
    }
    return lines.length;
  });
}

// Everything painted (words and seal) inside the box. Not scrollWidth: the seal's invisible touch area (before:-inset-2) counts there.
const insideItsBox = (locator: Locator) => locator.evaluate(root => {
  const box = root.getBoundingClientRect();
  return [...root.querySelectorAll("*")].every(e => [...e.getClientRects()].every(r => r.left >= box.left - 0.5 && r.right <= box.right + 0.5));
});

test("panel and public profile share readable identity sizes and immediately adopt the saved official name", async ({ page }) => {
  test.setTimeout(120_000);
  let account: DisposableAccount | undefined;
  let releaseAuth: (() => void) | undefined;
  const oldName = "SEBASTIÁN ALEJANDRO FERNÁNDEZ RODRÍGUEZ";
  const newName = "MARÍA JOSÉ MONTENEGRO-QUIRÓS RODRÍGUEZ";
  try {
    account = await createDisposableAccount({ prefix: "identity-layout", professional: true });
    const db = regressionAdminClient();
    await db.from("profiles").update({ full_name: oldName }).eq("id", account.id).throwOnError();
    await db.auth.admin.updateUserById(account.id, { user_metadata: { full_name: oldName } });
    const { data: pro, error } = await db.from("professionals")
      .update({ business_name: null, is_banned: false, is_available: true, is_verified: true, verification_status: "verified", review_count: 1, rating_avg: 5 })
      .eq("id", account.professionalId!).select("slug").single();
    if (error) throw error;
    await loginAs(page, account.email, account.password);
    await gotoOK(page, "/dashboard/profesional?tab=home");
    const mobile = (page.viewportSize()?.width ?? 1280) < 640;
    const panelName = mobile ? page.getByTestId("dashboard-identity-name") : page.locator("h1[title]").filter({ visible: true });
    await expect(panelName).toHaveText("Sebastián Fernández");
    // The skeleton gives way over the finished panel: measure once it has gone.
    await expect(page.locator(".ccr-skeleton-shimmer").filter({ visible: true })).toHaveCount(0);
    const panelPhoto = page.getByRole("button", { name: "Editar mi perfil", exact: true });
    const before = { name: await panelName.boundingBox(), photo: await panelPhoto.boundingBox() };
    expect(before.photo!.width).toBe(mobile ? 72 : 88);
    await expect(panelName).toHaveCSS("font-size", mobile ? "17px" : "24px");
    expect(await insideItsBox(panelName)).toBe(true);
    const reviews = page.getByTestId("dashboard-identity-actions");
    expect((await reviews.boundingBox())!.y).toBeGreaterThanOrEqual(before.name!.y + before.name!.height);
    // A committed server result, with auth reconciliation deliberately delayed:
    // navbar and dashboard must use its name without waiting for that request.
    await db.from("profiles").update({ full_name: newName }).eq("id", account.id).throwOnError();
    await db.auth.admin.updateUserById(account.id, { user_metadata: { full_name: newName } });
    const heldAuth = new Promise<void>(resolve => { releaseAuth = resolve; });
    await page.route("**/auth/v1/user", async route => { await heldAuth; await route.continue(); });
    await page.evaluate(fullName => window.dispatchEvent(new CustomEvent("ccr:identity-updated", { detail: { fullName, verified: true } })), newName);
    await expect(panelName).toHaveText("María José Montenegro-Quirós");
    const accountTrigger = page.getByRole("button", { name: /María José Montenegro-Quirós/ }).filter({ visible: true });
    if ((page.viewportSize()?.width ?? 1280) >= 1024) {
      await expect(accountTrigger).toBeVisible();
    } else {
      await page.getByRole("button", { name: /abrir menú/i }).filter({ visible: true }).click();
      // The account block of the phone menu: the whole name, never shortened, and «Ir a Mi panel» (2026-12-30).
      await expect(page.locator("[data-menu-account-name]")).toHaveText("María José Montenegro-Quirós");
      await expect(page.locator("[data-menu-account]")).toContainText("Ir a Mi panel");
      await page.keyboard.press("Escape");
    }
    releaseAuth?.();
    await page.unroute("**/auth/v1/user");
    await expectNoHorizontalOverflow(page);
    if (mobile) {
      const original = page.viewportSize()!;
      await page.setViewportSize({ width: 600, height: original.height });
      await expect(panelName).toHaveText("María José Montenegro-Quirós");
      await expect.poll(() => textLineCount(panelName)).toBe(1);
      await page.setViewportSize({ width: 320, height: original.height });
      await expect(panelName).toHaveText("María José Montenegro-Quirós");
      expect(await insideItsBox(panelName)).toBe(true);
      const narrowName = await panelName.boundingBox();
      await expect.poll(() => textLineCount(panelName)).toBe(2);
      expect((await reviews.boundingBox())!.y).toBeGreaterThanOrEqual(narrowName!.y + narrowName!.height);
      await expectNoHorizontalOverflow(page);
      await page.setViewportSize(original);
    }
    await panelPhoto.locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]").screenshot({ path: test.info().outputPath("panel-identity-card.png") });
    await page.screenshot({ path: test.info().outputPath("panel-identity.png"), fullPage: true });
    await gotoOK(page, "/profesionales/" + pro.slug);
    // The profile opens with its cover (owner 2026-12-10 and 2026-12-11): the full name and a round photo over it, one step
    // bigger than the panel.
    const publicName = await nombreEnLaFicha(page);
    const nameBox = publicName.locator("xpath=..");
    const cover = page.locator("[data-cover-hero], [data-desktop-cover]").filter({ visible: true });
    await expect(publicName).toHaveText("María José Montenegro-Quirós Rodríguez");
    await expect(page.getByTestId("professional-profile-name").first()).toHaveText("María José Montenegro-Quirós Rodríguez");
    await expect(publicName).toHaveCSS("font-size", mobile ? "26px" : page.viewportSize()!.width >= 1280 ? "40px" : "34px");
    const avatar = cover.locator("[data-cover-avatar]");
    await expect(avatar).toBeVisible();
    const photo = await avatar.boundingBox();
    expect(photo?.width).toBe(mobile ? 68 : 88);
    expect(photo?.height).toBe(photo?.width);
    expect(await insideItsBox(nameBox)).toBe(true);
    await expectNoHorizontalOverflow(page);
    if (mobile) {
      const original = page.viewportSize()!;
      await page.setViewportSize({ width: 600, height: original.height });
      await expect(publicName).toHaveText("María José Montenegro-Quirós Rodríguez");
      await expect.poll(() => textLineCount(publicName)).toBe(1);
      await page.setViewportSize({ width: 320, height: original.height });
      await expect(publicName).toHaveText("María José Montenegro-Quirós Rodríguez");
      await expect.poll(() => textLineCount(publicName)).toBe(3);
      expect(await insideItsBox(nameBox)).toBe(true);
      await expectNoHorizontalOverflow(page);
      await page.setViewportSize(original);
    }
    const { data: canonical, error: canonicalError } = await db.from("profiles").select("full_name").eq("id", account.id).single();
    if (canonicalError) throw canonicalError;
    expect(canonical.full_name).toBe(newName);
    await cover.screenshot({ path: test.info().outputPath("public-identity-card.png") });
    await page.screenshot({ path: test.info().outputPath("public-identity.png"), fullPage: true });
  } finally {
    releaseAuth?.();
    await cleanupDisposableAccount(account);
  }
});
