import { test, expect } from 'playwright/test';
import { loginAs, waitForInteractivePage } from './helpers';
import { canRunSeededRegression } from './seed';
import { createDisposableAccount, cleanupDisposableAccount } from './disposable-account';

// Owner 2026-12-27: «no reaccionó a la primera, tengo que volverlo a cliquear». While the change of screen is animated, a tap lands on
// <html> and the row under the finger never heard of it. One single tap, as soon as the row is on screen, has to open it.
test('one tap opens a section of Mi panel even while the screen is still changing', async ({ page, context, baseURL }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Touch screens');
  test.skip(!canRunSeededRegression(), 'Isolated TEST account required');
  test.setTimeout(110_000);
  await context.addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL! }]);
  await page.addInitScript(() => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const w = window as unknown as { __toques: string[] }; w.__toques = [];
    addEventListener('touchstart', e => w.__toques.push((e.target as Element).tagName), { capture: true, passive: true });
    addEventListener('click', e => w.__toques.push('click ' + (e.target as Element).tagName), true);
  });
  const account = await createDisposableAccount({ prefix: 'toques' });
  const perdidos: string[] = []; let durante = 0;
  try {
    await loginAs(page, account.email, account.password);
    for (const tab of ['sent_projects', 'applications', 'tools']) for (const espera of [0, 90, 200, 400]) {
      await page.goto('/ayuda'); await waitForInteractivePage(page);
      await page.evaluate(() => { const a = document.createElement('a'); a.href = '/dashboard/profesional'; a.textContent = 'x'; document.body.append(a); a.click(); });
      const punto = await page.waitForFunction(id => {
        const fila = [...document.querySelectorAll(`[data-testid="${id}"]`)].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top > 0 && r.bottom < innerHeight - 90; });
        if (!fila) return null; const r = fila.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];
      }, `panel-tab-${tab}`, { polling: 'raf' }).then(h => h.jsonValue()) as number[];
      if (espera) await page.waitForTimeout(espera);
      await page.evaluate(() => { (window as unknown as { __toques: string[] }).__toques.length = 0; });
      await page.touchscreen.tap(punto[0], punto[1]);
      const abrio = await page.waitForURL(u => u.searchParams.get('tab') === tab, { timeout: 4000 }).then(() => true, () => false);
      const visto = await page.evaluate(() => (window as unknown as { __toques: string[] }).__toques.slice());
      if (visto[0] === 'HTML') durante++;
      if (!abrio) perdidos.push(`${tab} ${espera} ms: ${visto.join(', ')}`);
      expect(visto.filter(x => x.startsWith('click')).length, 'one tap is one click').toBeLessThanOrEqual(1);
    }
  } finally { await cleanupDisposableAccount(account); }
  console.log('taps during the change of screen:', durante);
  expect(perdidos).toEqual([]);
});
