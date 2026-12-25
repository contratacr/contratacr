import { createServerClient } from "@supabase/ssr";
import { expect, test, type BrowserContext, type Page } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";

// Isaac, 2026-12-23: "que en todo lo que notifique el app, que realmente sí se esté enviando", and people who did not accept
// the notifications must be able to turn them on later. Real database; nothing is sent to a real phone or mailbox.
const db = () => regressionAdminClient();
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => { await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const }))); } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}

/** The app with a phone whose notification permission we control. */
async function telefono(page: Page, baseURL: string, permiso: "denied" | "prompt") {
  await page.setViewportSize({ width: 402, height: 874 });
  await page.context().addCookies([{ name: "ccr_platform", value: "native", url: baseURL }]);
  await page.addInitScript((inicial) => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    const w = window as unknown as Record<string, unknown> & { permiso: string; abiertas: string[] };
    w.permiso = inicial; w.abiertas = [];
    w.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
    window.open = ((url: string) => { w.abiertas.push(String(url)); return null; }) as typeof window.open;
    const metodos = [["checkPermissions", "promise"], ["requestPermissions", "promise"], ["register", "promise"], ["unregister", "promise"], ["removeListener", "promise"], ["addListener", undefined]].map(([name, rtype]) => ({ name, rtype }));
    const bridge: Record<string, unknown> = {
      PluginHeaders: [{ name: "PushNotifications", methods: metodos }],
      nativePromise: async (_plugin: string, metodo: string) => (/Permissions/.test(metodo) ? { receive: w.permiso } : {}),
      nativeCallback: () => "1",
    };
    const fijos = { isNativePlatform: () => true, getPlatform: () => "ios" };
    Object.assign(bridge, fijos);
    const { nativePromise, nativeCallback, PluginHeaders } = bridge;
    Object.defineProperty(window, "Capacitor", { configurable: true, get: () => bridge, set: (v) => { Object.assign(bridge, v, fijos, { nativePromise, nativeCallback, PluginHeaders }); } });
  }, permiso);
}

test("every message goes back to the phone queue, also while the first one is unread", async () => {
  let ana: DisposableAccount | undefined, beto: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: "avisos-ana" });
    beto = await createDisposableAccount({ prefix: "avisos-beto", professional: true });
    const conv = (await db().from("direct_conversations").insert({ client_id: ana.id, professional_id: beto.professionalId, professional_profile_id: beto.id, subject: "Prueba" }).select("id").single().throwOnError()).data as { id: string };
    const enviar = (texto: string) => db().rpc("send_direct_message_atomic", { p_conversation_id: conv.id, p_sender_id: ana!.id, p_body: texto, p_attachment_urls: [] }).throwOnError();
    const avisos = async () => (await db().from("notifications").select("id,message").eq("user_id", beto!.id).eq("type", "direct_message").throwOnError()).data!;
    const cola = async (id: string) => (await db().from("notification_push_outbox").select("id,status").eq("notification_id", id).throwOnError()).data!;

    await enviar("Primero");
    const [aviso] = await avisos();
    const [primera] = await cola(aviso.id);
    await db().from("notification_push_outbox").update({ status: "delivered", completed_at: new Date().toISOString() }).eq("id", primera.id).throwOnError();

    await enviar("Segundo");
    expect(await avisos()).toEqual([{ id: aviso.id, message: "Segundo" }]);
    const despues = await cola(aviso.id);
    expect(despues).toHaveLength(1);
    expect(despues[0].id).not.toBe(primera.id);
  } finally {
    if (ana) await cleanupDisposableAccount(ana);
    if (beto) await cleanupDisposableAccount(beto);
  }
});

for (const permiso of ["denied", "prompt"] as const) test(`notifications ${permiso}: the card in Notificaciones lets the person turn them on`, async ({ page, context, baseURL }, info) => {
  let ana: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: `avisos-${permiso}` });
    await entrar(context, baseURL!, ana);
    await telefono(page, baseURL!, permiso);
    // Asked not long ago: the sheet must not come up by itself, but the card stays.
    await page.addInitScript((id) => { localStorage.setItem(`ccr:push-ask:v4:${id}`, JSON.stringify({ veces: 3, ultima: Date.now() })); localStorage.setItem(`ccr:push-denied-explained:v1:${id}`, String(Date.now())); }, ana.id);
    await page.goto("/notificaciones");
    const tarjeta = page.getByTestId("avisos-apagados");
    await expect(tarjeta).toBeVisible();
    await page.waitForTimeout(3_500);
    const hoja = page.getByRole("dialog", { name: permiso === "denied" ? "Actívelas desde Ajustes" : "Entérese al instante" });
    await expect(hoja).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`tarjeta-${permiso}.png`) });
    await tarjeta.getByRole("button", { name: "Activar" }).click();
    await expect(hoja).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: info.outputPath(`hoja-${permiso}.png`) });
    if (permiso === "denied") {
      await hoja.getByRole("button", { name: "Abrir Ajustes" }).click();
      expect(await page.evaluate(() => (window as unknown as { abiertas: string[] }).abiertas)).toEqual(["app-settings:"]);
    }
    // Back from Settings with the notifications on: everything goes away by itself.
    await page.evaluate((conBoton) => { (window as unknown as { permiso: string }).permiso = "granted"; if (!conBoton) document.dispatchEvent(new Event("visibilitychange")); }, permiso === "prompt");
    if (permiso === "prompt") await hoja.getByRole("button", { name: "Activar notificaciones" }).click();
    await expect(hoja).toHaveCount(0);
    await expect(tarjeta).toHaveCount(0);
  } finally {
    if (ana) await cleanupDisposableAccount(ana);
  }
});

test("a month after refusing, the app reminds how to turn them on, once", async ({ page, context, baseURL }) => {
  let ana: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: "avisos-mes" });
    await entrar(context, baseURL!, ana);
    await telefono(page, baseURL!, "denied");
    await page.goto("/notificaciones");
    const hoja = page.getByRole("dialog", { name: "Actívelas desde Ajustes" });
    await expect(hoja).toBeVisible({ timeout: 15_000 });
    await hoja.getByRole("button", { name: "Ahora no" }).click();
    await page.reload();
    await expect(page.getByTestId("avisos-apagados")).toBeVisible();
    await page.waitForTimeout(4_000);
    await expect(hoja).toHaveCount(0);
  } finally {
    if (ana) await cleanupDisposableAccount(ana);
  }
});

test("a notice of someone without a photo asks for it once, not without end", async ({ page, context, baseURL }) => {
  let ana: DisposableAccount | undefined, beto: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: "avisos-foto-ana" });
    beto = await createDisposableAccount({ prefix: "avisos-foto-beto", professional: true });
    await db().from("profiles").update({ avatar_url: null }).eq("id", beto.id).throwOnError();
    // The second notice carries a value that is not an id: it must not be asked for again either.
    await db().from("notifications").insert([beto.professionalId, "sin-id"].map((professional_id) => ({ user_id: ana!.id, type: "new_project", title: "Nueva propuesta", message: "Le enviaron una propuesta.", data: { professional_id } }))).throwOnError();
    let pedidos = 0;
    page.on("request", (request) => { if (request.url().endsWith("/api/me/actor-photos")) pedidos++; });
    await entrar(context, baseURL!, ana);
    await page.goto("/profesionales", { waitUntil: "domcontentloaded" });
    await expect.poll(() => pedidos, { timeout: 30_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(6000);
    expect(pedidos).toBe(1);
  } finally {
    if (ana) await cleanupDisposableAccount(ana);
    if (beto) await cleanupDisposableAccount(beto);
  }
});
