import { test, expect } from 'playwright/test';
import { gotoOK, waitForInteractivePage } from './helpers';

for (const locale of ['es', 'en'] as const) {
  test(`project fields explain that a client needs a professional (${locale})`, async ({ page }) => {
    await gotoOK(page, `${locale === 'en' ? '/en' : ''}/publicar-solicitud`);
    await waitForInteractivePage(page);
    await expect(page.locator('#publish-project-title')).toHaveText(locale === 'es' ? 'Cuéntenos qué necesita' : 'Tell us what you need');
    await expect(page.getByText(locale === 'es' ? 'Publique el trabajo que necesita para recibir contactos de profesionales.' : 'Post the work you need done so professionals can contact you.')).toHaveCount(0);
    await expect(page.getByRole('link', { name: locale === 'es' ? '¿Quiere ofrecer sus servicios? Agréguelos a su perfil.' : 'Want to offer your services? Add them to your profile.' })).toHaveCount(0);
    // One sentence first; whoever prefers it picks the service from the list (e7ae5b84, 2026-12-28).
    await expect(page.getByLabel(locale === 'es' ? '¿Qué necesita?' : 'What do you need?', { exact: true })).toBeVisible();
    await expect(page.getByText(locale === 'es' ? '¿Qué servicio necesita?' : 'What service do you need?')).toBeVisible();
    await expect(page.getByPlaceholder(locale === 'es' ? 'Ej.: Busco quien repare lavadora a domicilio en Grecia' : 'E.g. Looking for someone to repair a washing machine at home in Grecia')).toBeVisible();
    await expect(page.locator('[data-publicar-paso="1"]')).toBeVisible();
    // Nothing goes on without a service.
    await expect(page.getByRole('button', { name: locale === 'es' ? 'Siguiente' : 'Next', exact: true })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const locale of ['es', 'en'] as const) {
  test(`project board keeps its section name without the explanatory subtitle (${locale})`, async ({ page }) => {
    await gotoOK(page, `${locale === 'en' ? '/en' : ''}/solicitudes`);
    await waitForInteractivePage(page);
    await expect(page.getByText(locale === 'es' ? 'Trabajos que los clientes necesitan realizar' : 'Work that clients need done')).toHaveCount(0);
    await expect(page.getByRole('link', { name: locale === 'es' ? 'Publicar una solicitud' : 'Post a request', exact: true }).filter({ visible: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
