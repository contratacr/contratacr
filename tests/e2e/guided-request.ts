import { expect, type Page } from "playwright/test";

/**
 * Con el directorio encendido (test), publicar una solicitud pide las preguntas guiadas del servicio (migración 650).
 * Las pruebas que publican sin mirar esas preguntas eligen la primera opción de cada una. Con el directorio apagado
 * no hay preguntas y no hace nada.
 */
export async function answerGuidedQuestions(page: Page) {
  const questions = page.locator("[data-guided-question]").filter({ visible: true });
  const count = await questions.count();
  for (let i = 0; i < count; i += 1) {
    const question = questions.nth(i);
    if (await question.locator('[data-guided-option][aria-checked="true"]').count()) continue;
    await question.locator("[data-guided-option]").first().click();
  }
}

/**
 * From the first step of «Publicar solicitud» to the review one, as a person does (REQUEST_SENTENCE_ENABLED, 2026-12-28): the
 * sentence, the service's questions, the optional step. The service is already chosen (in the address or in the list).
 */
export async function requestToReview(page: Page, sentence: string) {
  const field = page.locator("#publicar-frase");
  const steps = page.locator("[data-publicar-pasos]");
  const review = page.locator("[data-guided-summary]");
  // A request left half way opens where it was, with what was answered: its sentence is changed from the summary.
  await expect(field.or(review)).toBeVisible();
  if (await review.isVisible()) await page.locator('[data-resumen-editar="detalles"]').click();
  await field.fill(sentence);
  for (let step = 1; step < 4 && !(await review.isVisible()); step += 1) {
    await answerGuidedQuestions(page);
    const before = await steps.getAttribute("data-publicar-paso");
    await page.locator("[data-publicar-siguiente]").click();
    await expect(steps).not.toHaveAttribute("data-publicar-paso", before!);
  }
  await expect(review.locator('[data-resumen-fila="detalles"]')).toContainText(sentence);
}
