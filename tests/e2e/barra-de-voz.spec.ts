import { test, expect, type Page } from "playwright/test";
import { gotoOK, isMobileProject, loginAs } from "./helpers";
import { cleanupDisposableAccount, createDisposableAccount } from "./disposable-account";

// Only Chromium knows these arguments (WebKit did not even start with them).
test.use({
  permissions: async ({ browserName }, poner) => { await poner(browserName === "chromium" ? ["microphone"] : []); },
  launchOptions: async ({ browserName, launchOptions }, poner) => {
    await poner(browserName === "chromium" ? { ...launchOptions, args: [...(launchOptions.args ?? []), "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } : launchOptions);
  },
});

// Playwright's WebKit has neither a fake microphone nor a clipboard to read: the browser's two doors are answered here, with a real
// audio track (a tone), and everything after them is the site's own code.
test.beforeEach(async ({ page, browserName }) => {
  if (browserName === "chromium") return;
  await page.addInitScript(() => {
    // On the prototype: WebKit drops what is written on the navigator.mediaDevices object itself.
    const devices = navigator.mediaDevices ? MediaDevices.prototype : {};
    if (!navigator.mediaDevices) Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: devices });
    Object.defineProperty(devices, "getUserMedia", { configurable: true, value: async () => {
      const audio = new AudioContext(), tone = audio.createOscillator(), out = audio.createMediaStreamDestination();
      tone.connect(out); tone.start(); void audio.resume();
      return out.stream;
    } });
    if (!("MediaRecorder" in window)) {
      class Recorder extends EventTarget {
        static isTypeSupported = (type: string) => type.startsWith("audio/mp4");
        state = "inactive"; mimeType = "audio/mp4"; ondataavailable: ((e: unknown) => void) | null = null; onstop: (() => void) | null = null;
        constructor(public stream: MediaStream) { super(); }
        start() { this.state = "recording"; }
        requestData() { this.entregar(); }
        entregar() { const e = Object.assign(new Event("dataavailable"), { data: new Blob([new Uint8Array(4096)], { type: this.mimeType }) }); this.ondataavailable?.(e); this.dispatchEvent(e); }
        stop() { if (this.state === "inactive") return; this.state = "inactive"; setTimeout(() => { this.entregar(); this.onstop?.(); this.dispatchEvent(new Event("stop")); }); }
      }
      Object.defineProperty(window, "MediaRecorder", { configurable: true, value: Recorder });
    }
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { copied = text; }, readText: async () => copied } });
  });
});

// Owner 2026-12-23: tapping the microphone turns the whole row into one bar (X · waves · square · arrow). Chromium's fake
// microphone records for real; only the answer of the server (audio to text) is written by the test.
const HABLAR_MS = 900;
async function oido(page: Page) {
  const estado = { texto: "", audios: 0 };
  await page.route("**/api/asistente/voz", (route) => { estado.audios++; return estado.texto === "!" ? route.fulfill({ status: 503, json: { error: "x" } }) : route.fulfill({ json: { text: estado.texto } }); });
  return estado;
}

test("the microphone becomes one bar: cancel, stop to review, send", async ({ page }, info) => {
  const enviados: string[] = [];
  const oye = await oido(page);
  await page.route("**/api/asistente", (route) => { enviados.push(route.request().postDataJSON().text); return route.fulfill({ json: { replies: [{ kind: "answer", text: "Respuesta de prueba.", action: "answer" }] } }); });
  await gotoOK(page, "/como-funciona");
  const robot = page.locator(isMobileProject(info) ? "[data-asistente-cabecera]:visible" : "[data-asistente-boton]");
  const dialog = page.getByRole("dialog", { name: "Asistente ContrataCR" });
  await expect(async () => { if (!(await dialog.isVisible())) await robot.click({ timeout: 2_000 }); await expect(dialog).toBeVisible({ timeout: 2_500 }); }).toPass({ timeout: 45_000 });
  const caja = dialog.getByRole("textbox"), mic = dialog.locator("[data-voice-button]"), barra = dialog.locator("[data-barra-de-voz]");

  // X: nothing is written nor sent to the server.
  await mic.click();
  await expect(barra).toBeVisible();
  await page.waitForTimeout(HABLAR_MS);
  await barra.locator("[data-voz-cancelar]").click();
  await expect(barra).toHaveCount(0);
  await expect(caja).toHaveValue("");
  expect(oye.audios).toBe(0);

  // Square: the text waits in the box.
  oye.texto = "un plomero en Atenas";
  await mic.click();
  await page.waitForTimeout(HABLAR_MS);
  await barra.locator("[data-voz-detener]").click();
  await expect(caja).toHaveValue("un plomero en Atenas");
  expect(enviados).toEqual([]);

  // The second recording failed on the iPhone: each one opens its own microphone. Arrow: everything goes out at once.
  oye.texto = "para mañana";
  await mic.click();
  await page.waitForTimeout(HABLAR_MS);
  await barra.locator("[data-voz-enviar]").click();
  await expect(dialog).toContainText("Respuesta de prueba.");
  expect(enviados).toEqual(["un plomero en Atenas para mañana"]);
  await expect(caja).toHaveValue("");

  // A third one with nobody speaking, and one the server could not read: it says so and the microphone keeps working.
  for (const [texto, aviso] of [["", "No se escuchó ninguna voz"], ["!", "No pudimos pasar el audio a texto"]] as const) {
    oye.texto = texto;
    await mic.click();
    await page.waitForTimeout(HABLAR_MS);
    await barra.locator("[data-voz-detener]").click();
    await expect(dialog.locator("[data-voz-aviso]")).toContainText(aviso);
  }
  expect(oye.audios).toBe(4);
});

const PROVINCIAS = ["San José", "Alajuela", "Cartago", "Heredia", "Guanacaste", "Puntarenas", "Limón"];
async function abrir(page: Page, info: Parameters<typeof isMobileProject>[0]) {
  await gotoOK(page, "/como-funciona");
  const robot = page.locator(isMobileProject(info) ? "[data-asistente-cabecera]:visible" : "[data-asistente-boton]");
  const dialog = page.getByRole("dialog", { name: "Asistente ContrataCR" });
  await expect(async () => { if (!(await dialog.isVisible())) await robot.click({ timeout: 2_000 }); await expect(dialog).toBeVisible({ timeout: 2_500 }); }).toPass({ timeout: 45_000 });
  return dialog;
}

test("near me uses the phone's position; without it the provinces remain; answers can be copied", async ({ page, context, browserName }, info) => {
  const enviados: string[] = [];
  await page.route("**/api/asistente", (route) => {
    const { text } = route.request().postDataJSON();
    enviados.push(text);
    return route.fulfill({ json: { replies: [/ en | in /.test(text) ? { kind: "answer", text: "Ferreterías en Escazú.", action: null } : { kind: "question", text: "Ferreterías: ¿en qué provincia o cantón?", chips: PROVINCIAS }] } });
  });
  await context.grantPermissions(browserName === "chromium" ? ["geolocation", "clipboard-read", "clipboard-write"] : ["geolocation"]);
  await context.setGeolocation({ latitude: 9.9189, longitude: -84.1399 });
  const dialog = await abrir(page, info), caja = dialog.getByRole("textbox"), enviar = dialog.getByRole("button", { name: "Enviar", exact: false }).last();
  if (isMobileProject(info)) {
    const panel = await page.locator("[data-ai-concierge-panel]").boundingBox();
    expect(panel!.y).toBe(0);
    expect(Math.round(panel!.height)).toBe(page.viewportSize()!.height);
  }
  await caja.fill("Ferreterías cerca de mí");
  await enviar.click();
  await expect(dialog).toContainText("Ferreterías en Escazú.");
  expect(enviados).toEqual(["Ferreterías cerca de mí, en Escazú, San José"]);
  await dialog.locator("[data-copiar-mensaje]").last().click();
  await expect(dialog.getByRole("button", { name: "Copiado" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Ferreterías en Escazú.");

  // Press and hold the person's own bubble.
  const burbuja = dialog.locator("[data-burbuja]").first();
  await burbuja.dispatchEvent("pointerdown", { pointerType: "touch", bubbles: true });
  await dialog.locator("[data-copiar-burbuja]").click();
  await expect(dialog.locator("[data-copiar-burbuja]")).toHaveText("Copiado");
  if (process.env.QA_SHOT) await page.screenshot({ path: process.env.QA_SHOT.replace(".png", "-copiar.png") });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Ferreterías cerca de mí, en Escazú, San José");

  // The question offers the position; refused, it explains and leaves the provinces.
  await caja.fill("Ferreterías");
  await enviar.click();
  await context.clearPermissions();
  // WebKit leaves the question unanswered instead of refusing: the refusal is the browser's, what the site says about it is not.
  if (browserName !== "chromium") await page.evaluate(() => {
    Geolocation.prototype.getCurrentPosition = (_ok, refused) => { setTimeout(() => refused?.({ code: 1, message: "denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError)); };
  });
  await dialog.getByRole("button", { name: "Usar mi ubicación" }).click();
  await expect(dialog).toContainText("No tengo permiso para ver su ubicación");
  await expect(dialog.getByRole("button", { name: "Alajuela" }).last()).toBeVisible();
  if (process.env.QA_SHOT) await page.screenshot({ path: process.env.QA_SHOT.replace(".png", "-ubicacion.png") });
  expect(enviados).toHaveLength(2);
});

// Messages has one microphone, the voice note, with the same bar. The conversation is simulated; the sound is Chromium's fake one.
test.describe("messages", () => {
  test("a voice note is recorded, cancelled and reviewed with the same bar", async ({ page }) => {
    test.setTimeout(90_000);
    const actor = await createDisposableAccount({ prefix: "voz-mensajes" });
    const id = "c6000000-0000-4000-8000-000000000091", otra = "c6000000-0000-4000-8000-000000000092", fecha = "2026-10-23T10:00:00Z";
    const conversation = { id, client_id: actor.id, professional_profile_id: otra, status: "open", last_message_at: fecha, client_unread_count: 0, professional_unread_count: 0 };
    try {
      await loginAs(page, actor.email, actor.password);
      await page.route("**/api/direct-chat**", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname !== "/api/direct-chat" || route.request().method() !== "GET") return route.fulfill({ json: {} });
        return route.fulfill({ json: { conversations: [conversation], conversation, messages: [{ id: "m1", body: "Hola", created_at: fecha, sender_id: otra }], professionalNames: {}, clientNames: {} } });
      });
      await gotoOK(page, `/mensajes?conversation=${id}`);
      const nota = page.locator("[data-chat-nota-de-voz]"), barra = page.locator("[data-barra-de-voz]");
      await expect(nota).toBeVisible({ timeout: 30_000 });
      await expect(page.locator("[data-chat-dictado]")).toHaveCount(0);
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
      // A second and a third note after the first one, in the same visit.
      for (let i = 0; i < 2; i++) {
        await page.getByRole("button", { name: "Descartar nota de voz" }).click();
        await nota.click();
        await page.waitForTimeout(1500);
        await barra.locator("[data-voz-detener]").click();
        await expect(page.locator("[data-chat-vista-previa]")).toBeVisible();
      }
    } finally { await cleanupDisposableAccount(actor); }
  });
});
