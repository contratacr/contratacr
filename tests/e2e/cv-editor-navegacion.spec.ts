import { expect, test, type Page } from "playwright/test";
import { loginAs, isMobileProject } from "./helpers";
import { llenarPorMiCuenta, sinDocumentosEnLaCuenta } from "./cv-por-mi-cuenta";

/**
 * EL EDITOR DE CURRÍCULUM EN EL TELÉFONO (18-nov-2026).
 *  - Se vuelve a la lista con la flecha de la barra (y con el gesto de volver),
 *    no con un segundo «< Mis currículums» debajo de la barra.
 *  - En la lista, tocar la fila abre el documento y lo demás va en el «···».
 *  - «Más secciones» suma Proyectos, Referencias o una sección propia.
 *  - Editar / Vista previa en pestañas y Diseño como paso; la hoja es la misma maqueta del PDF.
 *  - (19-nov-2026) Logros con negrita, más secciones y orden de las secciones.
 *    Los documentos se guardan en la cuenta: la prueba borra los que crea.
 */

const EMAIL = "e2e.pro@contratacr.test";
const PASSWORD = process.env.E2E_TEST_PASSWORD || "";

const flechaDeLaBarra = (page: Page) =>
  page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({ visible: true }).first();

/**
 * Borra los documentos de este dispositivo en el documento NUEVO, antes de que
 * corra la app. Borrarlos en la página abierta y recargar no sirve: mientras la
 * recarga espera al servidor, la página vieja sigue viva y su guardado diferido
 * (400 ms) los vuelve a escribir, y entonces se abre la lista (falló así en CI).
 */
async function sinDocumentosEnElDispositivo(page: Page) {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem("e2e:cv-documentos-borrados")) return;
    window.sessionStorage.setItem("e2e:cv-documentos-borrados", "1");
    for (const k of Object.keys(window.localStorage)) if (k.startsWith("ccr:cv-documentos")) window.localStorage.removeItem(k);
  });
}

async function abrirEditorNuevo(page: Page) {
  await sinDocumentosEnElDispositivo(page);
  await page.goto("/dashboard/profesional?tab=cv");
  // Sin documentos sale la elección de cómo hacerlo; por su cuenta, las preguntas terminan en el editor (23-dic-2026).
  await expect(page.getByTestId("cv-empezar")).toBeVisible({ timeout: 20_000 });
  await llenarPorMiCuenta(page);
  await expect(page.getByTestId("cv-builder")).toBeVisible({ timeout: 20_000 });
}

/** Lo que creó la prueba se borra: los documentos ahora se guardan en la cuenta. */
async function borrarLosDeLaPrueba(page: Page) {
  if (!(await page.getByTestId("cv-documentos").isVisible())) await flechaDeLaBarra(page).click();
  await expect(page.getByTestId("cv-documentos")).toBeVisible();
  for (let i = 0; i < 12 && (await page.getByTestId("cv-documento").count()); i++) {
    const fila = page.getByTestId("cv-documento").first();
    await fila.getByRole("button", { name: "Más opciones" }).click();
    await page.getByRole("menuitem", { name: "Eliminar" }).or(page.getByRole("button", { name: "Eliminar", exact: true })).first().click();
    await fila.getByRole("alert").getByRole("button", { name: "Eliminar" }).click();
  }
}

test.describe("editor de currículum", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(!isMobileProject(testInfo), "la flecha de la barra es del teléfono");
    await sinDocumentosEnLaCuenta(EMAIL);
    await loginAs(page, EMAIL, PASSWORD);
  });

  test("la flecha y el gesto de volver regresan a la lista, sin un segundo botón", async ({ page }) => {
    await abrirEditorNuevo(page);
    await expect(page.getByTestId("cv-volver-lista")).toBeHidden();

    // Un documento sin tocar no queda en la lista (13-dic-2026): se le escribe algo.
    await page.getByLabel("Título profesional").fill("Técnico en redes");
    await flechaDeLaBarra(page).click();
    await expect(page.getByTestId("cv-documentos")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("tab")).toBe("cv");

    await page.getByTestId("cv-documento").filter({ hasText: "Técnico en redes" }).first().getByRole("button").first().click();
    await expect(page.getByTestId("cv-builder")).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId("cv-documentos")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("tab")).toBe("cv");
    await borrarLosDeLaPrueba(page);
  });

  test("lista con menú «···», más secciones, pestañas de vista previa y diseño", async ({ page }) => {
    await abrirEditorNuevo(page);

    // Paso a paso con «Siguiente», como «Publicar empleo» (22-dic-2026).
    const alPaso = async (id: string) => {
      // Las preguntas llevan a la revisión: de ahí cada fila abre su paso y «Siguiente» devuelve a la revisión.
      for (let i = 0; i < 8 && !(await page.getByTestId(`cv-paso-${id}`).isVisible()); i++) {
        if (await page.getByTestId("cv-paso-revisar").isVisible()) await page.locator(`[data-resumen-editar="${id}"]`).click();
        else await page.locator("[data-pasos-siguiente]").click();
      }
      await expect(page.getByTestId(`cv-paso-${id}`)).toBeVisible();
    };
    await alPaso("extras");
    await page.getByRole("button", { name: "Proyectos", exact: true }).click();
    await expect(page.getByLabel("Nombre del proyecto")).toBeVisible();
    await page.getByLabel("Nombre del proyecto").fill("Tienda en línea");
    // Logros con formato: la barrita pone negrita y la hoja la muestra.
    const logros = page.getByLabel("Qué hizo (uno por línea)");
    await logros.fill("Ventas");
    await logros.selectText();
    await page.getByRole("button", { name: "Negrita" }).first().click();
    // Se ve en negrita en el editor mismo, sin marcas.
    await expect(logros.locator("b, strong")).toHaveText("Ventas");
    await expect(logros).not.toContainText("**");
    // Más secciones nuevas, como en FlowCV.
    for (const nombre of ["Cursos", "Premios", "Voluntariado y organizaciones", "Publicaciones", "Intereses", "Declaración"]) {
      await expect(page.getByRole("button", { name: nombre, exact: true })).toBeVisible();
    }
    // Orden de las secciones: ocultar Proyectos lo saca de la hoja sin borrarlo.
    const orden = page.getByTestId("cv-orden-secciones");
    await expect(orden.locator('[data-seccion="proyectos"]')).toBeVisible();
    await orden.getByRole("button", { name: "Ocultar Proyectos" }).click();
    // En el teléfono la hoja va en su pestaña, como en FlowCV (19-nov-2026).
    const pestana = (nombre: string) => page.getByRole("tab", { name: nombre });
    await pestana("Vista previa").click();
    const hoja = page.getByTestId("cv-hoja");
    await expect(hoja.locator("svg").first()).toBeVisible();
    await expect(hoja.locator('[data-seccion="proyectos"]')).toHaveCount(0);
    await pestana("Editar").click();
    await orden.getByRole("button", { name: "Mostrar Proyectos" }).click();
    await pestana("Vista previa").click();
    // La hoja es la misma maqueta del PDF: la negrita va como texto en negrita.
    await expect(hoja.locator('[data-seccion="proyectos"] text[font-weight="700"]').filter({ hasText: "Ventas" })).toHaveCount(1);
    await expect(hoja.getByText("PROYECTOS", { exact: true })).toBeVisible();

    // Diseño: cambiar de plantilla cambia la hoja, no el contenido.
    await pestana("Editar").click();
    await alPaso("diseno");
    await expect(page.getByTestId("cv-panel-diseno")).toBeVisible();
    await page.getByTestId("cv-plantilla-lateral").click();
    await expect(page.getByTestId("cv-plantilla-lateral")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText(/algunos filtros automáticos \(ATS\) leen mejor una sola/)).toBeVisible();
    await page.getByTestId("cv-mas-opciones").locator("summary").click();
    await page.getByRole("radio", { name: "A4" }).click();
    await pestana("Vista previa").click();
    await expect(hoja.getByText("PROYECTOS", { exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ páginas?$/)).toBeVisible();

    await pestana("Editar").click();
    await expect(page.getByRole("radiogroup", { name: "Idioma del documento" })).toBeVisible();
    await alPaso("revisar");
    // Cada fila del resumen vuelve a su paso, y «Siguiente» devuelve a la revisión.
    await page.locator('[data-resumen-editar="habilidades"]').click();
    await expect(page.getByTestId("cv-paso-habilidades")).toBeVisible();
    await page.locator("[data-pasos-siguiente]").click();
    await expect(page.getByTestId("cv-paso-revisar")).toBeVisible();

    await flechaDeLaBarra(page).click();
    const fila = page.getByTestId("cv-documento").first();
    await expect(fila.getByRole("button", { name: /Editar|Duplicar|Eliminar/ })).toHaveCount(0);
    await fila.getByRole("button", { name: "Más opciones" }).click();
    for (const opcion of ["Descargar PDF", "Duplicar", "Eliminar"]) await expect(page.getByRole("menuitem", { name: opcion }).or(page.getByRole("button", { name: opcion })).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await borrarLosDeLaPrueba(page);
  });

  test("carta completa con firma a mano, y el CV se llena pegando el texto", async ({ page }) => {
    // (20-nov-2026) Para quién, fecha, asunto, saludo, despedida y firma, como en FlowCV.
    await sinDocumentosEnElDispositivo(page);
    await page.goto("/dashboard/profesional?tab=carta");
    await expect(page.getByTestId("cv-empezar")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("carta-empezar-plantilla").click();
    await expect(page.getByTestId("cv-builder")).toBeVisible({ timeout: 20_000 });
    // exact: the letter also has «¿A qué puesto se postula?» (rich text, 7417b5917), which a substring match picks too.
    await page.getByLabel("Puesto", { exact: true }).fill("Electricista de mantenimiento");
    await page.getByLabel("Cargo (opcional)").fill("Jefa de Recursos Humanos");
    await page.getByLabel("Dirigida a").fill("Laura Solís");
    await page.locator("[data-pasos-siguiente]").click();
    await expect(page.getByText('Si lo deja vacío, ponemos: "Postulación al puesto de Electricista de mantenimiento".')).toBeVisible();
    await page.getByRole("button", { name: "Estimada Laura Solís:" }).click();
    await expect(page.getByLabel("Saludo", { exact: true })).toHaveValue("Estimada Laura Solís:");
    await page.getByRole("button", { name: "Dibujar mi firma" }).click();
    const lienzo = page.getByRole("img", { name: "Espacio para firmar" });
    // El ratón firma en coordenadas de la pantalla: el lienzo tiene que estar a la
    // vista. Al estrenar la sección, irAlInicio() insiste arriba ~600 ms y solo lo
    // corta un gesto (touchmove/wheel); el desplazamiento de Playwright no lo es.
    await expect(async () => {
      // Centrado: la barra fija de abajo (Atrás / Revisar) tapa el lienzo si solo
      // queda "a la vista" (en WebKit pasaba), y el ratón firmaría sobre la barra.
      await lienzo.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await expect(lienzo).toBeInViewport({ ratio: 1, timeout: 500 });
      const caja = (await lienzo.boundingBox())!;
      expect(await lienzo.evaluate((e, [x, y]) => document.elementFromPoint(x, y) === e, [caja.x + caja.width / 2, caja.y + caja.height / 2])).toBe(true);
      await page.mouse.move(caja.x + 20, caja.y + caja.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja.x + caja.width / 2, caja.y + 15, { steps: 8 });
      await page.mouse.move(caja.x + caja.width - 20, caja.y + caja.height - 15, { steps: 8 });
      await page.mouse.up();
      await expect(page.getByRole("button", { name: "Usar esta firma" })).toBeEnabled({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await page.getByRole("button", { name: "Usar esta firma" }).click();
    await expect(page.getByRole("img", { name: "Su firma" })).toBeVisible();
    await page.getByRole("tab", { name: "Vista previa" }).or(page.getByRole("button", { name: "Vista previa" })).first().click();
    const hoja = page.getByTestId("cv-hoja").filter({ visible: true }).first();
    await expect(hoja.locator("image")).toHaveCount(1);
    await expect(hoja.getByText("Estimada Laura Solís:")).toBeVisible();
    await borrarLosDeLaPrueba(page);

    await abrirEditorNuevo(page);
    await page.getByTestId("cv-pegar-texto").click();
    await page.getByLabel("El texto de su CV").fill("Ana Prueba\nEXPERIENCIA\nElectricista - Eléctrica Sur\n01/2019 - Actualidad\nInstalé tableros en 40 casas\nHABILIDADES\nDomótica, Cableado estructurado");
    await page.getByRole("button", { name: "Llenar con este texto" }).click();
    await expect(page.getByText(/Agregamos \d+ dato|Todo lo de ese CV ya estaba aquí/)).toBeVisible();
    await borrarLosDeLaPrueba(page);
  });
});
