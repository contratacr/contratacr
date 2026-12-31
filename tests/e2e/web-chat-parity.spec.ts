import { test, expect } from "playwright/test";
import { createDisposableAccount, cleanupDisposableAccount, type DisposableAccount } from "./disposable-account";
import { loginAs, gotoOK, waitForInteractivePage, resetAuth } from "./helpers";

test("web shows the shared inbox and enforces message moderation without a native cookie", async ({ page }) => {
  test.setTimeout(120_000);
  let account: DisposableAccount | undefined;
  try {
    account = await createDisposableAccount({ prefix: "web-chat" });
    await loginAs(page, account.email, account.password);
    await gotoOK(page, "/mensajes");
    await expect(page.locator("[data-messages-page-shell]")).toBeVisible();
    await expect(page.getByText(/Los mensajes están en la app|Mensajes solo en la app/i)).toHaveCount(0);
    // The policy applies before conversation creation, equally in web and native.
    const response = await page.request.post("/api/direct-chat", { data: { message: "te voy a matar" } });
    expect(response.status()).toBe(422);
  } finally { if (account) await cleanupDisposableAccount(account); }
});

test("signed-out mobile drawer keeps language left and social links right on white", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await resetAuth(page);
  await gotoOK(page, "/");
  await waitForInteractivePage(page);
  await page.getByRole("button", { name: /abrir menú/i }).filter({ visible: true }).click();
  const footer = page.locator("[data-mobile-menu-footer]");
  await expect(footer).toBeVisible();
  const social = footer.getByTestId("mobile-menu-social-links");
  // Owner 2026-12-30: the phone menu keeps only Instagram; the website footer keeps the three networks.
  await expect(social.getByRole("link")).toHaveCount(1);
  await expect(social.getByRole("link", { name: "Instagram" })).toBeVisible();
  await expect(footer.getByRole("button", { name: "English" })).toBeVisible();
  // 2026-12-11 («Menú en una sola pantalla»): the account-actions wrapper is `display: contents` so English, the social
  // links and «Salir» share one line; it has no box of its own (an all-zero rect), so measure the English button itself.
  const geometry = await footer.evaluate(element => {
    const nav = element.querySelector("nav")!;
    const actions = element.querySelector("[data-mobile-menu-account-actions] button")!.getBoundingClientRect();
    const social = nav.getBoundingClientRect();
    return { background: getComputedStyle(element).backgroundColor,
      socialLeft: social.left, actionRight: actions.right,
      centerDifference: Math.abs(social.top + social.height / 2 - actions.top - actions.height / 2),
      overflow: element.scrollWidth > element.clientWidth };
  });
  expect(geometry.background).toBe("rgb(255, 255, 255)");
  expect(geometry.socialLeft).toBeGreaterThanOrEqual(geometry.actionRight);
  expect(geometry.centerDifference).toBeLessThan(1);
  await expect(social.getByText("Síganos", { exact: true })).toHaveCount(0);
  // Measured again until the menu's opening motion has settled (a frame mid-animation can be a pixel wider).
  await expect.poll(() => footer.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(false);
  await footer.screenshot({ path: test.info().outputPath("menu-compacto-blanco.png") });
});

test("web and native resume the same conversation for the same account", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  const { regressionAdminClient } = await import("./seed");
  let client: DisposableAccount | undefined;
  let professional: DisposableAccount | undefined;
  try {
    client = await createDisposableAccount({ prefix: "chat-web-sender" });
    professional = await createDisposableAccount({ prefix: "chat-web-recipient", professional: true });
    await regressionAdminClient().from("professionals").update({ whatsapp: "" }).eq("id", professional.professionalId!).throwOnError();
    await loginAs(page, client.email, client.password);
    const first = await page.request.post("/api/direct-chat", { data: { professionalId: professional.professionalId, message: "Hola, quisiera información del servicio." } });
    expect(first.status()).toBe(200);
    const { conversationId } = await first.json();
    expect(conversationId).toBeTruthy();
    await context.addCookies([{ name: "ccr_platform", value: "native", url: baseURL! }]);
    const second = await page.request.post("/api/direct-chat", { data: { professionalId: professional.professionalId, message: "Este seguimiento llega desde la misma cuenta." } });
    expect(second.status()).toBe(200);
    expect((await second.json()).conversationId).toBe(conversationId);
    await context.clearCookies({ name: "ccr_platform" });
    const thread = await page.request.get(`/api/direct-chat?id=${conversationId}`);
    expect(thread.status()).toBe(200);
    const data = await thread.json();
    expect(data.messages).toHaveLength(2);
    await gotoOK(page, `/mensajes?conversation=${conversationId}`);
    await expect(page.getByRole("paragraph").filter({ hasText: /^Este seguimiento llega desde la misma cuenta\.$/ })).toBeVisible();
    // 2026-12-27: the options of the conversation are in one "···" of its bar, not only a WhatsApp icon.
    await page.getByRole("button", { name: "Más opciones de la conversación", exact: true }).filter({ visible: true }).last().click();
    for (const name of ["Archivar", "Reportar y bloquear", "Eliminar"]) await expect(page.getByRole("menuitem", { name, exact: true }).filter({ visible: true })).toBeVisible();
    // No WhatsApp of the other person: the option is not offered.
    await expect(page.getByRole("menuitem", { name: /WhatsApp/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    if (test.info().project.name === "chromium-desktop") {
      const header = page.locator(".ccr-direct-chat-thread-header");
      await expect(header.getByRole("button", { name: /^(Archivar|Desarchivar)$/ })).toHaveCount(0);
      const row = page.locator(".ccr-desktop-conversation-row").filter({ has: page.getByRole("button", { name: /Más:/ }) }).first();
      const trigger = row.getByRole("button", { name: /Más:/ });
      await trigger.click();
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Archivar", exact: true })).toBeVisible();
      const box = await menu.boundingBox();
      const anchor = await trigger.boundingBox();
      expect(Math.abs(box!.y - anchor!.y)).toBeLessThan(100);
      await page.screenshot({ path: test.info().outputPath("mensajes-pc-menu.png") });
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await page.screenshot({ path: test.info().outputPath("mensajes-pc-limpio.png") });
      await trigger.click();
      // Its empty right edge: in the middle a long name is a button that opens the person's profile.
      const edge = (await header.boundingBox())!;
      await header.click({ position: { x: edge.width - 6, y: edge.height / 2 } });
      await expect(menu).toHaveCount(0);
      await trigger.click();
      await menu.getByRole("menuitem", { name: "Eliminar", exact: true }).click();
      await page.getByRole("dialog", { name: "¿Eliminar esta conversación?" }).getByRole("button", { name: "Cancelar", exact: true }).click();
      await expect(row).toBeVisible();
      await trigger.click();
      await menu.getByRole("menuitem", { name: "Archivar", exact: true }).click();
      await expect(row).toHaveCount(0);
    }

  } finally {
    if (client) await cleanupDisposableAccount(client);
    if (professional) await cleanupDisposableAccount(professional);
  }
});

for (const locale of ["es", "en"] as const) {
  test(`service drafts stay editable and leave a small keyboard gap in ${locale}`, async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(120_000);
    let client: DisposableAccount | undefined;
    let professional: DisposableAccount | undefined;
    try {
      client = await createDisposableAccount({ prefix: "chat-draft-spacing" });
      professional = await createDisposableAccount({ prefix: "chat-draft-pro", professional: true, publicDiscoverable: true, categoryId: "lavado_vehiculos" });
      const { regressionAdminClient } = await import("./seed");
      const { data: pro } = await regressionAdminClient().from("professionals").select("slug").eq("id", professional.professionalId!).single().throwOnError();
      // The page arrives with the channel already known (kept 60 s), so the recipient really has the app.
      await regressionAdminClient().from("user_push_tokens").insert({ user_id: professional.id, token: `regression-draft-${professional.id}`, platform: "android", is_active: true, last_seen_at: new Date().toISOString() }).throwOnError();
      await page.addInitScript(() => localStorage.setItem("ccr:native-first-run-onboarding:v12", "1"));
      await loginAs(page, client.email, client.password);
      const prefix = locale === "en" ? "/en" : "";
      // Reachability has its own regression suite. This draft/keyboard case
      // requires a reachable recipient regardless of the shared seed's push age.
      await page.route("**/api/direct-chat?conApp=*", route => {
        const ids = new URL(route.request().url()).searchParams.get("conApp")!.split(",");
        return route.fulfill({ json: { conApp: Object.fromEntries(ids.map(id => [id, true])) } });
      });
      await gotoOK(page, `${prefix}/profesionales/${pro!.slug}`);
      await waitForInteractivePage(page);
      await page.getByRole("button", { name: locale === "en" ? "Send message" : "Enviar mensaje", exact: true }).filter({ visible: true }).first().click();
      const field = page.locator(".ccr-direct-chat-composer textarea");
      await expect(field).toBeVisible();
      await expect(field).toHaveValue(locale === "en" ? /^Hi, I'm interested in your .+ service\. Are you available\?$/ : /^Hola, quisiera consultar por el servicio de .+\. ¿Tiene disponibilidad\?$/);
      const original = await field.inputValue();
      await field.fill(`${original}\n${locale === "en" ? "I'd like to discuss the details." : "Me gustaría conversar sobre los detalles."}`);
      await expect(field).toHaveValue(new RegExp(locale === "en" ? "discuss the details" : "conversar sobre los detalles"));
      // Editing a suggested draft must never deliver it automatically.
      await expect(page.getByText(locale === "en" ? "No messages yet" : "Todavía no hay mensajes", { exact: true })).toBeVisible();
      if (testInfo.project.name !== "chromium-desktop") {
        for (const native of [false, true]) {
          if (native) {
            await context.addCookies([{ name: "ccr_platform", value: "native", url: baseURL! }]);
            await page.evaluate(() => {
              document.documentElement.classList.add("ccr-native-app");
              document.body.classList.add("ccr-native-app");
            });
          }
          await field.focus();
          const geometry = await field.evaluate(element => {
            // Emulate the resized viewport atomically: browsers in CI have no OS keyboard.
            const root = document.documentElement;
            root.setAttribute("data-keyboard-open", "");
            root.style.setProperty("--app-visual-viewport-height", "480px");
            root.style.setProperty("--app-visual-viewport-top", "0px");
            root.style.setProperty("--app-keyboard-inset-bottom", "344px");
            const composer = element.closest("form")!;
            return { gap: composer.getBoundingClientRect().bottom - element.getBoundingClientRect().bottom, height: composer.getBoundingClientRect().height, bottom: composer.getBoundingClientRect().bottom };
          });
          // 8 px above the keyboard; 0 in a WebKit that passes for iOS 26, whose floating bar already brings its margin.
          expect(geometry.gap).toBeGreaterThanOrEqual(native ? 7 : 0);
          expect(geometry.gap).toBeLessThanOrEqual(14);
          expect(geometry.height).toBeLessThan(190);
          expect(geometry.bottom).toBeLessThanOrEqual(481);
        }
      }
    } finally {
      if (client) await cleanupDisposableAccount(client);
      if (professional) await cleanupDisposableAccount(professional);
    }
  });
}
