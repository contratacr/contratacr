import { test, expect } from 'playwright/test';
import { createDisposableAccount, cleanupDisposableAccount } from './disposable-account';
import { gotoOK, loginAs } from './helpers';
import { NATIVE_ONBOARDING_COMPLETED_KEY } from '@/lib/mobile-onboarding';

// Owner 2026-12-22: every step of «Complete su perfil» opened from the list goes back to the list, by the arrow and by the
// phone's own back gesture, also when the step is opened a second time.
test('every profile step returns to the list it was opened from', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const account = await createDisposableAccount({ prefix: 'completion-return', professional: true });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL! }]);
    await page.addInitScript(key => localStorage.setItem(key, '1'), NATIVE_ONBOARDING_COMPLETED_KEY);
    await loginAs(page, account.email, account.password);
    await gotoOK(page, '/es/dashboard/profesional?mode=offer&tab=completion');
    const steps = page.locator('[data-completion-step]');
    await expect(steps.first()).toBeVisible();
    const keys = (await steps.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-completion-step')!))).filter(key => key !== 'reviews');
    expect(keys).toContain('hours');
    const failed: string[] = [];
    for (const how of ['arrow', 'gesture'] as const) for (const key of keys) {
      await page.locator(`[data-completion-step="${key}"]`).click();
      await expect(page.locator('[data-dashboard-current="completion"]')).toHaveCount(0);
      await page.waitForTimeout(500);
      if (how === 'gesture') await page.goBack();
      else {
        // A service step opens a full-screen window with its own arrow; the others use the header's.
        const ownArrow = page.getByRole('dialog').filter({ hasText: 'Editar información' }).getByRole('button').first();
        const back = await ownArrow.count() ? ownArrow : page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({ visible: true });
        if (await back.count()) await back.first().click({ timeout: 3_000 }).catch(() => failed.push(`${how} ${key}: covered`));
        else failed.push(`${how} ${key}: no arrow`);
      }
      await page.waitForTimeout(600);
      if (!(await page.locator(`[data-completion-step="${key}"]`).isVisible())) {
        failed.push(`${how} ${key}: ${new URL(page.url()).search} ${await page.locator('[data-dashboard-current]').first().getAttribute('data-dashboard-current').catch(() => '?')}`);
        await gotoOK(page, '/es/dashboard/profesional?mode=offer&tab=completion');
        await expect(steps.first()).toBeVisible();
      }
    }
    expect(failed).toEqual([]);
  } finally { await cleanupDisposableAccount(account); }
});
