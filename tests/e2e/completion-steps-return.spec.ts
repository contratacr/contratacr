import { test, expect, type Page } from 'playwright/test';
import { createDisposableAccount, cleanupDisposableAccount, type DisposableAccount } from './disposable-account';
import { gotoOK, loginAs } from './helpers';
import { regressionAdminClient } from './seed';
import { NATIVE_ONBOARDING_COMPLETED_KEY } from '@/lib/mobile-onboarding';

// Owner 2026-12-22 and 2026-12-31: «Complete su perfil» asks only for what a client needs to find and write to someone.
// Every step opened from the list goes back to it, by the arrow, by the phone's back gesture and by saving.
const STEPS = ['photo', 'whatsapp', 'location', 'services', 'bio'];
const LIST = '/es/dashboard/profesional?mode=offer&tab=completion';

async function newProvider(): Promise<DisposableAccount> {
  const account = await createDisposableAccount({ prefix: 'completion-return', professional: true });
  const db = regressionAdminClient();
  await db.from('professionals').update({ bio: '', whatsapp: '', workplaces: [], services: [], canton_id: null, provincia_id: null, coverage_areas: [], coverage_country: false }).eq('id', account.professionalId!).throwOnError();
  await db.from('profiles').update({ avatar_url: null }).eq('id', account.id).throwOnError();
  return account;
}

async function asPhoneApp(page: Page, baseURL: string, account: DisposableAccount) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL }]);
  await page.addInitScript(key => localStorage.setItem(key, '1'), NATIVE_ONBOARDING_COMPLETED_KEY);
  await loginAs(page, account.email, account.password);
}

const step = (page: Page, key: string) => page.locator(`[data-completion-step="${key}"]`);
const listed = (page: Page) => page.locator('[data-completion-step]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-completion-step')));

test('every profile step returns to the list it was opened from', async ({ page, baseURL }) => {
  test.setTimeout(150_000);
  const account = await newProvider();
  try {
    await asPhoneApp(page, baseURL!, account);
    await gotoOK(page, LIST);
    await expect(step(page, 'photo')).toBeVisible();
    expect(await listed(page)).toEqual(STEPS);
    await expect(page.locator('[data-completion-progress]')).toHaveText('0 de 5 listos');
    const failed: string[] = [];
    for (const how of ['arrow', 'gesture'] as const) for (const key of STEPS) {
      await step(page, key).click();
      await expect(page.locator('[data-dashboard-current="completion"]')).toHaveCount(0);
      await page.waitForTimeout(500);
      if (how === 'gesture') await page.goBack();
      else {
        // The services step opens the full-screen picker, which has its own arrow; the others use the header's.
        const back = key === 'services' ? page.getByRole('dialog').last().getByRole('button').first()
          : page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({ visible: true });
        if (await back.count()) await back.first().click({ timeout: 3_000 }).catch(() => failed.push(`${how} ${key}: covered`));
        else failed.push(`${how} ${key}: no arrow`);
      }
      await page.waitForTimeout(600);
      if (!(await step(page, key).isVisible())) {
        failed.push(`${how} ${key}: ${new URL(page.url()).search}`);
        await gotoOK(page, LIST);
        await expect(step(page, 'photo')).toBeVisible();
      }
    }
    expect(failed).toEqual([]);
  } finally { await cleanupDisposableAccount(account); }
});

test('saving a step returns to the list without it, and back does not reopen the editor', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const account = await newProvider();
  try {
    await asPhoneApp(page, baseURL!, account);
    const dialog = () => page.getByRole('dialog').last();
    const pick = async (name: string) => page.getByRole('option', { name }).or(page.getByRole('button', { name, exact: true })).first().click();
    const fill: Record<string, () => Promise<void>> = {
      photo: async () => {
        await page.locator('input[type="file"]').first().setInputFiles('public/apple-touch-icon.png');
        await page.getByRole('button', { name: 'Usar foto' }).click();
        const save = page.getByTestId('profile-save-basic');
        await expect(save).toBeEnabled({ timeout: 20_000 });
        await save.click();
      },
      whatsapp: async () => {
        await page.locator('input[type="tel"]:visible').first().fill('88887777');
        await page.getByTestId('profile-save-contact').click();
      },
      location: async () => {
        await page.getByRole('switch').nth(1).click();
        await page.getByRole('button', { name: 'Elija una provincia' }).or(page.getByRole('combobox', { name: /provincia/i })).first().click();
        await pick('Alajuela');
        await page.getByRole('button', { name: 'Elija un cantón' }).or(page.getByRole('combobox', { name: /cant/i })).first().click();
        await pick('Atenas');
        await page.getByRole('button', { name: 'Agregar zona' }).click();
        await page.getByTestId('profile-save-location').click();
      },
      services: async () => {
        await page.getByRole('button', { name: /Reparaciones/ }).click();
        await dialog().getByRole('button').nth(1).click();
        await page.locator('[data-service-price-field] input').first().fill('12000');
        await dialog().getByText('Mes', { exact: true }).last().click();
        await pick('Enero');
        await dialog().getByRole('button', { name: /Guardar|Agregar|Listo|Continuar/ }).last().click();
      },
      bio: async () => {
        await page.locator('textarea:visible').first().fill('Reparo lavadoras y refrigeradoras en Atenas.');
        await page.getByTestId('profile-save-basic').click();
      },
    };
    await gotoOK(page, '/es/dashboard/profesional?mode=offer');
    await page.locator('[data-completion-bar]').click();
    for (const [index, key] of STEPS.entries()) {
      await step(page, key).click();
      await expect(page.locator('[data-dashboard-current="completion"]')).toHaveCount(0);
      await fill[key]();
      const rest = STEPS.slice(index + 1);
      if (rest.length) {
        await expect(page.locator('[data-dashboard-current="completion"]')).toBeVisible({ timeout: 20_000 });
        await expect.poll(() => listed(page), { message: key }).toEqual(rest);
        await expect(page.locator('[data-completion-progress]')).toHaveText(`${index + 1} de 5 listos`);
        // One step back is the panel, not the editor that was just saved.
        await page.goBack();
        await expect(page.locator('[data-completion-bar]'), key).toBeVisible();
        await page.locator('[data-completion-bar]').click();
        await expect(step(page, rest[0])).toBeVisible();
      } else {
        // Nothing left: the list and its bar are gone.
        await expect(page.locator('[data-completion-step]')).toHaveCount(0, { timeout: 20_000 });
        await expect(page.locator('[data-completion-bar]')).toHaveCount(0);
      }
    }
  } finally { await cleanupDisposableAccount(account); }
});
