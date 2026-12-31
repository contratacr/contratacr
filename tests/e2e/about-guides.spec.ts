import { test, expect } from 'playwright/test';
import { gotoOK, waitForInteractivePage } from './helpers';

test('about pages explain the four sections and help topics open their answers', async ({ page }) => {
  await gotoOK(page, '/como-funciona');
  const main = page.locator('main');
  for (const href of ['/servicios', '/solicitudes', '/empleos', '/promociones', '/cotizar']) {
    await expect(main.locator(`a[href="${href}"]`)).toBeVisible();
  }
  await expect(main).toContainText('Compare las propuestas');
  await expect(main).toContainText('Su teléfono se mantiene privado');
  await gotoOK(page, '/ayuda');
  await waitForInteractivePage(page);
  await page.getByRole('navigation', {name:'Elija un tema'}).getByRole('button', {name:'Solicitudes',exact:true}).click();
  await expect(page.locator('#faq-answer-6')).toBeVisible();
  await expect(page.locator('#faq-answer-6')).toContainText('Puede hacerlo con cualquier cuenta y es gratis');
  await expect(page.locator('#faq-answer-3')).toBeHidden();
  await page.getByRole('navigation', {name:'Elija un tema'}).getByRole('button', {name:'Descargar la app',exact:true}).click();
  await page.getByRole('button', {name:'Ver opciones de descarga',exact:true}).click();
  await expect(page.locator('#descargar-app')).toBeInViewport();
  for (const route of ['/mejorar-mi-perfil','/soporte','/en/como-funciona','/en/ayuda']) {
    await gotoOK(page, route);
    await expect(page.locator('main h1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('phone menu: every option of «Herramientas» and «Ayuda y soporte» has its icon and opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoOK(page, '/');
  await waitForInteractivePage(page);
  await page.getByRole('button', { name: 'Abrir menú' }).filter({ visible: true }).first().click();
  // With Pro on for everyone «Herramientas» is one row to its page, without options.
  const tools = page.locator('button[data-testid="menu-herramientas"]');
  if (await tools.count()) await tools.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ayuda y soporte', exact: true }).click();
  const rows = page.locator('.ccr-menu-sub-fila').filter({ visible: true });
  expect(await rows.count()).toBeGreaterThanOrEqual(4);
  const hrefs: string[] = [];
  for (const row of await rows.all()) {
    await expect(row.locator('svg')).toHaveCount(1);
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Instagram is a link inside its row and leaves the site: its address is checked, not fetched.
    const href = await row.getAttribute('href');
    if (href) hrefs.push(href);
    else await expect(row.getByRole('link', { name: 'Instagram', exact: true })).toHaveAttribute('href', 'https://www.instagram.com/contratacr/');
  }
  for (const href of hrefs) {
    const response = await page.request.get(href);
    expect(response.status(), href).toBeLessThan(400);
  }
});
