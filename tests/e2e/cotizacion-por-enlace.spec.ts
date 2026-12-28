import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "playwright/test";
import { apiJson, collectPageErrors, expectNoHorizontalOverflow, gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { expectInstantLoad } from "./instant-load";
import { estimateInput, json as estimateJson, post as estimatePost } from "./pro-private-estimate-publications-fixture";
import { local, ownerFixture } from "./pro-round2-fixture";
import { rowButton } from "./pro-quote-row-phone";
import { canRunSeededRegression, E2E_USERS } from "./seed";

// Una cotización que se manda por WhatsApp se responde en su enlace, sin cuenta ni correo (SQL 950), y el negocio registra lo que le dijeron por teléfono.
type Quote = { id: string; public_code: string; answer?: unknown };
const crear = async (page: Page, title: string) => {
  const r = await apiJson<{ quote: Quote }>(page, "/api/quotes", { method: "POST", body: { title, clientName: "Cliente de prueba", taxMode: "exento", validDays: 15, items: [{ description: "Pintura", quantity: 1, unit_price: 45000 }] } });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.quote.public_code).toMatch(/^[a-z0-9]{20}$/);
  return r.body.quote;
};
/** Quien recibe el enlace: un navegador sin sesión. */
async function invitado(browser: Browser, trabajo: (page: Page) => Promise<void>) {
  const contexto = await browser.newContext();
  try { await trabajo(await contexto.newPage()); } finally { await contexto.close(); }
}

test.describe("@seeded cotización por enlace", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");

  test("sin cuenta: se acepta con el nombre, se ve el total y no se repite; o no le interesa", async ({ page, browser }) => {
    test.slow();
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    const si = await crear(page, `Enlace sí ${Date.now()}`), no = await crear(page, `Enlace no ${Date.now()}`);
    test.skip(si.answer === undefined, "Esta base no tiene la 950.");
    try {
      await invitado(browser, async (visita) => {
        const errores = collectPageErrors(visita);
        await expectInstantLoad(visita, `/cotizacion/${si.public_code}`);
        await waitForInteractivePage(visita);
        // Ni el teléfono, ni el correo, ni los identificadores viajan al teléfono de quien abre el enlace.
        const html = await (await visita.request.get(`/cotizacion/${si.public_code}`)).text();
        for (const dato of [si.id, "client_phone", "client_email", "client_cedula", "professional_id"]) expect(html, dato).not.toContain(dato);
        expect(html).toMatch(/name="robots" content="noindex/);
        await visita.getByRole("button", { name: "Aceptar cotización", exact: true }).click();
        const paso = visita.locator('[data-cotizacion-paso="accept"]');
        await expect(paso).toContainText(/45[\s.,]?000/);
        await expect(paso).toContainText("No es un pago ni una firma legal.");
        await paso.getByRole("button", { name: "Confirmar y aceptar" }).click();
        await expect(paso.getByRole("alert")).toHaveText("Escriba su nombre.");
        await paso.getByLabel("Su nombre").fill("Ana Mora");
        for (const width of [320, 390, 1280]) { await visita.setViewportSize({ width, height: 800 }); await expectNoHorizontalOverflow(visita); }
        await paso.getByRole("button", { name: "Confirmar y aceptar" }).dblclick();
        await expect(visita.locator('[data-cotizacion-respuesta="accepted"]')).toContainText(/45[\s.,]?000/);
        await visita.reload();
        await expect(visita.locator('[data-cotizacion-respuesta="accepted"]')).toBeVisible();
        await expect(visita.locator("[data-cotizacion-responder]")).toHaveCount(0);
        // Quien tiene el enlace no ve el nombre que se escribió.
        await expect(visita.getByText("Ana Mora")).toHaveCount(0);

        await visita.goto(`/en/cotizacion/${no.public_code}`);
        await waitForInteractivePage(visita);
        await visita.locator("[data-cotizacion-responder] button").nth(1).click();
        await visita.locator('[data-cotizacion-paso="decline"] button').first().click();
        await expect(visita.locator('[data-cotizacion-respuesta="declined"]')).toBeVisible();
        expect(errores()).toEqual([]);
      });
      // Quien la hizo ve quién aceptó, desde el enlace del aviso.
      await gotoOK(page, `/dashboard/profesional?tab=quotes&ver=${si.id}`);
      await expect(page.locator('[data-cotizacion-respuesta-guardada="link"]').filter({ visible: true })).toContainText("Ana Mora aceptó en el enlace", { timeout: 20_000 });
    } finally {
      for (const q of [si, no]) await apiJson(page, "/api/quotes", { method: "PATCH", body: { id: q.id, action: "delete" } });
    }
  });

  test("el cliente aceptó por teléfono: queda como registrada por el negocio y se deshace", async ({ page }) => {
    test.slow();
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    const q = await crear(page, `Por teléfono ${Date.now()}`);
    test.skip(q.answer === undefined, "Esta base no tiene la 950.");
    try {
      await gotoOK(page, `/dashboard/profesional?tab=quotes&ver=${q.id}`);
      const bloque = page.locator("[data-cotizacion-respuesta-del-cliente]").filter({ visible: true });
      await expect(bloque.locator("[data-cotizacion-enlace]")).toHaveAttribute("href", new RegExp(q.public_code), { timeout: 20_000 });
      await bloque.locator("[data-cotizacion-el-cliente-acepto]").click();
      const ventana = page.getByRole("dialog").last();
      await ventana.getByText("Teléfono", { exact: true }).click();
      await ventana.getByRole("button", { name: "Registrar", exact: true }).click();
      await expect(bloque).toContainText("Registrada por su negocio");
      await expect(bloque).toContainText("Teléfono");
      await bloque.getByRole("button", { name: "Deshacer" }).click();
      await page.getByRole("button", { name: "Sí, deshacer" }).click();
      await expect(bloque.locator("[data-cotizacion-el-cliente-acepto]")).toBeVisible();
    } finally { await apiJson(page, "/api/quotes", { method: "PATCH", body: { id: q.id, action: "delete" } }); }
  });
});

for (const language of ["es", "en"] as const) test(`Mi negocio: se comparte por enlace sin correo, el cliente acepta y sigue al trabajo [${language}]`, async ({ page, browser }, info) => {
  test.setTimeout(600_000); local(info.project.use.baseURL);
  const en = language === "en", id = language + randomBytes(3).toString("hex"), f = await ownerFixture(page.context(), id);
  try {
    test.skip(!!(await f.db.from("pro_estimate_links").select("publication_id").limit(1)).error, "Esta base no tiene la 950.");
    const contexto = await estimateJson(page.context(), { view: "context", clientId: f.clientId });
    const guardada = await estimatePost(page.context(), f.owner, estimateInput(contexto, { title: `Por enlace ${id}`, currency: "CRC", validUntil: "2099-12-31" }));
    expect(guardada.status(), await guardada.text()).toBe(200);
    const { estimate } = await guardada.json() as { estimate: { id: string } };
    await gotoOK(page, `/${language}/dashboard/pro?tab=quotes`);
    const fila = page.locator(`[data-sales-estimate="private_estimate:${estimate.id}"]`), dueno = page.locator("[data-estimate-publications]");
    await expect(fila).toBeVisible({ timeout: 90_000 });
    await (await rowButton(fila, en ? "Preview" : "Vista previa")).click();
    await dueno.locator("[data-estimate-share-toggle]").click();
    const forma = dueno.locator("[data-estimate-share-form]");
    await forma.getByLabel(en ? "Customer email (optional)" : "Correo del cliente (opcional)", { exact: true }).fill("");
    await forma.locator("[data-estimate-share-link]").click();
    const enlace = dueno.locator("[data-estimate-link-value]");
    await expect(enlace).toHaveValue(/\/cotizacion\/[a-z0-9]{20}$/, { timeout: 90_000 });
    await expectNoHorizontalOverflow(page);
    const url = new URL(await enlace.inputValue());
    await invitado(browser, async (visita) => {
      await visita.goto(url.pathname);
      await waitForInteractivePage(visita);
      await visita.locator("[data-cotizacion-responder] button").first().click();
      await visita.locator('[data-cotizacion-paso="accept"] input[name="name"]').fill("Ana Mora");
      await visita.locator('[data-cotizacion-paso="accept"] button[type="submit"]').click();
      await expect(visita.locator('[data-cotizacion-respuesta="accepted"]')).toBeVisible();
    });
    // El aviso abre esa cotización, con quién aceptó y el paso al trabajo.
    const publicacion = (await f.db.from("pro_private_estimate_publications").select("id").eq("estimate_id", estimate.id).single().throwOnError()).data!;
    const aviso = async () => ((await f.db.from("notifications").select("data").eq("user_id", f.owner.id).eq("type", "quote_accepted")).data ?? [])[0]?.data as { link: string } | undefined;
    await expect.poll(async () => (await aviso())?.link, { timeout: 30_000 }).toContain(publicacion.id);
    await gotoOK(page, `${en ? "/en" : ""}${(await aviso())!.link}`);
    const estado = (await f.db.from("pro_private_estimate_publication_states").select("status").eq("publication_id", publicacion.id).single().throwOnError()).data!;
    expect(estado.status).toBe("accepted");
    await expect(page.locator('[data-cotizacion-respuesta-guardada="link"]').filter({ visible: true }).first()).toContainText("Ana Mora", { timeout: 90_000 });
  } finally { await f.cleanup(); }
});
