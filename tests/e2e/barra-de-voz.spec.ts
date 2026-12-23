import { test, expect, type Page } from "playwright/test";
import { gotoOK, isMobileProject, loginAs } from "./helpers";
import { cleanupDisposableAccount, createDisposableAccount } from "./disposable-account";

test.use({ permissions: ["microphone"], launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

// Owner 2026-12-23: tapping the microphone turns the whole row into one bar (X · waves · square · arrow). The browser's speech
// engine is replaced by one the test drives; no real microphone is used.
async function motorDeVoz(page: Page) {
  await page.addInitScript(() => {
    class Motor {
      onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onspeechstart: (() => void) | null = null;
      start() { (window as unknown as { __motor: Motor }).__motor = this; setTimeout(() => this.onspeechstart?.(), 10); }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() { setTimeout(() => this.onend?.(), 20); }
      decir(...trozos: string[]) { this.onresult?.({ results: trozos.map((transcript) => [{ transcript }]) }); }
    }
    Object.assign(window, { SpeechRecognition: Motor, webkitSpeechRecognition: Motor });
  });
}
const decir = (page: Page, ...trozos: string[]) => page.evaluate((t) => (window as unknown as { __motor: { decir(...x: string[]): void } }).__motor.decir(...t), trozos);

test("the microphone becomes one bar: cancel, stop to review, send", async ({ page }, info) => {
  const enviados: string[] = [];
  await motorDeVoz(page);
  await page.route("**/api/asistente", (route) => { enviados.push(route.request().postDataJSON().text); return route.fulfill({ json: { replies: [{ kind: "answer", text: "Respuesta de prueba.", action: "answer" }] } }); });
  await gotoOK(page, "/como-funciona");
  const robot = page.locator(isMobileProject(info) ? "[data-asistente-cabecera]:visible" : "[data-asistente-boton]");
  const dialog = page.getByRole("dialog", { name: "Asistente ContrataCR" });
  await expect(async () => { if (!(await dialog.isVisible())) await robot.click({ timeout: 2_000 }); await expect(dialog).toBeVisible({ timeout: 2_500 }); }).toPass({ timeout: 45_000 });
  const caja = dialog.getByRole("textbox"), mic = dialog.locator("[data-voice-button]"), barra = dialog.locator("[data-barra-de-voz]");

  // X: nothing is written.
  await mic.click();
  await expect(barra).toBeVisible();
  await decir(page, "no era esto");
  await barra.locator("[data-voz-cancelar]").click();
  await expect(barra).toHaveCount(0);
  await expect(caja).toHaveValue("");

  // Square: the text waits in the box; Android's repeated pieces are not doubled.
  await mic.click();
  await decir(page, "un plomero", "un plomero en Atenas");
  if (process.env.QA_SHOT) { await page.waitForTimeout(900); await page.screenshot({ path: process.env.QA_SHOT }); }
  await barra.locator("[data-voz-detener]").click();
  await expect(caja).toHaveValue("un plomero en Atenas");
  expect(enviados).toEqual([]);

  // Arrow: what was in the box plus what was said goes out at once.
  await mic.click();
  await decir(page, "para mañana");
  await barra.locator("[data-voz-enviar]").click();
  await expect(dialog).toContainText("Respuesta de prueba.");
  expect(enviados).toEqual(["un plomero en Atenas para mañana"]);
  await expect(caja).toHaveValue("");
});

// Messages uses the same bar for dictation and for voice notes. The conversation is simulated; the sound is Chromium's fake one.
test.describe("messages", () => {
  test("a voice note is recorded, cancelled and reviewed with the same bar", async ({ page }) => {
    test.setTimeout(90_000);
    const actor = await createDisposableAccount({ prefix: "voz-mensajes" });
    const id = "c6000000-0000-4000-8000-000000000091", otra = "c6000000-0000-4000-8000-000000000092", fecha = "2026-10-23T10:00:00Z";
    const conversation = { id, client_id: actor.id, professional_profile_id: otra, status: "open", last_message_at: fecha, client_unread_count: 0, professional_unread_count: 0 };
    try {
      await motorDeVoz(page);
      await loginAs(page, actor.email, actor.password);
      await page.route("**/api/direct-chat**", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname !== "/api/direct-chat" || route.request().method() !== "GET") return route.fulfill({ json: {} });
        return route.fulfill({ json: { conversations: [conversation], conversation, messages: [{ id: "m1", body: "Hola", created_at: fecha, sender_id: otra }], professionalNames: {}, clientNames: {} } });
      });
      await gotoOK(page, `/mensajes?conversation=${id}`);
      const nota = page.locator("[data-chat-nota-de-voz]"), barra = page.locator("[data-barra-de-voz]");
      await expect(nota).toBeVisible({ timeout: 30_000 });
      await nota.click();
      await expect(page.locator("[data-chat-grabando] [role=timer]")).toBeVisible();
      if (process.env.QA_SHOT) { await page.waitForTimeout(1500); await page.screenshot({ path: process.env.QA_SHOT.replace(".png", "-nota.png") }); }
      await barra.locator("[data-voz-cancelar]").click();
      await expect(barra).toHaveCount(0);
      await expect(nota).toBeVisible();
      await nota.click();
      await page.waitForTimeout(1500);
      await barra.locator("[data-voz-detener]").click();
      await expect(page.locator("[data-chat-vista-previa]")).toBeVisible();
    } finally { await cleanupDisposableAccount(actor); }
  });
});
