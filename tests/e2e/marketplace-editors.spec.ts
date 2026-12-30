import { expect, test, type Page } from "playwright/test";
import { expectHealthyPage, expectVisibleText, gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS, ensureRegressionSeed, regressionAdminClient } from "./seed";

// Block A of docs/quality-roadmap.md: the marketplace editors through the real
// screens. marketplace-lifecycle.spec.ts proves the APIs; this file proves the
// forms, the detail pages, the edit pages and the owner managers a professional
// actually uses — on desktop and on the phone layout.

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z9Z8AAAAASUVORK5CYII=",
  "base64",
);


// Desktop edits inside a modal; the phone layout navigates to the edit page.
// Either way the same form shows up with the saved values.
// `boton`: lo que dice el botón en la ficha («Editar», en corto, porque va
// en media columna); `label`: el título del editor que abre («Editar promoción»).
// Publicar deja en la ficha, cuya dirección es «nombre-códigocorto» desde el
// 28-sep (ya no lleva el id completo). El id sale de la respuesta de la API.
const FICHA = (seccion: "promociones" | "empleos") => new RegExp(`/${seccion}/(?!publicar|mis-)[^/?#]+(?:\\?|$)`);
async function publicarYAbrirFicha(page: Page, seccion: "promociones" | "empleos", boton: RegExp) {
  const api = seccion === "promociones" ? "/api/offers" : "/api/jobs/posts";
  const respuesta = page.waitForResponse((r) => new URL(r.url()).pathname === api && r.request().method() === "POST", { timeout: 45_000 });
  await page.getByRole("button", { name: boton }).click();
  const cuerpo = await (await respuesta).json() as { id?: string };
  await page.waitForURL(FICHA(seccion), { timeout: 45_000, waitUntil: "domcontentloaded" });
  return String(cuerpo.id ?? "");
}

// Los dos formularios van por pasos desde el 10-dic-2026 (GrupoDePaso): los campos son los mismos, uno a la vista por paso, y al
// final un resumen con «Editar» en cada fila. Al corregir, el formulario abre en ese resumen.
type Formulario = ReturnType<Page["locator"]>;
async function alPaso(form: Formulario, destino: number) {
  const paso = form.locator("[data-form-paso]");
  for (let actual = Number(await paso.getAttribute("data-form-paso")); actual < destino; actual += 1) {
    await form.locator("[data-pasos-siguiente]").click();
    await expect(paso).toHaveAttribute("data-form-paso", String(actual + 1));
  }
}
/** The service picker is a trigger button that reveals a search box. */
async function elegirServicioDeOferta(page: Page) {
  await page.locator("#offer-service").click();
  await page.getByPlaceholder(/Ejemplo: Redes e internet/).fill("Desarrollo");
  await page.locator("#offer-service-options").getByRole("option").first().click();
}
/** Abre la fila del resumen, cambia el campo y vuelve al resumen, que ya enseña lo nuevo. */
async function corregir(form: Formulario, fila: string, campo: string, valor: string, enElResumen: RegExp | string = valor) {
  await form.locator(`[data-resumen-editar="${fila}"]`).click();
  await form.locator(campo).fill(valor);
  const resumen = form.locator("[data-pasos-resumen]");
  await expect(async () => {
    if (!(await resumen.isVisible())) await form.locator("[data-pasos-siguiente]").click({ timeout: 2_000 });
    await expect(resumen).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(form.locator(`[data-resumen-fila="${fila}"]`)).toContainText(enElResumen);
}

async function openOwnerEditor(page: Page, label: string, editPath: RegExp, boton: string | RegExp = label) {
  // «Editar» llega pintado del servidor: un clic antes de hidratar no abre
  // nada (en un servidor de desarrollo lento se pulsaba a los 0,5 s).
  await waitForInteractivePage(page);
  await page.getByRole("button", { name: boton }).or(page.getByRole("link", { name: boton })).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog").filter({ hasText: label });
  // `isVisible()` NO espera: la opción `timeout` que llevaba aquí se ignora y
  // la respuesta es inmediata. En computadora el editor abre en una ventana y
  // no navega, así que si la ventana todavía no estaba pintada en ese mismo
  // instante la prueba se iba a esperar una navegación que nunca pasa y moría a
  // los 30 s. Se espera de verdad, y a lo que ocurra primero: la ventana o la
  // página de edición.
  const abierto = await Promise.race([
    dialog.waitFor({ state: "visible", timeout: 30_000 }).then(() => "ventana" as const).catch(() => null),
    page.waitForURL(editPath, { waitUntil: "domcontentloaded", timeout: 30_000 }).then(() => "pagina" as const).catch(() => null),
  ]);
  expect(abierto, `el editor «${label}» no abrió ni como ventana ni como página`).toBeTruthy();
  return abierto === "ventana" ? dialog : page.locator("main");
}

// After a save the detail is re-rendered on the server; CI runners can take
// longer than the default expectation, and a single reload settles the rare
// case where the router still shows the previous payload.
async function expectUpdatedDetail(page: Page, text: string) {
  const updated = page.getByText(text).first();
  if (!(await updated.isVisible({ timeout: 15_000 }).catch(() => false))) await page.reload();
  await expectVisibleText(page.locator("body"), text, 30_000);
}
async function openItemActions(page: Page, card: ReturnType<Page["locator"]>) {
  const mas = card.getByRole("button", { name: /M[aá]s opciones|More options/i }).first();
  // El «···» vive dentro de la tarjeta desplegada: si está plegada (al cambiar
  // de pestaña se pliega), primero se abre.
  if (!(await mas.isVisible().catch(() => false))) {
    const plegada = card.locator('button[aria-expanded="false"]').first();
    if (await plegada.count()) await plegada.click();
  }
  await mas.click();
}

// The opened row menu is portaled to avoid clipping by scrolling cards.
// Scope to its menu role so a page-header "Publicar" can never be the match.
async function chooseItemAction(card: ReturnType<Page["locator"]>, label: RegExp) {
  await card.page().getByRole("menu").filter({ visible: true }).getByRole("menuitem", { name: label }).click();
}

const LOCAL_STACK = process.env.LOCAL_REGRESSION_SEED === "1";

/** ¿Hay dónde subir una imagen en este entorno?
 *
 *  La promoción exige imagen, así que esta prueba solo puede pasar por el
 *  formulario real donde `/api/upload/photo` funcione. Antes eso se decidía con
 *  `LOCAL_REGRESSION_SEED`, una variable que SOLO pone el flujo de CI: en la
 *  máquina de quien desarrolla la prueba tomaba el camino del formulario, la
 *  subida respondía 503 y fallaba siempre —un rojo permanente que no decía nada
 *  del código—. Ahora se le pregunta al entorno en vez de adivinar. */
async function hayServidorDeImagenes(page: Page): Promise<boolean> {
  const estado = await page.evaluate(async () => {
    try {
      const res = await fetch("/api/upload/photo", { method: "POST", body: new FormData() });
      return res.status;
    } catch {
      return 0;
    }
  });
  // 503 = sin Cloudinary/R2 configurados. Cualquier otra respuesta (400 por
  // venir sin archivo, 401 por sesión) significa que la ruta sí puede subir.
  return estado !== 503 && estado !== 0;
}

async function createOfferThroughApi(page: Page, title: string) {
  const admin = regressionAdminClient();
  const professionalId = (await ensureRegressionSeed()).professionalId;
  const { data: professional, error } = await admin
    .from("professionals")
    .select("portfolio_urls,portfolio_items,services,category_id")
    .eq("id", professionalId)
    .single();
  if (error || !professional) throw error ?? new Error("Redes Bahía fixture not found");
  const items = Array.isArray(professional.portfolio_items)
    ? (professional.portfolio_items as Array<{ url?: string; image_url?: string; photos?: string[] }>)
    : [];
  const imageUrl = (Array.isArray(professional.portfolio_urls) ? professional.portfolio_urls[0] : null)
    || items.flatMap((item) => [item.url, item.image_url, ...(item.photos ?? [])]).find(Boolean);
  expect(imageUrl, "Redes Bahía needs one existing image to seed an offer").toBeTruthy();
  const services = Array.isArray(professional.services)
    ? (professional.services as Array<{ id?: string; serviceId?: string; name?: string; label?: string }>)
    : [];
  const service = services[0] ?? {};
  const response = await page.evaluate(async (body) => {
    const res = await fetch("/api/offers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }, {
    professional_id: professionalId,
    service_category_id: service.id || service.serviceId || professional.category_id,
    title,
    description: "Oferta sembrada por la regresión para validar edición, pausa y republicación desde la interfaz real.",
    offer_type: "service_offer",
    service_label: service.name || service.label || "Servicio profesional",
    image_urls: [imageUrl],
    price_now: 45000,
    price_before: 60000,
    currency: "CRC",
    price_unit: "total",
    location_label: "Todo Costa Rica",
    valid_until: null,
    quantity_available: 3,
    status: "published",
  });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  const id = (response.body as { id?: string; offer?: { id?: string } }).id ?? (response.body as { offer?: { id?: string } }).offer?.id;
  expect(id, JSON.stringify(response.body)).toBeTruthy();
  return id as string;
}

test.describe.configure({ mode: "serial" });

test.describe("@seeded marketplace editors through the real screens", () => {
  test.skip(!canRunSeededRegression(), "Requires prepared ContrataCR/SG test fixtures.");
  const stamp = Date.now();
  const offerTitle = `Oferta UI regression ${stamp}`;
  const jobTitle = `Empleo UI regression ${stamp}`;
  const created = { offerId: "", jobId: "" };

  test.beforeAll(async () => {
    await ensureRegressionSeed();
  });

  test.afterAll(async () => {
    // The advertising-parity check counts Redes Bahía' rows, so anything this
    // file created must be gone before verify-regression-pair runs.
    const admin = regressionAdminClient();
    const contentIds = [created.offerId, created.jobId].filter(Boolean);
    // Publishing also writes the follower feed; those rows would point at
    // content that no longer exists and trip the isolation check.
    if (contentIds.length) {
      await admin.from("notifications").delete().eq("type", "followed_professional_activity").in("data->>content_id", contentIds);
      await admin.from("professional_activity").delete().in("content_id", contentIds);
    }
    if (created.offerId) await admin.from("professional_offers").delete().eq("id", created.offerId);
    if (created.jobId) await admin.from("job_posts").delete().eq("id", created.jobId);
  });

  test("publishes an offer from the form, edits it, pauses and republishes it from the manager", async ({ page }) => {
    test.slow();
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);

    if (LOCAL_STACK || !(await hayServidorDeImagenes(page))) {
      // Sin servidor de imágenes (/api/upload/photo responde 503) la promoción
      // no se puede crear desde el formulario, porque exige imagen: se siembra
      // por la API con una de las imágenes que ya tiene Redes Bahía. El
      // formulario con subida real lo ejercita el flujo móvil contra el
      // proyecto de prueba.
      created.offerId = await createOfferThroughApi(page, offerTitle);
      await gotoOK(page, `/promociones/${created.offerId}`);
    } else {
      await gotoOK(page, "/promociones/publicar");
      await expectVisibleText(page.locator("body"), /Publicar promoción/);
      await page.locator('input[name="title"]').fill(offerTitle);
      await elegirServicioDeOferta(page);
      const pasos = page.locator("main");
      await alPaso(pasos, 3);
      await page.locator('input[name="price_now"]').fill("45000");
      await page.locator('input[name="price_before"]').fill("60000");
      // Moneda, unidad y cantidad viven plegadas en «Más opciones» (2a32a250):
      // hay que abrir el pliegue antes de escribir la cantidad.
      await page.getByText(/^Más opciones/).click();
      await page.locator('input[name="quantity_available"]').fill("3");
      await alPaso(pasos, 5);
      await page.locator('textarea[name="description"]').fill("Oferta publicada desde el formulario real por la regresión, con imagen, precio y cantidad.");
      await page.locator('input[type="file"]').setInputFiles({ name: "e2e-offer.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG });
      // The picker decodes the file before it counts as attached; wait for the preview.
      await expect(page.locator('img[src^="blob:"]').first()).toBeVisible({ timeout: 15_000 });
      await alPaso(pasos, 7);
      created.offerId = await publicarYAbrirFicha(page, "promociones", /^Publicar promoción$/);
    }
    await expectVisibleText(page.locator("body"), offerTitle);
    await expectVisibleText(page.locator("body"), /45[\s.,]?000/);
    await expectHealthyPage(page);

    // Owner actions on the detail lead to the edit form with the saved values.
    const offerEditor = await openOwnerEditor(page, "Editar promoción", /\/promociones\/[^/?#]+\/editar/, /^Editar$/);
    await expect(offerEditor.locator('input[name="title"]')).toHaveValue(offerTitle);
    await corregir(offerEditor, "que", 'input[name="title"]', `${offerTitle} editada`);
    await corregir(offerEditor, "precio", 'input[name="price_now"]', "40000", /40[\s.,]?000/);
    await offerEditor.getByRole("button", { name: /^Guardar cambios$/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 45_000 });
    await page.waitForURL(FICHA("promociones"), { timeout: 45_000, waitUntil: "domcontentloaded" });
    await expectUpdatedDetail(page, `${offerTitle} editada`);
    await expectVisibleText(page.locator("body"), /40[\s.,]?000/);
    await expectHealthyPage(page);

    // Manager: close, then publish again. «Pausar» se retiró: hacía lo mismo
    // que «Cerrar promoción» (la saca del tablero y la manda a «Inactivas») y
    // las dos se deshacían con «Volver a publicar». Y en la tarjeta ya no se
    // escribe el estado: la pestaña lo dice.
    await gotoOK(page, "/promociones/mis-promociones");
    // The card toggle is a client button: a click before hydration is lost (dev compiles slowly).
    await waitForInteractivePage(page);
    const card = page.locator("article").filter({ hasText: `${offerTitle} editada` }).first();
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: new RegExp(`${offerTitle} editada`) }).first().click();
    await openItemActions(page, card);
    await chooseItemAction(card, /^Cerrar promoción$/);
    // Con pocas publicaciones no se dibujan etapas y la lista sale entera; en
    // cuanto hay suficientes, una cerrada se va a «Inactivas». La cuenta de
    // pruebas acumula publicaciones entre corridas, así que la prueba cambia de
    // pestaña cuando esa pestaña existe.
    const cerradas = page.getByRole("tab", { name: /Inactivas/ }).or(page.getByRole("button", { name: /^Inactivas/ })).filter({ visible: true }).first();
    if (await cerradas.count()) await cerradas.click();
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: new RegExp(`${offerTitle} editada`) }).first().click();
    await openItemActions(page, card);
    // El menú es consciente del estado: una publicación cerrada ya no ofrece
    // «Publicar oferta» sino «Volver a publicar».
    await chooseItemAction(card, /^Volver a publicar$/);
    const activas = page.getByRole("tab", { name: /Activas/ }).or(page.getByRole("button", { name: /^Activas/ })).filter({ visible: true }).first();
    if (await activas.count()) await activas.click();
    // En «Activas» el estado NO se escribe en la tarjeta: todas están
    // publicadas y repetiría la pestaña. Lo que se comprueba es que la
    // publicación volvió a la lista viva.
    await expect(card).toBeVisible();
    await expectHealthyPage(page);
  });

  test("publishes a remote job from the form, edits it and closes the vacancy from the manager", async ({ page }) => {
    test.slow();
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);

    await gotoOK(page, "/empleos/publicar");
    await expectVisibleText(page.locator("body"), /Publicar empleo/);
    // El selector de servicio es un botón pintado del servidor: se espera a
    // que la página hidrate antes de abrirlo.
    await waitForInteractivePage(page);
    await page.locator('input[name="title"]').fill(jobTitle);
    // El empleo dice a qué oficio pertenece: de ahí sale a quién se le avisa.
    // Mismo buscador que «Servicio que necesitas» al publicar un proyecto.
    await page.locator("text=/Ej\\.: fontanería|E\\.g\\. plumbing/").first().click();
    await page.getByPlaceholder(/Buscar servicio|Search service/).fill("Desarrollo web");
    await page.getByRole("button", { name: /^Desarrollo web$/ }).first().click();
    // Antes de publicar se ve a cuántos les llegará el aviso y de qué servicio:
    // así un servicio mal elegido salta a la vista (caso del 6-oct-2026).
    await expect(page.locator("[data-destinatarios-vacante]")).toContainText(/Se le avisar. a \d+ profesional(?:es)? de Desarrollo web/);
    // Employment type and experience keep their defaults.
    const pasos = page.locator("main");
    await alPaso(pasos, 4);
    await page.getByRole("radio", { name: /^Remoto$/ }).click();
    await alPaso(pasos, 5);
    await page.locator('input[name="openings"]').fill("2");
    await alPaso(pasos, 6);
    await page.locator('textarea[name="description"]').fill("Empleo publicado desde el formulario real por la regresión para validar edición y cierre de vacante.");
    await page.getByLabel(/Responsabilidades 1/).fill("Completar el trabajo descrito");
    await page.getByLabel(/Requisitos 1/).fill("Experiencia demostrable");
    await alPaso(pasos, 8);
    created.jobId = await publicarYAbrirFicha(page, "empleos", /^Publicar empleo$/);
    await expectVisibleText(page.locator("body"), jobTitle);
    await expectVisibleText(page.locator("body"), /Remoto/);
    await expectHealthyPage(page);

    const jobEditor = await openOwnerEditor(page, "Editar empleo", /\/empleos\/[^/?#]+\/editar/, /^Editar(?: empleo)?$/);
    await expect(jobEditor.locator('input[name="title"]')).toHaveValue(jobTitle);
    await corregir(jobEditor, "puesto", 'input[name="title"]', `${jobTitle} editado`);
    await corregir(jobEditor, "vacantes", 'input[name="openings"]', "1", /^\D*1 /);
    await jobEditor.getByRole("button", { name: /^Guardar cambios$/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 45_000 });
    await page.waitForURL(FICHA("empleos"), { timeout: 45_000, waitUntil: "domcontentloaded" });
    await expectUpdatedDetail(page, `${jobTitle} editado`);
    await expectHealthyPage(page);

    await gotoOK(page, "/empleos/mis-empleos");
    // The card toggle is a client button: a click before hydration is lost (dev compiles slowly).
    await waitForInteractivePage(page);
    const card = page.locator("article").filter({ hasText: `${jobTitle} editado` }).first();
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: new RegExp(`${jobTitle} editado`) }).first().click();
    await openItemActions(page, card);
    await chooseItemAction(card, /^Cerrar vacante$/);
    // Misma regla que en Promociones: cuando hay etapas, lo cerrado se va a su
    // pestaña, y el estado solo se escribe en la tarjeta cuando está ahí.
    // Empleos es masculino: la pestaña dice «Inactivos» (Promociones, «Inactivas»).
    const cerradasEmpleos = page.getByRole("tab", { name: /Inactivos/ }).or(page.getByRole("button", { name: /^Inactivos/ })).filter({ visible: true }).first();
    if (await cerradasEmpleos.count()) await cerradasEmpleos.click();
    // En la tarjeta ya no se escribe el estado: la pestaña «Inactivos» lo dice.
    await expect(card).toBeVisible();
    await expectHealthyPage(page);

    // A closed vacancy is no longer on the public board.
    await gotoOK(page, "/empleos");
    await expect(page.getByText(`${jobTitle} editado`)).toHaveCount(0);
  });

  // El formulario marca responsabilidades y requisitos como opcionales. La API
  // los exigía igual y devolvía 400: en producción nadie pudo publicar un empleo
  // sin llenarlos (18-sep-2026), y ninguna prueba lo vio porque todas los
  // llenaban. Esta publica SOLO con lo obligatorio.
  test("publica un empleo solo con los campos obligatorios", async ({ page }) => {
    test.slow();
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, "/empleos/publicar");
    // The streamed form can be visible before its controlled inputs hydrate.
    // Wait for the shared interactive-page contract before entering the title.
    await waitForInteractivePage(page);
    const titulo = `Empleo mínimo ${Date.now()}`;
    await page.locator('input[name="title"]').fill(titulo);
    // El servicio TAMBIÉN es obligatorio: de ahí sale a quién se le avisa la
    // vacante. Esta prueba llenaba el camino mínimo de antes, sin él.
    await page.locator("text=/Ej\\.: fontanería|E\\.g\\. plumbing/").first().click();
    await page.getByPlaceholder(/Buscar servicio|Search service/).fill("Desarrollo web");
    await page.getByRole("button", { name: /^Desarrollo web$/ }).first().click();
    const pasos = page.locator("main");
    await alPaso(pasos, 4);
    await page.getByRole("radio", { name: /^Remoto$/ }).click();
    await alPaso(pasos, 6);
    await page.locator('textarea[name="description"]').fill("Empleo publicado solo con los campos obligatorios para validar el camino mínimo.");
    await alPaso(pasos, 8);
    await expect(page.locator('input[name="title"]')).toHaveValue(titulo);
    const id = await publicarYAbrirFicha(page, "empleos", /^Publicar empleo$/);
    await expectVisibleText(page.locator("body"), titulo);
    await regressionAdminClient().from("job_posts").delete().eq("id", id);
  });

  test("publicar oferta avisa cuando en realidad es una vacante", async ({ page }) => {
    await ensureRegressionSeed();
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, "/promociones/publicar");
    await waitForInteractivePage(page);
    // El aviso va en el paso de la descripción (5), que es donde se escribe.
    const pasos = page.locator("main");
    await page.locator('input[name="title"]').fill("Operario en techos");
    await elegirServicioDeOferta(page);
    await alPaso(pasos, 3);
    await page.locator('input[name="price_now"]').fill("45000");
    await alPaso(pasos, 5);
    await page.locator('textarea[name="description"]').fill("Ocupo un operario con experiencia comprobable, tiempo completo, salario quincenal.");
    await page.waitForTimeout(600);
    const aviso = page.getByText(/parece una vacante/i);
    await expect(aviso).toBeVisible();
    await expect(page.getByRole("link", { name: /Publicarlo como empleo/i })).toBeVisible();
    // Y una oferta de verdad NO lo dispara.
    await page.locator('textarea[name="description"]').fill("");
    const anterior = page.locator('[data-pasos-atras], button[data-native-back="offer-form"]').filter({ visible: true }).first();
    for (let paso = 4; paso >= 1; paso -= 1) {
      await anterior.click();
      await expect(pasos.locator("[data-form-paso]")).toHaveAttribute("data-form-paso", String(paso));
    }
    await page.locator('input[name="title"]').fill("2x1 en mantenimiento de aire acondicionado");
    await alPaso(pasos, 5);
    await page.locator('textarea[name="description"]').fill("Promoción de setiembre: limpieza y recarga de gas con 20% de descuento.");
    await page.waitForTimeout(600);
    await expect(page.getByText(/parece una vacante/i)).toHaveCount(0);
  });
});
