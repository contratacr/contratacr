import { expect, test } from "playwright/test";

// El aviso de seguimiento solo se consulta si la visita YA contactó a alguien:
// o hay sesión, o quedó la marca en la cookie. Sin esa marca no se pedía nada y
// estas pruebas fallaban sin que hubiera nada roto en el producto.
async function marcarContactoPrevio(page: import("playwright/test").Page, info: import("playwright/test").TestInfo) {
  const base = String((info.project.use as { baseURL?: string }).baseURL ?? "http://localhost:3000");
  await page.context().addCookies([{ name: "ccr_whatsapp_contact", value: "e2e", url: base }]);
}

// La tarjeta solo sale en pantallas tranquilas (portada, Buscar, panel,
// Mensajes) y unos segundos después de llegar: se prueba en la portada y se
// le da tiempo.
const ESPERA = { timeout: 15_000 };

const followUp = {
  id: "00000000-0000-4000-8000-000000000134",
  professional_id: "00000000-0000-4000-8000-000000000001",
  professional_name: "Redes Bahía",
  service_name: "Reparación de computadoras",
  contact_method: "whatsapp",
  status: "contacted",
  contacted_at: new Date().toISOString(),
};

test("contact follow-up is readable and a window the person closes by deciding", async ({ page }) => {
  let action = "";
  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { followUp, pendingCount: 1, authenticated: false } });
      return;
    }
    action = String((route.request().postDataJSON() as { action?: string }).action ?? "");
    await route.fulfill({ json: { ok: true } });
  });

  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Seguimiento del servicio" });
  await expect(dialog).toBeVisible(ESPERA);
  await expect(dialog).toContainText("¿Contrató a Redes Bahía?");
  await expect(dialog).toContainText("Lo contactó por WhatsApp · Reparación de computadoras");
  await expect(dialog.getByRole("button", { name: "Sí, dejar una reseña" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Pregúnteme después" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "No lo contraté" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "No me respondió" })).toBeVisible();

  // A tap outside does not answer for the person.
  await page.mouse.click(8, 200);
  await expect(dialog).toBeVisible();

  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height);

  // En la búsqueda de la app una regla global quita la altura mínima de los
  // botones: con esas clases puestas, los de la tarjeta siguen midiendo 44 px.
  await page.evaluate(() => document.body.classList.add("ccr-native-app", "ccr-native-search-route"));
  const alturas = await dialog.locator("button:not([aria-label])").evaluateAll((botones) => botones.map((b) => Math.round(b.getBoundingClientRect().height)));
  expect(alturas).toHaveLength(4);
  for (const alto of alturas) expect(alto).toBe(44);

  await dialog.getByRole("button", { name: "Pregúnteme después" }).click();
  await expect(dialog).toBeHidden();
  expect(action).toBe("not_now");
});

test("a review with only stars asks before closing the follow-up form", async ({ page }) => {
  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { followUp, pendingCount: 1, authenticated: false } });
      return;
    }
    await route.fulfill({ json: { review: { contactId: followUp.id, professionalId: followUp.professional_id, professionalName: followUp.professional_name, needsName: true } } });
  });

  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  await page.getByRole("button", { name: "Sí, dejar una reseña" }).click(ESPERA);
  await expect(page.getByRole("heading", { name: "Dejar una reseña" })).toBeVisible();
  await page.getByRole("button", { name: "5 estrellas", exact: true }).click();
  await page.getByRole("button", { name: "Omitir por ahora" }).click();
  const warning = page.getByRole("dialog").filter({ hasText: "Tiene cambios sin guardar" });
  await expect(warning).toBeVisible();
  await warning.getByRole("button", { name: "Seguir editando" }).click();
  await expect(page.getByRole("heading", { name: "Dejar una reseña" })).toBeVisible();
  await page.getByRole("button", { name: "Omitir por ahora" }).click();
  await warning.getByRole("button", { name: "Salir sin guardar" }).click();
  await expect(page.getByRole("heading", { name: "Dejar una reseña" })).toBeHidden();
});

test("contact follow-up shows pending confirmations one at a time", async ({ page }) => {
  const queue = [
    { ...followUp, id: "00000000-0000-4000-8000-000000000201", professional_name: "Redes Bahía" },
    { ...followUp, id: "00000000-0000-4000-8000-000000000202", professional_name: "Juan Electricidad", service_name: "Electricidad" },
  ];
  let queueIndex = 0;
  const actions: string[] = [];

  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") {
      const item = queue[queueIndex] ?? null;
      await route.fulfill({ json: { followUp: item, pendingCount: item ? queue.length - queueIndex : 0, authenticated: false } });
      return;
    }
    actions.push(String((route.request().postDataJSON() as { action?: string }).action ?? ""));
    queueIndex += 1;
    await route.fulfill({ json: { ok: true } });
  });

  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Seguimiento del servicio" });
  await expect(dialog).toContainText("1 de 2 confirmaciones pendientes", ESPERA);
  await expect(dialog).toContainText("Redes Bahía");

  // Con una respuesta de verdad («No me respondió» o «No lo contraté») se pasa
  // a la siguiente: la persona está contestando y terminar la lista le toma un
  // toque más. «No me respondió» viaja aparte: es el dato de si el profesional
  // contesta (8-oct-2026).
  await dialog.getByRole("button", { name: "No me respondió" }).click();
  // Antes de la siguiente, se le ofrece buscar a otra persona para ese servicio.
  await expect(dialog).toContainText("Gracias por avisarnos");
  const otros = dialog.getByRole("link", { name: "Ver otros profesionales" });
  await expect(otros).toHaveAttribute("href", /\/profesionales\?q=Reparaci/);
  await dialog.getByRole("button", { name: "Cerrar por ahora" }).click();
  await expect(dialog).toContainText("Juan Electricidad", { timeout: 3000 });
  await expect(dialog).toContainText("Electricidad");
  await dialog.getByRole("button", { name: "No lo contraté" }).click();
  await expect(dialog).toBeHidden({ timeout: 3000 });
  expect(actions).toEqual(["no_response", "not_hired"]);
});

test("closing the review form without publishing asks the server for the single reminder", async ({ page }) => {
  const actions: string[] = [];
  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { followUp, pendingCount: 1, authenticated: false } });
      return;
    }
    const action = String((route.request().postDataJSON() as { action?: string }).action ?? "");
    actions.push(action);
    await route.fulfill({ json: action === "hired"
      ? { review: { contactId: followUp.id, professionalId: followUp.professional_id, professionalName: followUp.professional_name, needsName: true } }
      : { ok: true, reminder: true } });
  });

  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  await page.getByRole("button", { name: "Sí, dejar una reseña" }).click(ESPERA);
  await expect(page.getByRole("heading", { name: "Dejar una reseña" })).toBeVisible();
  await page.getByRole("button", { name: "Omitir por ahora" }).click();
  await expect(page.getByRole("heading", { name: "Dejar una reseña" })).toBeHidden();
  await expect.poll(() => actions).toEqual(["hired", "review_later"]);
});

test("«Pregúnteme después» deja de preguntar en esa visita aunque queden pendientes", async ({ page }) => {
  const queue = [
    { ...followUp, id: "00000000-0000-4000-8000-000000000301", professional_name: "Redes Bahía" },
    { ...followUp, id: "00000000-0000-4000-8000-000000000302", professional_name: "Juan Electricidad" },
  ];
  let queueIndex = 0;
  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") {
      const item = queue[queueIndex] ?? null;
      await route.fulfill({ json: { followUp: item, pendingCount: item ? queue.length - queueIndex : 0, authenticated: false } });
      return;
    }
    queueIndex += 1;
    await route.fulfill({ json: { ok: true } });
  });

  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Seguimiento del servicio" });
  await expect(dialog).toContainText("Redes Bahía");
  await dialog.getByRole("button", { name: "Pregúnteme después" }).click();
  await expect(dialog).toBeHidden();
  // «Pregúnteme después» también es «ahora no me pregunten»: la segunda no salta.
  await page.waitForTimeout(1500);
  await expect(dialog).toBeHidden();
});

test("contact follow-up names phone and email contact methods", async ({ page }) => {
  const methods = [
    { contact_method: "phone", text: "por llamada" },
    { contact_method: "email", text: "por correo" },
  ];

  for (const method of methods) {
    await page.route("**/api/contact/follow-up", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { followUp: { ...followUp, contact_method: method.contact_method }, pendingCount: 1, authenticated: false } });
        return;
      }
      await route.fulfill({ json: { ok: true } });
    });

    await marcarContactoPrevio(page, test.info());
  await page.goto("/");
    await expect(page.getByRole("dialog", { name: "Seguimiento del servicio" })).toContainText(method.text, ESPERA);
    await page.unroute("**/api/contact/follow-up");
  }
});

test("an anonymous review intent continues through login", async ({ page }) => {
  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { followUp, pendingCount: 1, authenticated: false } });
      return;
    }
    await route.fulfill({ status: 401, json: { authRequired: true } });
  });

  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  await page.getByRole("button", { name: "Sí, dejar una reseña" }).click(ESPERA);
  await expect(page).toHaveURL(/\/login$/);
});

// Reseñar sin cuenta: quien contactó desde ESTE dispositivo puede publicar su
// reseña dando solo el nombre. Lo que se protege es la cadena: sin la cookie del
// contacto, la ruta no acepta nada.
test("la reseña sin cuenta exige la cookie del contacto", async ({ page }) => {
  await page.goto("/");
  const sinCookie = await page.evaluate(async () => {
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        professionalId: "00000000-0000-4000-8000-000000000001",
        rating: 5,
        comment: "Intento sin haber contactado a nadie desde este dispositivo.",
        contactId: "00000000-0000-4000-8000-000000000134",
        clientName: "Alguien",
      }),
    });
    return res.status;
  });
  expect(sinCookie).toBe(401);

  // Con cookie, pero apuntando a un seguimiento que no existe: tampoco pasa.
  await page.context().addCookies([
    { name: "ccr_whatsapp_contact", value: "11111111-1111-4111-8111-111111111111", url: String((test.info().project.use as { baseURL?: string }).baseURL ?? "http://localhost:3000") },
  ]);
  const conCookieAjena = await page.evaluate(async () => {
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        professionalId: "00000000-0000-4000-8000-000000000001",
        rating: 5,
        comment: "Intento con una cookie que no abrió ese seguimiento.",
        contactId: "00000000-0000-4000-8000-000000000134",
        clientName: "Alguien",
      }),
    });
    return res.status;
  });
  expect(conCookieAjena).toBe(401);
});

test('back means "later" and stays on the page', async ({ page }) => {
  const actions: string[] = [];
  await page.route("**/api/contact/follow-up", async (route) => {
    if (route.request().method() === "GET") { await route.fulfill({ json: { followUp, pendingCount: 1, authenticated: false } }); return; }
    actions.push(String((route.request().postDataJSON() as { action?: string }).action ?? ""));
    await route.fulfill({ json: { ok: true } });
  });
  await marcarContactoPrevio(page, test.info());
  await page.goto("/");
  // Someone who has touched the page: Safari's Back skips a step added to a page nobody has touched yet.
  await page.locator("h1").first().click();
  const dialog = page.getByRole("dialog", { name: "Seguimiento del servicio" });
  await expect(dialog).toBeVisible(ESPERA);
  await page.goBack();
  await expect(dialog).toBeHidden();
  expect(new URL(page.url()).pathname).toBe("/");
  await expect.poll(() => actions).toEqual(["not_now"]);
});
