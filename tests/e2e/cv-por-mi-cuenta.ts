import { expect, type Page } from "playwright/test";
import { regressionAdminClient } from "./seed";

/** «Llenarlo por mi cuenta» de principio a fin, con lo que ya dice el perfil, hasta el editor en sus datos de contacto. */
export async function llenarPorMiCuenta(page: Page) {
  await page.getByTestId("cv-empezar-preguntas").click();
  const asistente = page.getByTestId("cv-asistente");
  await expect(asistente).toBeVisible();
  const nombre = page.getByLabel("Nombre completo");
  if (!(await nombre.inputValue()).trim()) await nombre.fill("Persona de Prueba");
  for (let i = 0; i < 9 && !(await page.getByTestId("cv-asistente-terminar").isVisible()); i++) {
    const antes = await asistente.getAttribute("data-paso");
    if (antes === "contacto" && !(await page.getByLabel("Correo").inputValue()).trim()) await page.getByLabel("Correo").fill("persona@contratacr.test");
    await page.getByTestId("cv-asistente-siguiente").or(page.getByTestId("cv-asistente-saltar")).click();
    await expect(asistente).not.toHaveAttribute("data-paso", antes ?? "");
  }
  await page.getByTestId("cv-asistente-terminar").click();
  await expect(page.getByTestId("cv-paso-revisar")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("cv-paso-revisar").locator('[data-resumen-editar="contacto"]').click();
  await expect(page.getByTestId("cv-paso-contacto")).toBeVisible();
}

/** Deja la cuenta de pruebas sin currículums ni cartas: otra prueba pudo dejar los suyos y entonces se abre la lista. */
export async function sinDocumentosEnLaCuenta(correo: string) {
  const admin = regressionAdminClient();
  const { data, error } = await admin.from("profiles").select("id").eq("email", correo).single();
  if (error) throw error;
  const borrado = await admin.from("cv_documents").delete().eq("user_id", (data as { id: string }).id);
  if (borrado.error) throw borrado.error;
}
