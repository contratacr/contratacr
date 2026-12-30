import { test, expect, type Browser, type Page } from "playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { apiJson, gotoOK, loginAs, waitForInteractivePage } from "./helpers";

// Notas de voz del chat directo (migración 776, /api/direct-chat/voz en el Worker aux) contra test EN VIVO.
// Correr: PLAYWRIGHT_BASE_URL=https://test.contratacr.com npx playwright test tests/e2e/chat-notas-de-voz.spec.ts --project=chromium-desktop --workers=1
// cliente.manual graba con un micrófono falso (--use-fake-device-for-media-stream), escucha la vista previa y envía;
// profesional.manual la reproduce. Al final se elimina «para todos» (borra el audio de R2) y se comprueba que ya no se sirve.
// Las cuentas se leen del archivo privado en el momento y nunca se imprimen; sin trazas, videos ni capturas.

const BASE = process.env.PLAYWRIGHT_BASE_URL || "";
const LIVE = /^https:\/\/test\.contratacr\.com\/?$/.test(BASE);
const CUENTAS = join(homedir(), "contratacr-archivo", "cuentas-de-prueba.md");

test.use({
  trace: "off", video: "off", screenshot: "off",
  // Solo Chromium conoce estos argumentos; WebKit ni abría con ellos (y ahí la prueba se salta sola, más abajo).
  permissions: async ({ browserName }, poner) => { await poner(browserName === "chromium" ? ["microphone"] : []); },
  launchOptions: async ({ browserName, launchOptions }, poner) => {
    await poner(browserName === "chromium" ? { ...launchOptions, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] } : launchOptions);
  },
});
test.describe.configure({ mode: "serial" });

function cuenta(patron: RegExp): { email: string; password: string } | null {
  if (!existsSync(CUENTAS)) return null;
  const bloque = readFileSync(CUENTAS, "utf8").split(/\n## /).find((parte) => patron.test(parte));
  const limpio = (v?: string) => v?.replace(/^`+|`+$/g, "");
  const email = limpio(bloque?.match(/Correo:\s*(\S+@\S+)/)?.[1]);
  const password = limpio(bloque?.match(/Contrase(?:ñ|n)a:\s*(\S+)/)?.[1]);
  return email && password ? { email, password } : null;
}

async function entrar(browser: Browser, baseURL: string, c: { email: string; password: string }) {
  const context = await browser.newContext({ baseURL, permissions: ["microphone"] });
  // En macOS el micrófono falso de Chromium aparece pero getUserMedia nunca responde (visto el 2026-12-17). La prueba usa
  // un tono de WebAudio como micrófono (localStorage e2e:mic-real=1 usa el falso de Chromium): MediaRecorder, la subida,
  // el R2 y la reproducción siguen siendo los reales.
  await context.addInitScript(() => {
    const real = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (!real) return;
    const tono = () => { const ac = new AudioContext(); const o = ac.createOscillator(); const d = ac.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream; };
    navigator.mediaDevices.getUserMedia = async (c?: MediaStreamConstraints) => (localStorage.getItem("e2e:mic-real") === "1" ? real(c) : tono());
  });
  const page = await context.newPage();
  await loginAs(page, c.email, c.password);
  return page;
}

type Lista = { conversations?: { id: string; status?: string }[] };
const abiertas = async (page: Page) => new Set(((await apiJson<Lista>(page, "/api/direct-chat")).body.conversations ?? []).filter((c) => c.status !== "blocked").map((c) => c.id));

test("cliente.manual envía una nota de voz y profesional.manual la reproduce", async ({ browser, baseURL }, info) => {
  test.skip(!LIVE, "Solo contra https://test.contratacr.com en vivo (cuentas manuales y R2).");
  test.skip(info.project.name !== "chromium-desktop", "Una sola pasada en Chromium: el micrófono falso es de Chromium.");
  const cli = cuenta(/cliente\.manual@/i);
  const pro = cuenta(/profesional\.manual@/i);
  test.skip(!cli || !pro, "Faltan las cuentas manuales en el archivo privado.");
  test.setTimeout(180_000);

  const cliente = await entrar(browser, baseURL!, cli!);
  const profesional = await entrar(browser, baseURL!, pro!);
  const deProfesional = await abiertas(profesional);
  const conversationId = [...(await abiertas(cliente))].find((id) => deProfesional.has(id));
  test.skip(!conversationId, "cliente.manual y profesional.manual no tienen una conversación abierta entre ellos.");
  let messageId = "";

  try {
    await cliente.bringToFront();
    await gotoOK(cliente, `/mensajes?conversation=${conversationId}`);
    await waitForInteractivePage(cliente);
    const mic = cliente.locator("[data-chat-nota-de-voz]");
    await expect(mic).toBeVisible({ timeout: 30_000 });
    await expect(mic).toHaveAttribute("aria-label", "Grabar nota de voz");
    await mic.click();
    await expect(cliente.locator("[data-chat-grabando] [role=timer]")).toBeVisible({ timeout: 20_000 });
    await cliente.waitForTimeout(2500);
    await cliente.locator("[data-voz-detener]").click();
    const vista = cliente.locator("[data-chat-vista-previa]");
    await expect(vista).toBeVisible();
    await expect(vista.locator("[data-voice-play]")).toHaveAttribute("aria-label", "Reproducir nota de voz");
    // La vista previa suena (blob:) antes de enviar.
    await vista.locator("[data-voice-play]").click();
    await expect(vista.locator("[data-voice-play]")).toHaveAttribute("aria-label", "Pausar nota de voz", { timeout: 10_000 });
    await vista.locator("[data-voice-play]").click();

    const enviado = cliente.waitForResponse((r) => r.url().endsWith("/api/direct-chat") && r.request().method() === "POST");
    await vista.locator("[data-chat-enviar-voz]").click();
    const respuesta = await enviado;
    expect(respuesta.status()).toBe(200);
    const json = await respuesta.json() as { message?: { id: string; message_type?: string; body?: string } };
    messageId = json.message?.id ?? "";
    expect(json.message?.message_type).toBe("voz");
    expect(json.message?.body).toMatch(/^Nota de voz \(0:0[2-4]\)$/);
    await expect(vista).toBeHidden();

    // Quien recibe: la burbuja reproduce y el audio se sirve en tramos (Range), privado.
    await profesional.bringToFront();
    await gotoOK(profesional, `/mensajes?conversation=${conversationId}`);
    await waitForInteractivePage(profesional);
    const burbuja = profesional.locator("[data-voice-note]").last();
    await expect(burbuja).toBeVisible({ timeout: 30_000 });
    await burbuja.locator("[data-voice-play]").click();
    await expect(burbuja.locator("[data-voice-play]")).toHaveAttribute("aria-label", "Pausar nota de voz", { timeout: 15_000 });
    await expect.poll(() => burbuja.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 15_000 }).toBeGreaterThan(0);
    await burbuja.locator("[data-voice-speed]").click();
    await expect(burbuja.locator("[data-voice-speed]")).toHaveText("1.5x");

    const tramo = await profesional.evaluate(async (id) => {
      const r = await fetch(`/api/direct-chat/voz/${id}`, { headers: { Range: "bytes=0-99" } });
      return { status: r.status, range: r.headers.get("content-range"), cache: r.headers.get("cache-control"), type: r.headers.get("content-type") };
    }, messageId);
    expect(tramo.status).toBe(206);
    expect(tramo.range).toMatch(/^bytes 0-99\/\d+$/);
    expect(tramo.cache).toContain("no-store");
    expect(tramo.type).toMatch(/^audio\//);

    // Sin sesión no se sirve.
    const anonima = await browser.newContext({ baseURL });
    const anonimo = await anonima.request.get(`/api/direct-chat/voz/${messageId}`);
    expect(anonimo.status()).toBe(401);
    await anonima.close();
  } finally {
    if (messageId) {
      const borrado = await apiJson(cliente, "/api/direct-chat/mensaje", { method: "DELETE", body: { messageId, scope: "everyone" } });
      expect(borrado.status).toBe(200);
      const despues = await profesional.evaluate(async (id) => (await fetch(`/api/direct-chat/voz/${id}`)).status, messageId);
      expect(despues).toBe(404);
    }
    await cliente.context().close();
    await profesional.context().close();
  }
});
