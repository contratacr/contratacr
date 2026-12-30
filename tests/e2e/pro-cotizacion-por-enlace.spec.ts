import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "playwright/test";
import { expectNoHorizontalOverflow, gotoOK, waitForInteractivePage } from "./helpers";
import { estimateInput, json as estimateJson, post as estimatePost } from "./pro-private-estimate-publications-fixture";
import { local, ownerFixture } from "./pro-round2-fixture";
import { rowButton } from "./pro-quote-row-phone";

// The part of "Mi negocio" of cotizacion-por-enlace.spec.ts: it makes its own business, so it runs only against the local database.
async function invitado(browser: Browser, trabajo: (page: Page) => Promise<void>) {
  const contexto = await browser.newContext();
  try { await trabajo(await contexto.newPage()); } finally { await contexto.close(); }
}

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
    await dueno.page().locator("[data-pro-quote-send]").click();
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
