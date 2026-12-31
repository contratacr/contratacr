import { completeAdminMfa } from "./admin-mfa-helper";
import { expect, test, type Page } from "playwright/test";
import { expectHealthyPage, expectVisibleText, gotoOK, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, ensureRegressionSeed, regressionAdminClient, type RegressionSeedState } from "./seed";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";

const adminRoutes = [
  { path: "/admin", marker: /Resumen|Panel de administracion|Panel de administraci.n/i },
  { path: "/admin/verificacion", marker: /Verificacion|Verificaci.n/i },
  { path: "/admin/identificaciones", marker: /Consultar identificaci.n|Identificaciones/i },
  { path: "/admin/usuarios", marker: /Usuarios/i },
  { path: "/admin/reportes", marker: /Reportes/i },
  { path: "/admin/aseguradoras", marker: /Aseguradoras/i },
  { path: "/admin/servicios", marker: /Servicios/i },
  { path: "/admin/categorias", marker: /Servicios/i },
  { path: "/admin/publicaciones", marker: /Proyectos/i },
  { path: "/admin/empleos", marker: /Empleos/i },
  // La sección se llama «Promociones» desde el cambio de nombres; la dirección
  // se conserva para no romper enlaces guardados.
  { path: "/admin/promociones", marker: /Promociones/i },
  { path: "/admin/cuentas", marker: /Cuentas/i },
  { path: "/admin/soporte", marker: /Soporte/i },
  { path: "/admin/analitica", marker: /Analitica|Anal.tica/i },
  { path: "/admin/cobertura", marker: /Cobertura/i },
  { path: "/admin/costos", marker: /Costos/i },
  { path: "/admin/actividad", marker: /Resumen|Actividad reciente/i },
  { path: "/admin/resenas", marker: /Rese.nas|Reseñas/i },
  { path: "/admin/conversaciones", marker: /Conversaciones por responder/i },
  { path: "/admin/salud", marker: /Salud operativa/i },
] as const;

async function loginAdmin(page: Page, account: DisposableAccount) {
  await resetAuth(page);
  await gotoOK(page, "/admin");
  await waitForInteractivePage(page);
  await page.getByPlaceholder(/Correo de administrador/i).fill(account.email);
  await page.getByPlaceholder(/Contrase.a|Contrasena/i).fill(account.password);
  await page.getByRole("button", { name: /Ingresar/i }).click();
  await expect(page.getByPlaceholder(/Correo de administrador/i)).toBeHidden({ timeout: 20_000 });
  await completeAdminMfa(page, account.email);
}

test.describe("@admin surfaces", () => {
  let seed: RegressionSeedState | null = null;

  test.beforeAll(async () => {
    if (canRunSeededRegression()) seed = await ensureRegressionSeed();
  });

  test("admin entry shows the restricted login when signed out", async ({ page }) => {
    await resetAuth(page);
    await gotoOK(page, "/admin");
    await expect(page.getByText(/Panel de administracion|Panel de administraci.n/i).first()).toBeVisible();
    await expect(page.getByPlaceholder(/Correo de administrador/i)).toBeVisible();
    await expect(page.getByPlaceholder(/Contrase.a|Contrasena/i)).toBeVisible();
    await expectHealthyPage(page);
  });

  test("admin APIs reject unauthenticated access", async ({ request }) => {
    const routes = [
      "/api/admin/identificaciones",
      "/api/admin/projects",
      "/api/admin/users",
      "/api/admin/providers",
      "/api/admin/reports",
      "/api/admin/conversaciones",
      "/api/admin/moderacion",
      "/api/admin/permisos",
      "/api/admin/salud",
      "/api/admin/support",
      "/api/admin/costs",
      "/api/admin/accounts",
      "/api/admin/insurers",
      "/api/admin/pending-counts",
      "/api/admin/reviews",
      "/api/admin/marketplace?kind=jobs",
      "/api/admin/marketplace?kind=offers",
      "/api/admin/coverage",
    ];

    for (const route of routes) {
      const response = await request.get(route);
      expect([401, 403], `${route} must reject unauthenticated access`).toContain(response.status());
    }

    for (const method of ["patch", "delete"] as const) {
      const response = await request[method]("/api/admin/reviews", {
        data: { id: "00000000-0000-4000-8000-000000000000", action: "hide", reason: "E2E guard" },
      });
      expect([401, 403], `admin reviews ${method} must reject unauthenticated access`).toContain(response.status());
    }
    const marketplace = await request.patch("/api/admin/marketplace", { data: { kind: "offers", id: "00000000-0000-4000-8000-000000000000", status: "paused" } });
    expect([401, 403]).toContain(marketplace.status());
  });

  for (const role of ["client", "professional"] as const) {
    test(`admin access denied to a signed-in ${role} without ending their session`, async ({ page }) => {
      test.setTimeout(180_000);
      let account: DisposableAccount | undefined;
      try {
        account = await createDisposableAccount({ prefix: `admin-denied-${role}` });
        const database = regressionAdminClient();
        // Claiming admin in editable auth metadata must never grant admin access.
        const { error: metadataError } = await database.auth.admin.updateUserById(account.id, {
          user_metadata: { role: "admin", onboarding_completed: true },
        });
        if (metadataError) throw metadataError;
        const { error: roleError } = await database.from("profiles").update({ role }).eq("id", account.id);
        if (roleError) throw roleError;
        await loginAs(page, account.email, account.password);

        for (const route of [...adminRoutes, { path: "/admin/campanas" }, { path: "/admin/contactos" },
          { path: `/admin/usuarios/${account.id}` }, { path: `/admin/proveedores/${account.id}` }]) {
          await gotoOK(page, route.path);
          await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
          await expect(page.getByText("No tiene permisos para acceder a esta sección.", { exact: false })).toBeVisible();
          await expect(page.getByPlaceholder(/Correo de administrador/i)).toHaveCount(0);
        }
        for (const path of ["/api/admin/users", "/api/admin/projects", "/api/admin/pending-counts"]) {
          expect((await page.request.get(path)).status()).toBe(403);
        }
        await page.getByRole("link", { name: "Volver al inicio" }).click();
        await expect(page).toHaveURL(/\/$/);
        expect((await page.context().cookies()).some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"))).toBe(true);
        await gotoOK(page, "/en/admin/usuarios");
        await expect(page.getByRole("heading", { name: "Access restricted" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
      } finally {
        await cleanupDisposableAccount(account);
      }
    });
  }

  test("admin panel sections render with an isolated disposable administrator", async ({ page }) => {
    test.setTimeout(180_000);
    let account: DisposableAccount | undefined;
    try {
      account = await createDisposableAccount({ prefix: "admin-cycle", admin: true });
      await loginAdmin(page, account);
      await expectVisibleText(page.locator("body"), adminRoutes[0].marker);

      for (const route of adminRoutes) {
        await gotoOK(page, route.path);
        await expectVisibleText(page.locator("body"), route.marker);
        await expectHealthyPage(page);
      }

      if (seed) {
        for (const detail of [
          { path: `/admin/usuarios/${seed.clientId}`, marker: /ContrataCR|B.squeda de usuarios/i },
          { path: `/admin/proveedores/${seed.professionalId}`, marker: /Redes Bahía|Proveedor/i },
        ]) {
          await gotoOK(page, detail.path);
          await expectVisibleText(page.locator("body"), detail.marker);
          await expectHealthyPage(page);
        }
      }
    } finally {
      await cleanupDisposableAccount(account);
    }
  });

  test("admin sections act on real data: marketplace moderation, coverage, services, reviews and growth", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "Requires the isolated test project.");
    test.slow();
    const admin = regressionAdminClient();
    const state = seed ?? (await ensureRegressionSeed());
    const offerTitle = `Oferta admin regression ${Date.now()}`;
    let account: DisposableAccount | undefined;
    let offerId = "";
    try {
      const { data: inserted, error } = await admin
        .from("professional_offers")
        .insert({
          professional_id: state.professionalId,
          title: offerTitle,
          description: "Oferta sembrada por la regresión del panel admin para moderarla desde la interfaz real.",
          offer_type: "service_offer",
          service_label: "Redes e internet",
          image_urls: ["https://res.cloudinary.com/demo/image/upload/sample.jpg"],
          price_now: 50000,
          price_before: 65000,
          currency: "CRC",
          price_unit: "total",
          location_label: "Todo Costa Rica",
          status: "published",
        })
        .select("id")
        .single();
      if (error || !inserted) throw error ?? new Error("Could not seed the admin offer");
      offerId = inserted.id;

      account = await createDisposableAccount({ prefix: "admin-actions", admin: true });
      await loginAdmin(page, account);
      page.on("dialog",dialog=>void dialog.accept("Revisión administrativa de prueba"));

      // Ofertas: the owner finds the publication with its creator and moderates it.
      await gotoOK(page, "/admin/promociones");
      await expectVisibleText(page.locator("body"), /en esta vista/);
      await page.getByPlaceholder(/Título, servicio, ubicación, creador o correo/).filter({ visible: true }).first().fill(offerTitle);
      const row = page.locator("li").filter({ hasText: offerTitle }).first();
      await expect(row).toBeVisible();
      await expect(row.getByText("Redes Bahía")).toBeVisible();
      await expect(row.getByText("Publicada", { exact: true })).toBeVisible();
      await row.getByRole("button", { name: /^Pausar$/ }).click();
      // Desde el 26-sep las promociones se filtran por estado: al pausarla, la
      // fila pasa a la pestaña «Pausadas» (y al publicarla, a «Publicadas»).
      const pestana = async (nombre: string) => {
        const boton = page.getByRole("button", { name: new RegExp(`^${nombre}`) }).filter({ visible: true }).first();
        if (await boton.count()) await boton.click();
      };
      await pestana("Pausadas");
      await expect(row.getByText("Pausada", { exact: true })).toBeVisible();
      await expect.poll(async () => (await admin.from("professional_offers").select("status").eq("id", offerId).single()).data?.status).toBe("paused");
      await row.getByRole("button", { name: /^Publicar$/ }).click();
      await pestana("Publicadas");
      await expect(row.getByText("Publicada", { exact: true })).toBeVisible();
      await expect.poll(async () => (await admin.from("professional_offers").select("status").eq("id", offerId).single()).data?.status).toBe("published");
      await row.getByRole("button", { name: /^Marcar vencida$/ }).click();
      await pestana("Vencidas");
      await expect(row.getByText("Vencida", { exact: true })).toBeVisible();
      await expect.poll(async () => (await admin.from("professional_offers").select("status").eq("id", offerId).single()).data?.status).toBe("expired");
      await row.getByRole("button", { name: /^Retirar de publicación$/ }).click();
      await expect(row).toBeHidden();
      await expect.poll(async () => (await admin.from("moderation_holds").select("active").eq("target_type","offer").eq("target_id",offerId).single()).data?.active).toBe(true);
      expect((await admin.from("professional_offers").select("id").eq("id",offerId).single()).data?.id).toBe(offerId);
      await expectHealthyPage(page);

      // Empleos: the seeded SG job lists its creator, its WhatsApp clicks and views
      // (applications no longer exist) and can be edited from the row.
      await gotoOK(page, "/admin/empleos");
      await expectVisibleText(page.locator("body"), /en esta vista/);
      await page.getByPlaceholder(/Título, servicio, ubicación, creador o correo/).filter({ visible: true }).first().fill("Redes Bahía");
      await expect(page.locator("li").filter({ hasText: "Redes Bahía" }).first()).toBeVisible();
      const jobRow = page.locator("li").filter({ hasText: "Redes Bahía" }).first();
      await expect(jobRow.getByText(/clics? a WhatsApp/)).toBeVisible();
      await expect(jobRow.getByText(/postulaci(?:ón|ones)/)).toHaveCount(0);
      await jobRow.getByRole("button", { name: "Editar texto" }).click();
      await expect(jobRow.locator("[data-publication-editor] input[name=title]")).not.toHaveValue("");
      await jobRow.getByRole("button", { name: "Cancelar" }).click();
      await expect(jobRow.locator("[data-publication-editor]")).toHaveCount(0);
      await expectHealthyPage(page);

      // Cobertura: services with supply, every province, a canton by search.
      await gotoOK(page, "/admin/cobertura");
      await expectVisibleText(page.locator("body"), /Servicios con oferta/);
      // Every category is on screen, with its services, and the category filter narrows the list.
      await expect(page.getByRole("button", { name: /^Hogar/ }).first()).toBeVisible();
      await expect(page.getByText("Fontanería", { exact: true }).first()).toBeVisible();
      await page.getByLabel("Filtrar por categoría").selectOption({ index: 1 });
      await expect(page.getByText(/\d+ · \d+/).first()).toBeVisible();
      await page.getByLabel("Filtrar por categoría").selectOption("all");
      // The filter bar answers "who offers X here?" with the actual professionals.
      await page.getByLabel("Servicio", { exact: true }).selectOption("redes_internet");
      // El recuento de cobertura recorre a todos los profesionales del servicio:
      // con la base llena tarda más que los 12 s de la espera por defecto y la
      // prueba acusaba a la pantalla de no responder cuando solo iba lenta.
      // «profesionales?» pedía "profesionale"+s: con UN profesional la pantalla
      // dice "1 profesional cumple" y la prueba no lo reconocía. El recuento,
      // además, recorre a todos los profesionales del servicio y puede tardar
      // más que la espera por defecto.
      await expectVisibleText(page.locator("body"), /\d+ profesional(?:es)? cumplen?/, 40_000);
      await expect(page.getByText("Redes Bahía").first()).toBeVisible();
      await page.getByLabel("Provincia", { exact: true }).selectOption("al");
      await expect(page.getByText(/Con sede aquí|Atiende aquí|Todo el país/).first()).toBeVisible();
      await page.getByRole("button", { name: /Limpiar filtros/ }).click();
      await page.getByRole("button", { name: /Provincias y cantones/ }).click();
      for (const province of ["San José", "Alajuela", "Cartago", "Heredia", "Guanacaste", "Puntarenas", "Limón"]) {
        await expect(page.getByRole("button", { name: new RegExp(`^${province}`) }).first()).toBeVisible();
      }
      await page.getByPlaceholder(/Buscar provincia o cantón/).filter({ visible: true }).first().fill("Atenas");
      await expect(page.getByText("Atenas", { exact: true }).first()).toBeVisible();
      await expectHealthyPage(page);

      // Servicios: categories fold with counts; a search shows the service with its professionals.
      await gotoOK(page, "/admin/servicios");
      const homeGroup = page.getByRole("button", { name: /^Hogar/ }).first();
      await expect(homeGroup).toBeVisible();
      await expect(homeGroup).toContainText(/servicios · \d+ con profesionales/);
      await page.getByPlaceholder(/Buscar servicio o categoría/).filter({ visible: true }).first().fill("Redes e internet");
      await expect(page.getByText(/\d+ profesionales · \d+ verificados/).first()).toBeVisible();
      await expectHealthyPage(page);

      // Reseñas: the professional behind a seeded review is named, never the generic label.
      await gotoOK(page, "/admin/resenas");
      await expect(page.getByText("Redes Bahía").first()).toBeVisible();
      await expectHealthyPage(page);

      // Verificación names the identification type of everyone waiting.
      await gotoOK(page, "/admin/verificacion");
      await page.getByRole("button", { name: /^Todos/ }).click();
      await expect(page.getByText(/Nacional|Jurídica|DIMEX|NITE|Manual/).first()).toBeVisible();

      // Analítica reads in plain words (sections since 634b6cd56, 2026-10-31: Resumen, Contactos, Adquisición, Web y apps;
      // the default period is 7 days, compared with the 7 before; «Todo el tiempo» stays apart).
      await gotoOK(page, "/admin/analitica");
      await expectVisibleText(page.locator("body"), /Todo el tiempo/);
      await gotoOK(page, "/admin/analitica?period=week");
      await expectVisibleText(page.locator("body"), /Últimos 7 días/);
      await expectVisibleText(page.locator("body"), /Comparado con el periodo anterior equivalente/);
      await expectVisibleText(page.locator("body"), /Actividad de servicios/);
      await expectVisibleText(page.locator("body"), /Qué buscan vs\. qué ofrecemos/);
      await waitForInteractivePage(page);
      const analyticsSection = (name: string) => page.getByRole("navigation", { name: "Secciones de analítica" }).getByRole("button", { name, exact: true });
      await analyticsSection("Contactos").click();
      await expect(page.getByTestId("admin-contact-segments")).toBeVisible();
      await expect(page.locator('[data-contact-segment="services"]')).toContainText("Servicios");
      await expect(page.locator('[data-contact-segment="jobs"]')).toContainText("Empleos");
      await analyticsSection("Adquisición").click();
      await expectVisibleText(page.locator("body"), /Origen de las cuentas/);
      await analyticsSection("Web y apps").click();
      await expectVisibleText(page.locator("body"), /Uso de web y apps/);
      await expectHealthyPage(page);

      // Resumen: what needs attention today, new accounts and recent activity, in words.
      await gotoOK(page, "/admin");
      await expectVisibleText(page.locator("body"), /Qué necesita su atención|Nada pendiente hoy/);
      await expectVisibleText(page.locator("body"), /Verificaciones por revisar/);
      await expectVisibleText(page.locator("body"), /Cuentas nuevas/);
      await expectVisibleText(page.locator("body"), /Actividad reciente/);
      await expectHealthyPage(page);

      // The account page reads top to bottom: identity, verification, client, professional, reach, support, network, danger zone.
      await gotoOK(page, `/admin/usuarios/${state.professionalUserId}`);
      for (const heading of [/Verificación de identidad/, /Como cliente/, /Como profesional/, /Reseñas recibidas/, /Empleos publicados/, /(?:Ofertas|Promociones) publicadas/, /Alcance del perfil/, /Casos de soporte/, /Reportes recibidos/, /Eliminar esta cuenta al 100%/]) {
        await expectVisibleText(page.locator("body"), heading);
      }
      await expectHealthyPage(page);
    } finally {
      if (offerId) {
        await admin.from("notifications").delete().eq("type", "followed_professional_activity").eq("data->>content_id", offerId);
        await admin.from("professional_activity").delete().eq("content_id", offerId);
        await admin.from("professional_offers").delete().eq("id", offerId);
      }
      await cleanupDisposableAccount(account);
    }
  });

  test("admin deletes support cases, reports and whole accounts, and a renamed service shows everywhere", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "Requires the isolated test project.");
    test.slow();
    const admin = regressionAdminClient();
    const state = seed ?? (await ensureRegressionSeed());
    const stamp = Date.now();
    const startedAt = new Date(stamp - 60_000).toISOString();
    let account: DisposableAccount | undefined;
    let victim: DisposableAccount | undefined;
    let ticketId = "";
    let reportId = "";
    const renamedId = "redes_internet";
    const original = (await admin.from("categories").select("name, name_en, group_id, is_hidden, es_salud, supports_videoconsulta").eq("id", renamedId).maybeSingle()).data;
    const renameService = (label: string) => page.request.patch("/api/admin/categories", { data: { id: renamedId, label, labelEn: original?.name_en, groupId: original?.group_id, isHidden: original?.is_hidden, esSalud: original?.es_salud, supportsVideoconsulta: original?.supports_videoconsulta } });
    try {
      const ticket = await admin.from("support_tickets").insert({ user_id: state.clientId, name: "Estudio Delta", email: "e2e.client@contratacr.test", subject: `Caso admin regression ${stamp}`, message: "Caso sembrado por la regresión para eliminarlo desde el panel.", status: "open", topic: "cuenta" }).select("id").single();
      if (ticket.error || !ticket.data) throw ticket.error ?? new Error("ticket");
      ticketId = ticket.data.id;
      const report = await admin.from("reports").insert({ professional_id: state.professionalId, professional_name: "Redes Bahía", reason: `Reporte admin regression ${stamp}`, reporter_email: "e2e.client@contratacr.test", status: "open" }).select("id").single();
      if (report.error || !report.data) throw report.error ?? new Error("report");
      reportId = report.data.id;
      victim = await createDisposableAccount({ prefix: "admin-delete" });
      account = await createDisposableAccount({ prefix: "admin-deleter", admin: true });
      await loginAdmin(page, account);

      // Soporte: open the case and delete it with its thread.
      await gotoOK(page, "/admin/soporte");
      await page.getByText(`Caso admin regression ${stamp}`).first().click();
      await expectVisibleText(page.locator("body"), /Eliminar caso/);
      page.once("dialog", (dialog) => void dialog.accept());
      await page.getByRole("button", { name: /Eliminar caso/ }).click();
      await expect.poll(async () => (await admin.from("support_tickets").select("id").eq("id", ticketId).maybeSingle()).data).toBeNull();
      ticketId = "";
      await expectHealthyPage(page);

      // Reportes: resolve with a reason and preserve the record and audit.
      await gotoOK(page, "/admin/reportes");
      const reportRow = page.locator("article").filter({ hasText: `Reporte admin regression ${stamp}` }).first();
      await expect(reportRow).toBeVisible();
      await reportRow.getByRole("button",{name:"Atender y ver historial"}).click();
      await page.getByLabel("Motivo (si hay sanción, se le envía a la persona afectada)").fill("Caso revisado con evidencia de prueba");
      await page.getByRole("button",{name:"Resolver con motivo"}).click();
      await expect.poll(async () => (await admin.from("reports").select("status").eq("id", reportId).single()).data?.status).toBe("resolved");
      expect((await admin.from("moderation_actions").select("id").eq("report_id",reportId)).data?.length).toBeGreaterThan(0);
      await expectHealthyPage(page);

      // Usuarios: delete a whole account from its profile (confirm + typed word).
      await gotoOK(page, `/admin/usuarios/${victim.id}`);
      await expectVisibleText(page.locator("body"), /Eliminar esta cuenta al 100%/);
      page.on("dialog", (dialog) => void (dialog.type() === "prompt" ? dialog.accept("ELIMINAR") : dialog.accept()));
      // Subscribe before the hard navigation. WebKit can normalize history
      // between commit and DOMContentLoaded; verify the destination and its UI.
      const deletedResponse = page.waitForResponse(response => response.request().method() === "DELETE" && response.url().includes("/api/admin/users?"), { timeout: 60_000 });
      const returnedToUsers = page.waitForURL(/\/admin\/usuarios\?deleted=1/, { timeout: 60_000, waitUntil: "commit" });
      await page.getByRole("button", { name: /Eliminar cuenta/ }).click();
      expect((await deletedResponse).status()).toBe(200);
      await returnedToUsers;
      await expect(page.getByRole("heading", { name: "Usuarios", exact: true })).toBeVisible();
      await expect.poll(async () => {
        const { data } = await admin.auth.admin.getUserById(victim!.id);
        return data?.user ? "exists" : "gone";
      }, { timeout: 30_000 }).toBe("gone");
      await expectHealthyPage(page);

      // Servicios: a renamed service is what the server renders, not only what the browser patches later.
      // Renamed as the panel does it: the edit publishes the catalogue at once (the database itself is read every 15 minutes, a51d6f66).
      const marker = `Redes e internet ${stamp}`;
      const renamed = await renameService(marker);
      expect(renamed.status(), await renamed.text()).toBe(200);
      await expect.poll(async () => (await page.request.get(`/profesionales?categoria=${renamedId}`)).text().then((html) => html.includes(marker)), { timeout: 45_000, intervals: [2_000] }).toBe(true);
      const professionalSlug = (await admin.from("professionals").select("slug").eq("id", state.professionalId).single()).data?.slug;
      expect(professionalSlug).toBeTruthy();
      await expect.poll(async () => (await page.request.get(`/profesionales/${professionalSlug}`)).text().then((html) => html.includes(marker)), { timeout: 45_000, intervals: [2_000] }).toBe(true);
    } finally {
      if (original) await renameService(original.name).catch(() => undefined);
      if (original) await admin.from("categories").update({ name: original.name }).eq("id", renamedId);
      if (ticketId) await admin.from("support_tickets").delete().eq("id", ticketId);
      if (reportId) await admin.from("reports").delete().eq("id", reportId);
      await cleanupDisposableAccount(victim).catch(() => undefined);
      // The finalizer anonymizes the request (user_id becomes null), so the
      // per-account cleanup cannot find it; remove what this test produced.
      await admin.from("account_deletion_requests").delete().is("user_id", null).eq("status", "completed").gte("requested_at", startedAt);
      await cleanupDisposableAccount(account);
    }
  });

  test("verification badge matches every account shown in the pending queue", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "Needs the isolated regression environment.");
    const account = await createDisposableAccount({ prefix: "admin-queue-count", admin: true });
    try {
      await loginAdmin(page, account);
      const [badgeResponse, queueResponse] = await Promise.all([
        page.request.get("/api/admin/pending-counts"),
        page.request.get("/api/admin/providers?status=pending"),
      ]);
      expect(badgeResponse.status()).toBe(200);
      expect(queueResponse.status()).toBe(200);
      const badge = await badgeResponse.json();
      const queue = await queueResponse.json();
      expect(queue.providers.length).toBe(badge.verificacion);
      expect((queue.counts.pending ?? 0) + (queue.counts.under_appeal ?? 0)).toBe(badge.verificacion);
      expect(new Set(queue.providers.map((row: { account_id: string }) => row.account_id)).size).toBe(badge.verificacion);
    } finally {
      await cleanupDisposableAccount(account);
    }
  });

  // WhatsApp outreach for verification is written by hand from this queue (business
  // -initiated templates would leave replies in an inbox nobody reads). What the
  // panel automates is the tally: who is still waiting for a first message.
  test("the verification queue records who was already written to by WhatsApp", async ({ page }) => {
    test.skip(!canRunSeededRegression(), "Needs the seeded regression environment.");
    const account = await createDisposableAccount({ prefix: "admin-outreach", admin: true });
    const admin = regressionAdminClient();
    let loggedProfessionalId: string | null = null;
    try {
      await loginAdmin(page, account);

      const before = await (await page.request.get("/api/admin/providers?status=uncontacted")).json();
      const target = (before.providers ?? [])[0];
      test.skip(!target, "No pending professional with a WhatsApp number to contact.");
      expect(target.last_contacted_at ?? null).toBeNull();

      const marked = await page.request.post("/api/admin/providers/contacted", { data: { professionalId: target.id } });
      expect(marked.status()).toBe(200);
      loggedProfessionalId = target.id;

      // The stamp is what moves the row out of "still waiting for a first message".
      const after = await (await page.request.get("/api/admin/providers?status=pending")).json();
      const row = (after.providers ?? []).find((candidate: { id: string }) => candidate.id === target.id);
      expect(row?.last_contacted_at).toBeTruthy();
      expect(after.uncontacted).toBe((before.uncontacted ?? 0) - 1);

      // Still pending review: writing to someone does not verify them.
      expect(row?.verification_status === "pending" || row?.verification_status === "under_appeal").toBe(true);
      await expectHealthyPage(page);
    } finally {
      if (loggedProfessionalId) {
        await admin.from("provider_verification_log").delete().eq("professional_id", loggedProfessionalId).eq("action", "whatsapp_manual");
      }
      await cleanupDisposableAccount(account);
    }
  });
});
