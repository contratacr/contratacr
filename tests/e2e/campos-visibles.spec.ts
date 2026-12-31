import { test, expect, type Page } from 'playwright/test';
import { createDisposableAccount, cleanupDisposableAccount } from './disposable-account';
import { gotoOK, loginAs } from './helpers';
import { camposSinBorde } from './campos-visibles';

// Owner 2026-12-31: every field, menu, switch, upload zone and option is seen without touching it.
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1366, height: 900 };

async function allSeen(page: Page, where: string, least = 1) {
  await expect.poll(async () => (await camposSinBorde(page)).revisados, { message: `${where}: fields on screen` }).toBeGreaterThanOrEqual(least);
  expect((await camposSinBorde(page)).fallas, where).toEqual([]);
}

for (const [device, viewport] of [['phone', PHONE], ['computer', DESKTOP]] as const) {
  test(`fields of the panel and of sign-up draw their border (${device})`, async ({ page, browser, baseURL }) => {
    test.setTimeout(240_000);
    const account = await createDisposableAccount({ prefix: 'campos', professional: true });
    try {
      await page.setViewportSize(viewport);
      await loginAs(page, account.email, account.password);
      const panel = (tab: string) => `/es/dashboard/profesional?mode=offer&tab=${tab}`;
      for (const section of ['Datos básicos', 'Contacto', 'Enlaces públicos', 'Idiomas', 'Ubicación del servicio']) {
        await gotoOK(page, panel('profile'));
        await page.getByRole('button', { name: section }).filter({ visible: true }).first().click();
        await allSeen(page, section);
      }
      await gotoOK(page, panel('statistics'));
      await allSeen(page, 'statistics');
      await gotoOK(page, '/es/publicar-solicitud');
      await allSeen(page, 'publicar-solicitud', 3);
      await gotoOK(page, '/es/soporte');
      await allSeen(page, 'soporte', 4);
      await gotoOK(page, '/es/empleos');
      await allSeen(page, 'empleos');

      const visitor = await browser.newContext({ baseURL, viewport });
      try {
        const anonymous = await visitor.newPage();
        for (const path of ['/es/registro/cliente', '/es/registro/profesional', '/es/login']) {
          await gotoOK(anonymous, path);
          await allSeen(anonymous, path, 2);
        }
      } finally { await visitor.close(); }
    } finally { await cleanupDisposableAccount(account); }
  });
}

// The pale borders the screens use, on every kind of control, inside both panels: the rule is general, so a new screen that
// writes its field with one of these classes is covered too.
test('a pale field of any kind is darkened by the general rule', async ({ page }) => {
  await gotoOK(page, '/es/soporte');
  await page.evaluate(() => {
    const pale = ['border-[#d7e1ea]', 'border-[#e5e7eb]', 'border-gray-200', 'border-slate-200'];
    const controls = (b: string) => `
      <input type="text" class="rounded-xl border ${b}" aria-label="input ${b}">
      <textarea class="rounded-xl border ${b}" aria-label="textarea ${b}"></textarea>
      <select class="rounded-xl border ${b}" aria-label="select ${b}"><option>x</option></select>
      <button type="button" aria-haspopup="listbox" class="rounded-xl border ${b} h-11 w-40">menu ${b}</button>
      <div class="flex overflow-hidden rounded-xl border ${b}"><span>+506</span><input type="tel" class="border-0" aria-label="phone ${b}"></div>
      <label class="block h-11 rounded-xl border ${b}"><input type="radio" class="sr-only" aria-label="option ${b}">option</label>`;
    for (const wrap of ['data-negocio-panel', 'data-mi-panel']) {
      const host = document.createElement('div');
      host.setAttribute(wrap, '');
      host.innerHTML = `<div class="dashboard-section-content" id="muestra-${wrap}" style="background:#fff;padding:8px">${pale.map(controls).join('')}</div>`;
      document.body.prepend(host);
    }
  });
  for (const wrap of ['data-negocio-panel', 'data-mi-panel']) {
    const result = await camposSinBorde(page, `#muestra-${wrap}`);
    expect(result.revisados).toBeGreaterThanOrEqual(20);
    expect(result.fallas, wrap).toEqual([]);
  }
});
