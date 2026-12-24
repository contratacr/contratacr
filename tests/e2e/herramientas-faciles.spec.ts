import { expect, test, type Page } from "playwright/test";
import { gotoOK, loginAs } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/**
 * HERRAMIENTAS MÁS FÁCILES (14-dic-2026).
 *  - «¿Cómo quiere empezar?» en vez de abrir el editor completo.
 *  - El currículum por preguntas, una por pantalla, termina en «Revisar y descargar».
 *  - La flecha retrocede una pregunta; volver sin terminar no guarda nada.
 *  - La carta con plantilla abre el editor para escribirla a mano.
 * Lo que crea, lo borra.
 */

const PRO = E2E_USERS.professional;
const CV_DOCS = /\/rest\/v1\/cv_documents|\/api\/cv\/documento/;

async function sinDocumentosLocales(page: Page) {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem("e2e:faciles-borrados")) return;
    window.sessionStorage.setItem("e2e:faciles-borrados", "1");
    for (const k of Object.keys(window.localStorage)) if (k.startsWith("ccr:cv-documentos")) window.localStorage.removeItem(k);
  });
}

async function alEmpezar(page: Page, tab: "cv" | "carta") {
  await gotoOK(page, `/dashboard/profesional?tab=${tab}`);
  const lista = page.getByTestId("cv-documentos"), empezar = page.getByTestId("cv-empezar");
  await expect(lista.or(empezar)).toBeVisible({ timeout: 20_000 });
  if (await lista.isVisible()) await page.getByTestId("cv-nuevo").click();
  await expect(empezar).toBeVisible();
}

async function borrarPorTitulo(page: Page, titulo: string) {
  const volver = page.getByTestId("cv-volver-lista").or(page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]')).filter({ visible: true }).first();
  if (await page.getByTestId("cv-builder").isVisible()) await volver.click();
  const fila = page.getByTestId("cv-documento").filter({ hasText: titulo });
  await expect(fila.first()).toBeVisible();
  while (await fila.count()) {
    const f = fila.first();
    await f.getByRole("button", { name: "Más opciones" }).click();
    await page.getByRole("menuitem", { name: "Eliminar" }).or(page.getByRole("button", { name: "Eliminar", exact: true })).first().click();
    await f.getByRole("alert").getByRole("button", { name: "Eliminar" }).click();
  }
}

test.describe("@seeded herramientas más fáciles", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");
  test.describe.configure({ mode: "serial" });

  test("sin «Salir»: la flecha retrocede una pregunta, conserva lo escrito y no guarda nada", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, PRO.email, PRO.password);
    const subidas: string[] = [];
    page.on("request", (r) => { if (CV_DOCS.test(r.url()) && r.method() !== "GET") subidas.push(`${r.method()} ${r.url()}`); });
    await sinDocumentosLocales(page);
    await alEmpezar(page, "cv");
    const asistente = page.getByTestId("cv-asistente");
    const flecha = page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({ visible: true }).first();
    await page.getByTestId("cv-empezar-preguntas").click();
    await expect(asistente).toHaveAttribute("data-paso", "nombre");
    await expect(page.getByRole("button", { name: /^(Salir|Cancelar)$/ })).toHaveCount(0);
    await page.getByLabel("Nombre completo").fill("Ana Flecha");
    await page.getByTestId("cv-asistente-siguiente").click();
    await expect(asistente).toHaveAttribute("data-paso", "oficio");
    await flecha.click();
    await expect(asistente).toHaveAttribute("data-paso", "nombre");
    // El gesto de volver, dos veces: tampoco se sale de la sección ni se pierde lo contestado.
    await page.getByTestId("cv-asistente-siguiente").click();
    await expect(asistente).toHaveAttribute("data-paso", "oficio");
    await page.waitForTimeout(300);
    await page.goBack();
    await expect(asistente).toHaveAttribute("data-paso", "nombre");
    await page.waitForTimeout(300);
    await page.goBack();
    await expect(page.getByTestId("cv-empezar")).toBeVisible();
    await page.getByTestId("cv-empezar-preguntas").click();
    await expect(page.getByLabel("Nombre completo")).toHaveValue("Ana Flecha");
    await page.waitForTimeout(2_000);
    expect(subidas, "sin terminar no sube documentos").toEqual([]);
  });

  test("con el asistente: el chat empieza a preguntar de una vez", async ({ page }) => {
    await loginAs(page, PRO.email, PRO.password);
    for (const [tab, pedido] of [["cv", "Hacer mi currículum"], ["carta", "Hacer mi carta de presentación"]] as const) {
      await alEmpezar(page, tab);
      await expect(page.locator('[data-testid^="cv-empezar"], [data-testid^="carta-empezar"], [data-testid="empezar-asistente"]').filter({ hasText: /asistente|por mi cuenta/ }).locator("visible=true").first()).toBeVisible();
      await page.getByTestId("empezar-asistente").click();
      // Computer: the window of the corner, without leaving the section (owner 2026-12-24). Phone: the full screen.
      const enPc = (page.viewportSize()?.width ?? 0) >= 1024;
      await expect(page).toHaveURL(enPc ? new RegExp(`tab=${tab}`) : /\/asistente/);
      const chat = page.locator(enPc ? "[data-ai-concierge-dialog]" : "[data-assistant-screen]");
      await expect(chat.getByText(pedido, { exact: true })).toBeVisible();
      await expect(chat.getByText(/[¿?]/).last()).toBeVisible({ timeout: 25_000 });
      await expect(chat.getByText("Solicitar cotización")).toHaveCount(0);
    }
  });

  test("el currículum por preguntas termina listo para descargar", async ({ page }) => {
    await loginAs(page, PRO.email, PRO.password);
    await sinDocumentosLocales(page);
    await alEmpezar(page, "cv");
    await page.getByTestId("cv-empezar-preguntas").click();
    const asistente = page.getByTestId("cv-asistente");
    const siguiente = page.getByTestId("cv-asistente-siguiente");

    await page.getByLabel("Nombre completo").fill("Ana Prueba Fácil");
    await siguiente.click();
    await expect(asistente).toHaveAttribute("data-paso", "oficio");
    await page.getByLabel("Oficio o puesto").fill("Cajera de prueba fácil");
    await siguiente.click();
    await expect(asistente).toHaveAttribute("data-paso", "contacto");
    await page.getByLabel("Teléfono").fill("8888-0000");
    await siguiente.click();

    await expect(asistente).toHaveAttribute("data-paso", "experiencia");
    // Si el perfil ya trae trabajos se agrega otro; si no, el formulario ya está abierto.
    if (await page.getByTestId("cv-asistente-otro").isVisible()) await page.getByTestId("cv-asistente-otro").click();
    await page.getByLabel("Puesto").fill("Cajera");
    await page.getByLabel("Empresa o lugar").fill("Súper Prueba");
    await page.getByLabel("Desde (año)").fill("2021");
    await page.getByLabel("Trabajo aquí actualmente").check();
    await page.getByLabel("¿Qué hacía ahí? (una cosa por línea)").fill("Atención al cliente\nManejo de caja");
    await page.getByTestId("cv-asistente-agregar-experiencia").click();
    await expect(page.getByTestId("cv-asistente-lista").getByText("Cajera", { exact: true })).toBeVisible();
    await siguiente.click();

    await expect(asistente).toHaveAttribute("data-paso", "estudios");
    if (await page.getByTestId("cv-asistente-saltar").isVisible()) await page.getByTestId("cv-asistente-saltar").click();
    else await siguiente.click();
    await expect(asistente).toHaveAttribute("data-paso", "habilidades");
    await page.getByLabel("Agregar una habilidad").fill("Manejo de caja");
    await page.getByLabel("Agregar una habilidad").press("Enter");
    await expect(page.getByTestId("cv-asistente-habilidades")).toContainText("Manejo de caja");
    await siguiente.click();

    await expect(asistente).toHaveAttribute("data-paso", "resumen");
    await page.getByTestId("cv-asistente-resumen-auto").click();
    await expect(page.getByLabel("Resumen")).toHaveValue(/Cajera de prueba fácil/);
    await page.getByTestId("cv-asistente-terminar").click();

    await expect(page.getByTestId("cv-builder")).toBeVisible();
    await expect(page.getByTestId("cv-paso-revisar")).toBeVisible();
    // El currículum va por pasos: el resumen vuelve al paso, y ahí se avisa lo que falta.
    await expect(page.locator('[data-resumen-fila="experiencia"]')).toContainText("Súper Prueba");
    await page.locator('[data-resumen-editar="nombre"]').click();
    await page.getByLabel("Nombre completo").fill("");
    await page.locator("[data-pasos-siguiente]").click();
    await expect(page.getByTestId("cv-paso-contacto").getByText("Escriba su nombre completo.")).toBeVisible();
    await page.getByLabel("Nombre completo").fill("Ana Prueba Fácil");
    await page.locator("[data-pasos-siguiente]").click();
    await expect(page.getByTestId("cv-paso-revisar")).toBeVisible();

    // El currículum se encuentra en su propia sección (Herramientas ya no tiene «Mis documentos»).
    await page.waitForTimeout(2_000);
    await gotoOK(page, "/dashboard/profesional?tab=cv");
    await borrarPorTitulo(page, "Cajera de prueba fácil");
  });

  test("la carta con plantilla abre el editor para escribirla", async ({ page }) => {
    await loginAs(page, PRO.email, PRO.password);
    await sinDocumentosLocales(page);
    await alEmpezar(page, "carta");
    await page.getByTestId("carta-empezar-plantilla").click();
    await expect(page.getByTestId("cv-builder")).toBeVisible();
    const puesto = page.getByLabel("Puesto", { exact: true });
    // Sin puesto no avanza y lo dice en ese campo.
    await puesto.fill("");
    await page.locator("[data-pasos-siguiente]").click();
    await expect(page.getByTestId("cv-paso-puesto").getByText("Indique a qué puesto se postula.")).toBeVisible();
    await puesto.fill("Recepcionista de prueba fácil");
    await page.getByLabel("Empresa", { exact: true }).fill("Hotel Prueba");
    await page.locator("[data-pasos-siguiente]").click();
    // Los párrafos sin tocar siguen al puesto y a la empresa.
    await expect(page.getByRole("textbox", { name: "¿A qué puesto se postula?" })).toContainText("Recepcionista de prueba fácil en Hotel Prueba");
    await page.getByLabel("Asunto").fill("Postulación de prueba");
    await page.locator("[data-pasos-siguiente]").click();
    await expect(page.getByTestId("cv-panel-diseno")).toBeVisible();
    // Elegir una plantilla no cambia de paso.
    await page.getByTestId("cv-panel-diseno").getByRole("radio", { name: "A4" }).click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId("cv-paso-diseno")).toBeVisible();
    await page.locator("[data-pasos-siguiente]").click();
    const revisar = page.getByTestId("cv-paso-revisar");
    await expect(revisar.locator('[data-resumen-fila="empresa"]')).toContainText("Hotel Prueba");
    await expect(revisar.getByRole("button", { name: "Copiar como texto" })).toBeVisible();
    await revisar.locator('[data-resumen-editar="contenido"]').click();
    await expect(page.getByLabel("Asunto")).toHaveValue("Postulación de prueba");
    await page.waitForTimeout(1_500);
    await borrarPorTitulo(page, "Recepcionista de prueba fácil");
  });

  test("una cotización sin terminar queda con Continuar y se puede descartar", async ({ page }) => {
    await loginAs(page, PRO.email, PRO.password);
    await gotoOK(page, "/dashboard/profesional?tab=quotes");
    const nueva = page.getByRole("main").getByRole("button", { name: /^(Nueva cotización|Crear cotización)$/ }).first();
    await expect(nueva).toBeVisible({ timeout: 20_000 });
    await nueva.click();
    const dialogo = page.getByRole("dialog");
    await dialogo.getByRole("textbox", { name: "Nombre" }).fill("Cliente sin terminar");
    await page.waitForTimeout(1_000);
    await dialogo.getByRole("button", { name: "Cerrar" }).first().click();
    const aviso = page.getByTestId("cotizacion-sin-terminar");
    await expect(aviso).toContainText("Cliente sin terminar");
    await page.getByTestId("cotizacion-continuar").click();
    // Abre en lo que falta (las líneas); el cliente sigue escrito en su paso.
    const editor = page.getByRole("dialog").locator("[data-form-paso]");
    await expect(editor).toHaveAttribute("data-form-paso", "trabajo");
    await page.getByRole("dialog").locator("[data-pasos-atras]").click();
    await expect(page.getByRole("dialog").getByRole("textbox", { name: "Nombre" })).toHaveValue("Cliente sin terminar");
    await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).first().click();
    await aviso.getByRole("button", { name: "Descartar" }).click();
    await expect(aviso).toHaveCount(0);
  });
});
