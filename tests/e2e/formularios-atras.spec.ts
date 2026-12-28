import { test, expect, type Page } from 'playwright/test';
import { cleanupDisposableAccount, createDisposableAccount } from './disposable-account';
import { canRunSeededRegression, regressionAdminClient } from './seed';
import { gotoOK, loginAs, waitForInteractivePage } from './helpers';

// Formularios por pasos: la flecha del formulario y el «atrás» del navegador suben UN paso; desde el primero se cierra (o se
// sale de la página); la equis, Escape y tocar fuera cierran todo de una vez y no dejan entradas que «no hacen nada»
// (src/lib/cerrar-con-atras.ts).

const enTelefono = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const profundidad = (page: Page) => page.evaluate(() => Number(history.state?.ccrCapa ?? 0));
const atras = (page: Page) => page.evaluate(() => history.back());
const adelante = (page: Page) => page.evaluate(() => history.forward());
const ruta = (page: Page) => new URL(page.url()).pathname;

/** Navegación dentro de la app: un enlace temporal, para que la pantalla anterior quede en el historial. */
async function ir(page: Page, href: string) {
  await page.evaluate((destino) => {
    const a = document.createElement('a');
    a.href = destino; a.id = 'qa-ir'; a.textContent = 'ir';
    a.style.cssText = 'position:fixed;top:200px;left:100px;z-index:2147483647;background:#fff;padding:20px';
    document.body.append(a);
  }, href);
  await page.click('#qa-ir');
  await expect.poll(() => ruta(page)).toBe(href.split('?')[0]);
  await page.evaluate(() => document.getElementById('qa-ir')?.remove());
  await waitForInteractivePage(page);
}
async function empezar(page: Page) {
  await page.addInitScript(() => localStorage.setItem('ccr:native-first-run-onboarding:v12', '1'));
  await gotoOK(page, '/empleos');
  await waitForInteractivePage(page);
}

test('Solicitar cotización: un paso por atrás y ninguna entrada de más al cerrar', async ({ page }) => {
  await empezar(page);
  await ir(page, '/profesionales/plomeria');
  const boton = page.locator('[data-solicitar-cotizacion]').filter({ visible: true }).first();
  if (!(await boton.waitFor({ timeout: 15_000 }).then(() => true, () => false))) test.skip(true, 'Sin profesionales de plomería en esta base.');
  const form = page.locator('[data-cotizacion-form]');
  const paso = (n: number) => expect(form).toHaveAttribute('data-cotizacion-paso', String(n));
  const hasta = async (n: number) => {
    for (let k = Number(await form.getAttribute('data-cotizacion-paso')); k < n; k++) {
      // Marcar no avanza: solo «Siguiente» (dueño, 2026-12-23).
      if (!(await form.locator('[aria-checked=true]').count())) await form.locator('[role=radio],[role=checkbox]').first().click();
      await page.waitForTimeout(400); await paso(k);
      await page.locator('[data-cotizacion-siguiente]').click(); await paso(k + 1);
    }
  };
  await boton.click(); await paso(1);
  // Coming from the search of a service, the service is not asked again (owner, 2026-12-24).
  await expect(form.locator('[data-cotizacion-servicios]')).toHaveCount(0);
  await hasta(3);
  await page.locator(enTelefono(page) ? '[data-native-back="modal"]' : '[data-cotizacion-atras]').click(); await paso(2);
  await expect(form.locator('[aria-checked=true]')).toHaveCount(1);
  await hasta(3);
  await atras(page); await paso(2); await atras(page); await paso(1);
  await atras(page); await expect(form).toHaveCount(0); expect(ruta(page)).toBe('/profesionales/plomeria');

  const cierres = [() => page.keyboard.press('Escape')];
  if (!enTelefono(page)) cierres.push(() => page.locator('[data-native-back="modal"]').click(), () => page.mouse.click(15, 450));
  for (const cerrar of cierres) {
    await boton.click(); await form.waitFor(); await hasta(3);
    await cerrar();
    await expect(form).toHaveCount(0); await expect.poll(() => profundidad(page)).toBe(0);
  }
  await adelante(page); await expect.poll(() => profundidad(page)).toBe(0); await expect(form).toHaveCount(0);

  // Cerrar y abrir otra página en el mismo toque: se llega, y un atrás vuelve a la lista.
  await boton.click(); await form.waitFor(); await hasta(3);
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.querySelector<HTMLAnchorElement>('a[href="/empleos"]')!.click();
  });
  await expect.poll(() => ruta(page)).toBe('/empleos');
  await waitForInteractivePage(page);
  await atras(page); await expect.poll(() => ruta(page)).toBe('/profesionales/plomeria'); await expect.poll(() => profundidad(page)).toBe(0);

  // Recargar con la ventana abierta tampoco deja nada.
  await boton.click(); await form.waitFor(); await page.reload(); await waitForInteractivePage(page);
  await expect.poll(() => profundidad(page)).toBe(0);
  await atras(page); await expect.poll(() => ruta(page)).toBe('/empleos');
});

test('Publicar solicitud: editar vuelve a la revisión y cerrar no reabre el formulario', async ({ page }) => {
  await empezar(page);
  await ir(page, '/solicitudes');
  const form = page.locator('[data-publicar-paso]');
  const actual = async () => Number(await form.getAttribute('data-publicar-paso'));
  const paso = (n: number) => expect(form).toHaveAttribute('data-publicar-paso', String(n));
  const siguiente = async () => {
    const n = await actual();
    const opciones = form.locator('[role=radio],[role=checkbox]');
    if (n > 1 && await opciones.count() && !(await form.locator('[aria-checked=true]').count())) await opciones.first().click();
    await page.locator('[data-publicar-siguiente]').click();
    await paso(n + 1);
  };
  const abrir = async () => { await ir(page, '/publicar-solicitud?categoria=plomeria'); await form.waitFor(); };
  await abrir();
  while (!(await page.locator('[data-resumen-editar]').count())) await siguiente();
  const revision = await actual();
  const editar = page.locator('[data-resumen-editar="donde"]');
  await editar.click(); await paso(revision - 2); await atras(page); await paso(revision);
  await adelante(page); await expect.poll(() => profundidad(page)).toBe(revision - 1); await paso(revision);
  await editar.click(); await paso(revision - 2); await page.locator('[data-publicar-siguiente]').click(); await paso(revision);
  for (let n = revision - 1; n >= 1; n--) { await atras(page); await paso(n); }
  await atras(page); await expect.poll(() => ruta(page)).toBe('/solicitudes');

  await abrir(); while (await actual() < 3) await siguiente();
  if (enTelefono(page)) await page.keyboard.press('Escape'); else await page.locator('[data-native-back="publish-project"]').click();
  await expect.poll(() => ruta(page)).toBe('/solicitudes');
  await atras(page); await expect.poll(() => ruta(page)).toBe('/empleos');
});

test('/cotizar: salir sin guardar vuelve a la página anterior y no deja el formulario detrás', async ({ page }) => {
  await empezar(page);
  await ir(page, '/solicitudes');
  await ir(page, '/cotizar');
  const ventana = page.getByRole('dialog').first();
  await ventana.locator('input[aria-required]').filter({ visible: true }).first().fill('Ana Prueba');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Salir sin guardar' }).click();
  await expect.poll(() => ruta(page)).toBe('/solicitudes');
  await atras(page); await expect.poll(() => ruta(page)).toBe('/empleos');
});

// QA 2026-12-23: en el editor de cotización «atrás» salía de la página desde cualquier paso. Ahora cada paso es una entrada.
test('/cotizar: atrás sube un paso; desde el primero pregunta y sale en un solo paso', async ({ page }) => {
  // WebKit skips an entry added without a tap (cerrar-con-atras.ts), and here nothing is tapped before.
  test.skip(test.info().project.name.startsWith('webkit'), 'On iPhone the entry waits for the first tap.');
  await empezar(page);
  await ir(page, '/solicitudes');
  await ir(page, '/cotizar');
  const ventana = page.getByRole('dialog').first();
  const paso = ventana.locator('[data-form-paso]');
  await expect(paso).toHaveAttribute('data-form-paso', 'cliente', { timeout: 20_000 });
  await expect.poll(() => profundidad(page)).toBe(1);
  await ventana.locator('input[aria-required]').filter({ visible: true }).first().fill('Ana Prueba');
  await ventana.locator('[data-pasos-siguiente]').click();
  await expect(paso).toHaveAttribute('data-form-paso', 'trabajo'); await expect.poll(() => profundidad(page)).toBe(2);
  // Chrome left the steps with no height after the first one.
  await expect(ventana.locator('[data-pasos-texto]')).toHaveText('Paso 2 de 4');
  const rayitas = ventana.locator('[data-pasos-progreso]');
  await expect(rayitas).toBeVisible();
  expect((await rayitas.boundingBox())!.height).toBeCloseTo(4, 0);
  await expect(ventana.locator('[data-form-paso-grupo]').filter({ visible: true }).first()).toBeVisible();
  await atras(page);
  await expect(paso).toHaveAttribute('data-form-paso', 'cliente'); expect(ruta(page)).toBe('/cotizar');
  await expect(ventana.locator('input[aria-required]').filter({ visible: true }).first()).toHaveValue('Ana Prueba');
  // «adelante» vuelve al paso que se dejó.
  await adelante(page); await expect(paso).toHaveAttribute('data-form-paso', 'trabajo');
  // On a phone the arrow of the header is the form's own «Atrás».
  await ((page.viewportSize()?.width ?? 0) < 640 ? ventana.getByRole('button', { name: 'Cerrar' }) : ventana.locator('[data-pasos-atras]')).click();
  await expect(paso).toHaveAttribute('data-form-paso', 'cliente'); await expect.poll(() => profundidad(page)).toBe(1);
  // Desde el primer paso, con algo escrito: pregunta. «Seguir editando» deja todo como estaba.
  await atras(page); await page.getByRole('button', { name: 'Seguir editando' }).click();
  await expect(paso).toHaveAttribute('data-form-paso', 'cliente'); expect(ruta(page)).toBe('/cotizar');
  await expect.poll(() => profundidad(page)).toBe(1);
  await atras(page); await page.getByRole('button', { name: 'Salir sin guardar' }).click();
  await expect.poll(() => ruta(page)).toBe('/solicitudes');
  // Un solo paso: no sigue de largo hasta la pantalla de antes.
  await page.waitForTimeout(800); expect(ruta(page)).toBe('/solicitudes');
  await atras(page); await expect.poll(() => ruta(page)).toBe('/empleos');
});

// QA 2026-12-23: «Publicar promoción» y «Publicar empleo» son páginas por pasos y «atrás» salía de ellas desde cualquier paso;
// «Cancelar» abría la lista como pantalla nueva y «atrás» volvía al formulario cerrado.
for (const publicar of ['/promociones/publicar', '/empleos/publicar']) {
  test(`${publicar}: atrás desde el primer paso sale en un solo paso y «Cancelar» no deja el formulario detrás`, async ({ page }) => {
    await empezar(page);
    await ir(page, '/solicitudes');
    await ir(page, publicar);
    const form = page.locator('main form').filter({ visible: true }).first();
    await form.waitFor();
    // El formulario tiene su propia entrada encima de la de la página: es la que le deja preguntar antes de salir.
    await expect.poll(() => profundidad(page)).toBe(1);
    await atras(page);
    await expect.poll(() => ruta(page)).toBe('/solicitudes');
    await page.waitForTimeout(800); expect(ruta(page)).toBe('/solicitudes');
    await expect.poll(() => profundidad(page)).toBe(0);

    // Con algo escrito pregunta antes de salir; «Seguir editando» conserva lo escrito y la entrada.
    await ir(page, publicar); await form.waitFor(); await expect.poll(() => profundidad(page)).toBe(1);
    const campo = form.locator('input[name="title"]').filter({ visible: true }).first();
    await campo.fill('Prueba de atrás');
    await atras(page); await page.getByRole('button', { name: 'Seguir editando' }).click();
    await expect(campo).toHaveValue('Prueba de atrás'); expect(ruta(page)).toBe(publicar);
    await expect.poll(() => profundidad(page)).toBe(1);
    await atras(page); await page.getByRole('button', { name: 'Salir sin guardar' }).click();
    await expect.poll(() => ruta(page)).toBe('/solicitudes');
    await page.waitForTimeout(800); expect(ruta(page)).toBe('/solicitudes');

    // «Cancelar» (formulario por pasos): vuelve a la pantalla de la que se vino y no queda detrás.
    await ir(page, publicar); await form.waitFor(); await expect.poll(() => profundidad(page)).toBe(1);
    const cancelar = page.locator('[data-pasos-cancelar]').filter({ visible: true });
    if (await cancelar.count()) {
      await cancelar.first().click();
      await expect.poll(() => ruta(page)).toBe('/solicitudes');
      await page.waitForTimeout(800); expect(ruta(page)).toBe('/solicitudes');
    } else await atras(page);
    await expect.poll(() => ruta(page)).toBe('/solicitudes');
    await atras(page); await expect.poll(() => ruta(page)).toBe('/empleos');
  });
}

test.describe('con sesión', () => {
  test.skip(!canRunSeededRegression(), 'Requiere datos de regresión aislados.');

  test('registro profesional: atrás en el paso 2 va al paso 1', async ({ page }) => {
    const cuenta = await createDisposableAccount({ prefix: 'atras-registro' });
    try {
      await loginAs(page, cuenta.email, cuenta.password);
      await ir(page, '/empleos');
      await ir(page, '/registro/profesional');
      const continuar = page.getByRole('button', { name: /^(Guardar y continuar|Continuar)$/ }).filter({ visible: true }).first();
      const paso2 = page.locator('input[type="tel"]').filter({ visible: true }).first();
      await continuar.waitFor();
      await page.getByRole('button', { name: 'Registrarme sin identificación por ahora' }).click();
      await continuar.click(); await paso2.waitFor();
      await atras(page); await expect(paso2).toHaveCount(0); expect(ruta(page)).toBe('/registro/profesional');
      await continuar.click(); await paso2.waitFor();
      await page.reload(); await paso2.waitFor();
      await atras(page); await expect(paso2).toHaveCount(0); expect(ruta(page)).toBe('/registro/profesional');
      await atras(page); await expect.poll(() => ruta(page)).toBe('/empleos');
    } finally { await cleanupDisposableAccount(cuenta); }
  });

  test('editar servicio: atrás vuelve a Servicios y pregunta si hay cambios', async ({ page }) => {
    const cuenta = await createDisposableAccount({ prefix: 'atras-servicio', professional: true });
    try {
      await loginAs(page, cuenta.email, cuenta.password);
      await gotoOK(page, '/dashboard/profesional?tab=services'); await waitForInteractivePage(page);
      const editar = page.getByRole('button', { name: /Editar información/ }).filter({ visible: true }).first();
      const ventana = page.getByRole('dialog').filter({ hasText: /Editar información/ });
      const enServicios = () => expect(page).toHaveURL(/tab=services/);
      await editar.click(); await ventana.waitFor(); await expect.poll(() => profundidad(page)).toBe(1);
      await atras(page); await expect(ventana).toHaveCount(0); await enServicios();
      await editar.click(); await ventana.waitFor(); await ventana.locator('textarea').first().fill('Texto cambiado en la prueba');
      await atras(page); await page.getByRole('button', { name: 'Seguir editando' }).click();
      await expect(ventana).toBeVisible(); await expect.poll(() => profundidad(page)).toBe(1);
      await atras(page); await page.getByRole('button', { name: 'Salir sin guardar' }).click();
      await expect(ventana).toHaveCount(0); await enServicios(); await expect.poll(() => profundidad(page)).toBe(0);
      await expect(editar).toBeVisible();
    } finally { await cleanupDisposableAccount(cuenta); }
  });

  test('soporte del admin: atrás con un caso abierto vuelve a la lista', async ({ page }) => {
    const cuenta = await createDisposableAccount({ prefix: 'atras-soporte', admin: true });
    const db = regressionAdminClient();
    const asunto = `Atrás en soporte ${Date.now()}`;
    const { data: caso, error } = await db.from('support_tickets').insert({ name: 'Prueba', email: cuenta.email, subject: asunto, message: 'Mensaje de prueba', status: 'open' }).select('id').single();
    try {
      if (error) throw error;
      await loginAs(page, cuenta.email, cuenta.password);
      await gotoOK(page, '/admin'); await waitForInteractivePage(page);
      await ir(page, '/admin/soporte');
      const fila = page.getByText(asunto).filter({ visible: true }).first(), volver = page.getByRole('button', { name: 'Volver a la lista' });
      await fila.click(); await volver.waitFor();
      await atras(page); await expect(volver).toHaveCount(0); await expect(fila).toBeVisible(); expect(ruta(page)).toBe('/admin/soporte');
      await fila.click(); await volver.click(); await expect.poll(() => profundidad(page)).toBe(0);
      await atras(page); await expect.poll(() => ruta(page)).toBe('/admin');
    } finally {
      if (caso) await db.from('support_tickets').delete().eq('id', caso.id);
      await cleanupDisposableAccount(cuenta);
    }
  });
});

test('Enviar propuesta: un paso por atrás, editar vuelve a la revisión y lo escrito se conserva', async ({ page }) => {
  test.skip(!canRunSeededRegression(), 'Necesita la base de pruebas.');
  const db = regressionAdminClient();
  const client = await createDisposableAccount({ prefix: 'atras-cliente' });
  const pro = await createDisposableAccount({ prefix: 'atras-pro', professional: true });
  let id = '';
  try {
    // A disposable professional is created suspended, and a suspended account cannot send proposals.
    await db.from('professionals').update({ is_banned: false }).eq('id', pro.professionalId!).throwOnError();
    id = (await db.from('projects').insert({ client_id: client.id, title: 'Reparar una fuga', description: 'Una fuga en el baño.', category_id: 'plomeria', status: 'open', contact_mode: 'proposals', allow_direct_contact: true }).select('id').single().throwOnError()).data!.id;
    await loginAs(page, pro.email, pro.password);
    await empezar(page);
    await ir(page, `/solicitudes/${id}`);
    const abrir = page.locator('[data-enviar-propuesta]').filter({ visible: true });
    const form = page.locator('[data-proposal-form]');
    const paso = (n: number) => expect(form).toHaveAttribute('data-propuesta-paso', String(n));
    const siguiente = page.locator('[data-propuesta-siguiente]');
    await abrir.click(); await paso(1);
    await form.locator('input[name="price"]').fill('25000'); await siguiente.click(); await paso(2);
    await form.locator('[data-campo="start-when"]').click(); await page.locator('[data-opcion="today"]').click(); await siguiente.click(); await paso(3);
    await form.locator('textarea[name="message"]').fill('Puedo ir hoy.'); await siguiente.click(); await paso(4);
    await form.locator('[data-resumen-editar="precio"]').click(); await paso(1); await atras(page); await paso(4);
    await atras(page); await paso(3); await atras(page); await paso(2);
    await page.keyboard.press('Escape'); await expect(form).toHaveCount(0); await expect.poll(() => profundidad(page)).toBe(0);
    await abrir.click(); await paso(2); await atras(page); await paso(1);
    await expect(form.locator('input[name="price"]')).toHaveValue(/25/);
    await atras(page); await expect(form).toHaveCount(0); expect(ruta(page)).toMatch(new RegExp(`/solicitudes/.*${id}`));
  } finally {
    if (id) await db.from('projects').delete().eq('id', id);
    await cleanupDisposableAccount(pro); await cleanupDisposableAccount(client);
  }
});
