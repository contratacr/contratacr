import { expect, test, type Locator, type Page } from "playwright/test";
import { expectHealthyPage, gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { canRunSeededRegression, E2E_USERS, ensureRegressionSeed, regressionAdminClient, type RegressionSeedState } from "./seed";

test.describe.configure({ mode: "serial" });

async function expandFirstCardWithActions(page: Page) {
  const expandable = page.locator('article button[aria-expanded="false"], [id^="booking-"] button[aria-expanded="false"], [id^="project-"] button[aria-expanded="false"]').filter({ visible: true }).first();
  await expect(expandable).toBeVisible();
  await expandable.click();
}

async function visibleMoreOptions(page: Page) {
  return page.getByRole("button", { name: /M[aá]s opciones|More options|M[aá]s|More/i }).filter({ visible: true }).first();
}

async function resolveMoreOptions(page: Page) {
  const trigger = await visibleMoreOptions(page);
  const ready = await expect(trigger).toBeVisible({ timeout: 6_000 }).then(() => true, () => false);
  if (!ready) await expandFirstCardWithActions(page);
  await expect(trigger).toBeVisible({ timeout: 12_000 });
  return trigger;
}

async function expectVerticalMenuInsideViewport(page: Page, trigger: Locator) {
  await expect(trigger).toBeVisible();
  await expect(async () => {
    if (await trigger.getAttribute("aria-expanded") !== "true") await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true", { timeout: 2_000 });
  }).toPass({ timeout: 12_000 });
  const menu = page.getByRole("menu").filter({ visible: true }).first();
  await expect(menu).toBeVisible();
  const geometry = await menu.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const items = Array.from(node.querySelectorAll('[role="menuitem"]')).map((item) => item.getBoundingClientRect());
    return {
      box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
      viewport: { width: document.documentElement.clientWidth, height: window.visualViewport?.height ?? window.innerHeight },
      items: items.map((item) => ({ left: item.left, top: item.top, right: item.right, bottom: item.bottom })),
    };
  });
  expect(geometry.box.left).toBeGreaterThanOrEqual(0);
  expect(geometry.box.top).toBeGreaterThanOrEqual(0);
  expect(geometry.box.right).toBeLessThanOrEqual(geometry.viewport.width + 1);
  expect(geometry.box.bottom).toBeLessThanOrEqual(geometry.viewport.height + 1);
  expect(geometry.items.length).toBeGreaterThan(0);
  for (let index = 1; index < geometry.items.length; index += 1) {
    expect(geometry.items[index].top).toBeGreaterThanOrEqual(geometry.items[index - 1].bottom - 1);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await trigger.click();
  await expect(menu).toBeVisible();
  // Click a visible gutter point. Scrolling a very tall main to its first
  // pixel can fight the panel's own scroll restoration on long lists.
  await page.mouse.click(4, Math.floor((page.viewportSize()?.height ?? 844) / 2));
  await expect(menu).toBeHidden();
}

test.describe("@visual recent bug contracts", () => {
  test.skip(!canRunSeededRegression(), "Requires prepared ContrataCR/SG test fixtures.");
  let seed: RegressionSeedState;

  test.beforeAll(async () => {
    seed = await ensureRegressionSeed();
  });

  test("web test keeps the production navbar, WhatsApp flow and footer at both viewports", async ({ page }) => {
    const lavacar = await createDisposableAccount({ prefix: "contacto-ficha", professional: true, publicDiscoverable: true, categoryId: "lavado_vehiculos" });
    try {
    const lavacarSlug = String((await regressionAdminClient().from("professionals").select("slug").eq("id", lavacar.professionalId!).single().throwOnError()).data!.slug);
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await gotoOK(page, "/");
      if (viewport.width < 600) {
        await page.getByRole("button", { name: /Abrir men[uú]|Open menu/i }).first().click();
      }
      await expect(page.getByText(/^Asistente$|^Assistant$/i).filter({ visible: true })).toHaveCount(0);
      await expect(page.getByRole("contentinfo")).toBeVisible();
      await expect(page.locator("[data-mobile-bottom-navigation]:visible, nav.fixed.bottom-0:visible")).toHaveCount(0);
      await expect(page.getByText(/^Mensajes$|^Messages$/i).filter({ visible: true })).toHaveCount(0);
      await expectHealthyPage(page);

      // A service that takes requests: «Cotizar» is the one way to write (owner 2026-12-10); a walk-in one keeps WhatsApp.
      for (const [slug, contacto] of [[seed.professionalSlug, /^(Cotizar|Solicitar cotización)$/], [lavacarSlug, /^WhatsApp$/i]] as const) {
        await gotoOK(page, `/profesionales/${slug}`);
        // La ficha termina de armarse con los horarios: pulsando antes, el clic caía
        // sobre el hueco de carga y se iba a otra pantalla.
        await waitForInteractivePage(page);
        await expect(page.getByRole("button", { name: contacto }).filter({ visible: true }).first()).toBeVisible();
        await expect(page.getByRole("button", { name: /Enviar mensaje|Send message/i }).filter({ visible: true })).toHaveCount(0);
      }
    }
    } finally { await cleanupDisposableAccount(lavacar); }
  });

  test("professional registration is turquoise text for client-only accounts and hidden for providers", async ({ page }) => {
    // Two disposable accounts and four real logins across desktop and phone.
    test.slow();
    let clientOnly: DisposableAccount | undefined;
    let provider: DisposableAccount | undefined;
    try {
      clientOnly = await createDisposableAccount({ prefix: "client-navbar" });
      provider = await createDisposableAccount({ prefix: "provider-navbar", professional: true });
      for (const width of [1366, 390]) {
        await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
        await loginAs(page, clientOnly.email, clientOnly.password);
        await gotoOK(page, "/");
        const clientNavigation = width < 600
          ? page.getByRole("dialog", { name: /Men[uú]|Menu/i })
          : page.getByRole("banner");
        if (width < 600) {
          const navbar = page.getByTestId("landing-navbar").filter({ visible: true });
          await expect(navbar).toHaveAttribute("data-hydrated", "true");
          await navbar.getByRole("button", { name: /Abrir men[uú]|Open menu/i }).click();
          await expect(clientNavigation).toBeVisible();
        }
        const link = clientNavigation.getByRole("link", { name: /^(Ofrecer mis servicios|Para negocios y profesionales)$/i }).filter({ visible: true }).first();
        await expect(link).toBeVisible();
        await expect(link.locator("svg")).toHaveCount(width < 600 ? 1 : 0);
        const style = await link.evaluate((node) => {
          const computed = getComputedStyle(node);
          return { color: computed.color, background: computed.backgroundColor };
        });
        expect(style.color).toBe("rgb(0, 159, 217)");
        expect(style.background).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);

        await loginAs(page, provider.email, provider.password);
        await gotoOK(page, "/");
        const providerNavigation = width < 600
          ? page.getByRole("dialog", { name: /Men[uú]|Menu/i })
          : page.getByRole("banner");
        if (width < 600) {
          const navbar = page.getByTestId("landing-navbar").filter({ visible: true });
          await expect(navbar).toHaveAttribute("data-hydrated", "true");
          await navbar.getByRole("button", { name: /Abrir men[uú]|Open menu/i }).click();
          await expect(providerNavigation).toBeVisible();
        }
        await expect(providerNavigation.getByRole("link", { name: /^Ofrecer mis servicios$/i })).toHaveCount(0);
        if (width < 600) {
          // The account block: photo, whole name and «Ir a Mi panel» (2026-12-30).
          const account = providerNavigation.locator("[data-menu-account]");
          await expect(account).toHaveText(new RegExp(`^${provider.businessName}\\s*Ir a Mi panel$`));
          await expect(account).toHaveAttribute("href", /\/dashboard\/profesional/);
        } else {
          const accountMenu = providerNavigation
            .getByRole("button", { name: provider.businessName, exact: true })
            .filter({ visible: true })
            .first();
          await expect(accountMenu).toBeVisible();
          await accountMenu.click();
          // Its first row, photo and name over «Mi panel», opens the panel (owner 2026-12-22, same rows as the phone menu).
          const panel = providerNavigation.getByRole("link", { name: /Mi panel$/i }).filter({ visible: true });
          await expect(panel).toBeVisible();
          await expect(panel).toHaveText(new RegExp(`^${provider.businessName}\\s*Mi panel$`));
          await expect(panel).toHaveAttribute("href", /\/dashboard\/profesional/);
        }
      }
    } finally {
      await cleanupDisposableAccount(provider);
      await cleanupDisposableAccount(clientOnly);
    }
  });

  test("every three-dot panel menu is vertical, visible and closes by Escape/outside click", async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);

    // Citas ya no se reservan desde el app (RESERVAR_POR_CALENDARIO), así que la
    // pestaña no tiene citas activas que desplegar; el «···» de una lista se
    // comprueba en Proyectos, Empleos y Promociones.
    for (const route of [
      "/dashboard/profesional?tab=sent_projects",
      `/dashboard/profesional?tab=jobs&job=${seed.publishedJobId}`,
      `/dashboard/profesional?tab=offers&offer=${seed.publishedOfferId}`,
    ]) {
      await gotoOK(page, route);
      await expectVerticalMenuInsideViewport(page, await resolveMoreOptions(page));
      await expectHealthyPage(page);
    }

    await expectHealthyPage(page);
  });

  test("paired actions keep equal geometry and compact dialogs stay centered", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    // Citas ya no se reservan desde el app y la pestaña no tiene citas activas
    // que desplegar: la pareja de acciones se mide en un proyecto propio
    // («Ver proyecto» + «Editar», con el «···» al lado).
    await gotoOK(page, "/dashboard/profesional?tab=sent_projects");
    const booking = page.locator('[id^="project-"]').first();
    await expect(booking).toBeVisible();
    await booking.locator("button[aria-expanded='false']").first().click();
    const actions = booking.locator("button, a").filter({ hasText: /^(Ver solicitud|Editar|View request|Edit)$/i });
    await expect(actions).toHaveCount(2);
    const boxes = await actions.evaluateAll((nodes) => nodes.map((node) => {
      const box = node.getBoundingClientRect();
      // A label that no longer fits pushes scrollWidth past the visible width.
      return { width: box.width, height: box.height, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth };
    }));
    expect(Math.abs(boxes[0].height - boxes[1].height)).toBeLessThanOrEqual(1);
    expect(Math.abs(boxes[0].width - boxes[1].width)).toBeLessThanOrEqual(2);
    // Both labels stay on ONE line at 390px — no overflow, no second row.
    for (const box of boxes) {
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
      expect(box.height).toBeLessThanOrEqual(48);
    }

    // Use the professional's own public profile: the blocked self-action is the
    // compact informational dialog from the recent responsive bug report.
    await gotoOK(page, `/profesionales/${seed.professionalSlug}`);
    // «Ver disponibilidad» salió de la ficha junto con las citas: el aviso de
    // «esta es tu propia ficha» lo abre ahora cualquier botón de contacto.
    const serviceRequest = page
      .getByRole("button", { name: /WhatsApp|Llamar|Call|Correo|Email/i })
      .filter({ visible: true })
      .first();
    await expect(serviceRequest).toBeVisible();
    // El botón existe desde el servidor pero solo abre el diálogo cuando la
    // ficha ya está viva; pulsado antes, no pasa nada. Se reintenta en vez de
    // esperar un tiempo fijo.
    const dialog = page.getByRole("dialog").filter({ visible: true }).first();
    await expect(async () => {
      if (!(await dialog.count())) await serviceRequest.click({ timeout: 5_000 });
      await expect(dialog).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    const centered = await dialog.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const screen = node.parentElement?.getBoundingClientRect();
      if (!screen) throw new Error("Centered dialog screen is missing");
      return {
        horizontalDelta: Math.abs((box.left + box.width / 2) - (screen.left + screen.width / 2)),
        verticalDelta: Math.abs((box.top + box.height / 2) - (screen.top + screen.height / 2)),
        top: box.top,
        bottom: box.bottom,
        screenTop: screen.top,
        screenBottom: screen.bottom,
      };
    });
    expect(centered.horizontalDelta).toBeLessThanOrEqual(2);
    expect(centered.verticalDelta).toBeLessThanOrEqual(2);
    expect(centered.top).toBeGreaterThanOrEqual(centered.screenTop - 1);
    expect(centered.bottom).toBeLessThanOrEqual(centered.screenBottom + 1);
  });

  test("brand loading mark uses the breathing animation without remount flicker", async ({ page }) => {
    await gotoOK(page, "/profesionales");
    const contract = await page.evaluate(async () => {
      const mark = document.createElement("img");
      mark.className = "ccr-brand-loading-mark";
      document.body.appendChild(mark);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const style = getComputedStyle(mark);
      const result = {
        animationName: style.animationName,
        animationDuration: style.animationDuration,
        opacity: Number(style.opacity),
      };
      mark.remove();
      return result;
    });
    expect(contract.animationName).toMatch(/breathe/i);
    expect(contract.animationDuration).not.toBe("0s");
    expect(contract.opacity).toBeGreaterThan(0);
  });
});
