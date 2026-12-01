import type { Page } from "playwright/test";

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
