import { test, expect, type Page } from "playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { createDisposableAccount, cleanupDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";
import { expectNoHorizontalOverflow } from "./helpers";
import { expectInstantLoad } from "./instant-load";

// Solicitudes guiadas y propuestas estructuradas (2026-11-30, migración 650, local con el directorio encendido).
// Cubre, en computadora y teléfono:
//  1. el cliente publica paso a paso (2026-12-11: una pantalla por pregunta del servicio) y ve el resumen antes de publicar;
//  2. un profesional ve respuestas y fotos y manda una propuesta (rango con validación y "necesito visitar");
//  3. el cliente compara las propuestas lado a lado (más nueva primero) y elige una: se abre la conversación;
//  4. al otro profesional le llega el aviso de que se cerró;
//  5. el teléfono del cliente es privado hasta elegir, y después solo lo recibe el elegido; un profesional nunca ve
//     la propuesta de otro (RLS con la sesión real);
//  6. "Solicitar cotización" desde el perfil: en Mensajes si el profesional usa la app (tarjeta con "Enviar propuesta") y si
//     no por WhatsApp (texto prellenado, sin fotos, cédula ni teléfono del cliente).
// Solo cuentas desechables en la base local; se limpian al final.
test.describe.configure({ mode: "serial" });
test.use({ serviceWorkers: "block" });

const db = regressionAdminClient();
const CATEGORY = "plomeria";
const CLIENT_PHONE = "+50670009988";
// Unique per run (desktop and mobile run at the same time and the column is unique); valid physical-ID shape.
const CLIENT_CEDULA = `1${String(Date.now()).slice(-8)}`;
let client: DisposableAccount;
let proA: DisposableAccount;
let proB: DisposableAccount;
let projectId = "";
let proBProposalId = "";
const projects: string[] = [];

async function signIn(page: Page, baseURL: string, account: DisposableAccount) {
  await page.context().clearCookies();
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => { await page.context().addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const }))); } } });
  expect((await auth.auth.signInWithPassword({ email: account.email, password: account.password })).error).toBeNull();
}
async function provider(prefix: string, name: string) {
  const account = await createDisposableAccount({ prefix, professional: true, publicDiscoverable: true });
  await db.from("professionals").update({
    business_name: name, oculto_del_buscador: false, category_id: CATEGORY, professions: [CATEGORY], provincia_id: "al", canton_id: "al-al",
    rating_avg: 4.8, review_count: 12, whatsapp: "+50670009977",
    services: [{ id: `${prefix}-service`, category: CATEGORY, name: "Fontanería", active: true, price: "Consultar precio", priceType: "a_convenir", modalities: ["presencial"], startedAt: "2020-01" }],
  }).eq("id", account.professionalId!).throwOnError();
  return account;
}
const html = (page: Page) => page.content();
const onlyDigits = (v: string) => v.replace(/\D/g, "");

test.beforeAll(async () => {
  client = await createDisposableAccount({ prefix: "solicitud-cliente" });
  await db.from("profiles").update({ phone: CLIENT_PHONE, cedula: CLIENT_CEDULA, client_identity_status: "verified" }).eq("id", client.id).throwOnError();
  proA = await provider("solicitud-pro-a", `Fontanería Alfa ${Date.now()}`);
  proB = await provider("solicitud-pro-b", `Fontanería Beta ${Date.now()}`);
});

test.afterAll(async () => {
  const ids = [...new Set([projectId, ...projects].filter(Boolean))];
  if (ids.length) {
    await db.from("direct_conversations").delete().in("project_id", ids);
    await db.from("proposals").delete().in("project_id", ids);
    await db.from("projects").delete().in("id", ids);
  }
  await db.from("direct_conversations").delete().eq("client_id", client?.id ?? "00000000-0000-0000-0000-000000000000");
  for (const account of [client, proA, proB]) await cleanupDisposableAccount(account);
});

test("el cliente publica una solicitud guiada con resumen antes de publicar", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  await signIn(page, baseURL!, client);
  await expectInstantLoad(page, `/publicar-solicitud?categoria=${CATEGORY}&provincia=al`);
  // 2026-12-11: publicar es por pasos (testing-notes «Solicitudes: textos, orden y publicar por pasos»): una pantalla
  // por paso — servicio, cada pregunta del servicio, ¿Dónde?, Detalles, Revisar y publicar. Plomería tiene 3 preguntas,
  // así que son 7 pasos. Tocar una opción solo la marca; se avanza con «Siguiente».
  const steps = page.locator("[data-publicar-pasos]");
  const next = page.locator("[data-publicar-siguiente]");
  const question = page.locator("[data-guided-question]");
  await expect(steps).toHaveAttribute("data-publicar-paso", "1");
  await expect(steps).toContainText(/Paso 1 de 7|Step 1 of 7/);
  // Paso 1: el servicio del enlace ya está elegido y «Siguiente» activo; las preguntas aún no se dibujan.
  await expect(page.getByRole("radio", { name: /^(Fontanería|Plumbing)$/ }).first()).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-guided-questions]")).toHaveCount(0);
  await expect(next).toBeEnabled();
  await next.click();
  // Paso 2: solo la pregunta actual, del juego de plomería. Sin contestar no se puede seguir.
  const questions = page.locator("[data-guided-questions]");
  await expect(questions).toBeVisible();
  await expect(questions).toHaveAttribute("data-guided-questions", "plumbing");
  await expect(question).toHaveCount(1);
  await expect(question).toHaveAttribute("data-guided-question", "issue");
  await expect(steps).toHaveAttribute("data-publicar-paso", "2");
  await expect(next).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await question.locator('[data-guided-option="leak"]').click();
  // La opción queda marcada y la pantalla no cambia sola.
  await expect(next).toBeEnabled();
  await page.waitForTimeout(500);
  await expect(question).toHaveAttribute("data-guided-question", "issue");
  await next.click();
  await expect(question).toHaveAttribute("data-guided-question", "area");
  // «Atrás» vuelve a la pregunta con la respuesta marcada; «Siguiente» queda activo.
  await page.locator('[data-publicar-atras], [data-native-back="publish-project"]').filter({ visible: true }).last().click();
  await expect(question).toHaveAttribute("data-guided-question", "issue");
  await expect(question.locator('[data-guided-option="leak"]')).toHaveAttribute("aria-checked", "true");
  await expect(next).toBeEnabled();
  await next.click();
  await expect(question).toHaveAttribute("data-guided-question", "area");
  await question.locator('[data-guided-option="bathroom"]').click();
  await next.click();
  await expect(question).toHaveAttribute("data-guided-question", "when");
  await question.locator('[data-guided-option="this_week"]').click();
  await next.click();
  // Paso 5: ¿Dónde? (opcional; la provincia viene del enlace).
  await expect(steps).toHaveAttribute("data-publicar-paso", "5");
  await expect(question).toHaveCount(0);
  await next.click();
  // Paso 6: Detalles, con fotos (hay sesión) y «¿Algo más?».
  await expect(steps).toHaveAttribute("data-publicar-paso", "6");
  await expect(page.locator("[data-request-photos]")).toBeVisible();
  await page.locator("#publicar-algo-mas").fill("El tubo de la ducha gotea desde ayer.");
  await next.click();
  // Paso 7: Revisar y publicar. Una fila por respuesta, con la nota de privacidad.
  await expect(steps).toHaveAttribute("data-publicar-paso", "7");
  const summary = page.locator("[data-guided-summary]");
  await expect(summary).toBeVisible();
  await expect(summary.locator('[data-resumen-fila="servicio"]')).toContainText(/Fontanería|Plumbing/);
  await expect(summary.locator('[data-resumen-fila="issue"]')).toContainText(/Una fuga|A leak/);
  await expect(summary.locator('[data-resumen-fila="area"]')).toContainText(/Baño|Bathroom/);
  await expect(summary.locator('[data-resumen-fila="when"]')).toContainText(/Esta semana|This week/);
  await expect(summary.locator('[data-resumen-fila="donde"]')).toContainText("Alajuela");
  await expect(summary.locator('[data-resumen-fila="detalles"]')).toContainText("El tubo de la ducha gotea desde ayer.");
  await expect(summary).toContainText(/privado|private/);
  await expectNoHorizontalOverflow(page);
  const [published] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST"),
    page.locator('button[type="submit"]').click(),
  ]);
  expect(published.status()).toBe(200);
  const body = await published.json();
  expect(body.conPropuestas).toBe(true);
  projectId = body.id;
  expect(body.notifiedCount).toBeGreaterThanOrEqual(2);
  await expect(page.locator("[data-published-link]")).toHaveAttribute("href", new RegExp(`/solicitudes/${projectId}$`));
  const { data: row } = await db.from("projects").select("contact_mode, guided_answers, target_professional_id").eq("id", projectId).single().throwOnError();
  expect(row).toMatchObject({ contact_mode: "proposals", guided_answers: { issue: "leak", area: "bathroom", when: "this_week" }, target_professional_id: null });
  // Real photo of a profile fixture (the same one the disposable professionals use), set as the problem photo.
  const { data: ref } = await db.from("professionals").select("portfolio_urls").eq("id", proA.professionalId!).single().throwOnError();
  await db.from("projects").update({ photo_urls: [(ref!.portfolio_urls as string[])[0]] }).eq("id", projectId).throwOnError();
  // Aviso en el app a los profesionales del servicio y la zona.
  const { data: notices } = await db.from("notifications").select("user_id, type, message, data").eq("type", "new_project").in("user_id", [proA.id, proB.id]);
  expect((notices ?? []).filter((n) => (n.data as { project_id?: string }).project_id === projectId)).toHaveLength(2);
  expect((notices ?? []).find((n) => n.user_id === proA.id)?.message).toContain("propuesta");
});

test("un profesional manda una propuesta estructurada; el teléfono sigue privado", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  expect(projectId).toBeTruthy();
  // Pro B already answered (older proposal), so the client compares two.
  const inserted = await db.from("proposals").insert({ project_id: projectId, professional_id: proB.professionalId, price: 30000, needs_visit: false, start_when: "today", message: `Mensaje privado de Beta ${Date.now()}`, status: "pending", created_at: new Date(Date.now() - 60_000).toISOString() }).select("id").single().throwOnError();
  proBProposalId = inserted.data!.id;

  await signIn(page, baseURL!, proA);
  await expectInstantLoad(page, `/solicitudes/${projectId}`);
  await expect(page.locator("[data-solicitud-guiada]")).toContainText(/Una fuga|A leak/);
  await expect(page.locator("[data-solicitud-fotos] img")).toHaveCount(1);
  // The photo opens over the page, in the viewer, and closing leaves the person where they were.
  const antes = page.url(), paginas = page.context().pages().length;
  await page.locator("[data-foto-en-grande]").click();
  await expect(page.getByRole("dialog").locator("img")).toBeVisible();
  expect(page.context().pages().length).toBe(paginas);
  await page.locator("[data-visor-cerrar]").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(page.url()).toBe(antes);
  const content = await html(page);
  expect(content).not.toContain(onlyDigits(CLIENT_PHONE).slice(3));
  expect(content).not.toContain(CLIENT_CEDULA);
  expect(content).not.toContain("Mensaje privado de Beta");
  // Antes de elegir, nadie recibe el WhatsApp del cliente.
  const lead = await page.request.post("/api/contact/project-lead", { data: { projectId }, headers: { origin: baseURL! } });
  expect(lead.status()).toBe(403);
  expect((await lead.json()).code).toBe("privado_hasta_elegir");

  // Un solo botón, que abre la ventana por pasos: precio, cuándo, mensaje y revisión.
  const enviar = page.locator("[data-enviar-propuesta]").filter({ visible: true });
  await expect(enviar).toHaveCount(1);
  await enviar.click();
  const form = page.locator("[data-proposal-form]");
  const siguiente = page.locator("[data-propuesta-siguiente]");
  const paso = (n: number) => expect(form).toHaveAttribute("data-propuesta-paso", String(n));
  await paso(1);
  await form.locator('[data-campo="proposal-mode"]').click(); await page.locator('[data-opcion="range"]').click();
  await form.locator('input[name="price"]').fill("25000");
  await form.locator('input[name="priceMax"]').fill("20000");
  await siguiente.click();
  await paso(1);
  await expect(form.locator("[data-proposal-error]")).toContainText(/máximo|maximum/);
  await form.locator('input[name="priceMax"]').fill("40000");
  await siguiente.click();
  await paso(2);
  await form.locator('[data-campo="start-when"]').click(); await page.locator('[data-opcion="this_week"]').click();
  await siguiente.click();
  await paso(3);
  await form.locator('textarea[name="message"]').fill("Reviso la fuga y cambio el empaque.");
  await siguiente.click();
  await paso(4);
  await expect(form.locator('[data-resumen-fila="precio"]')).toContainText(/₡25[\s,.\u00a0\u202f]?000 a ₡40[\s,.\u00a0\u202f]?000|₡25,000 to ₡40,000/);
  // «Editar» lleva a su paso y vuelve a la revisión.
  await form.locator('[data-resumen-editar="cuando"]').click();
  await paso(2);
  await siguiente.click();
  await paso(4);
  await expectNoHorizontalOverflow(page);
  await page.locator("[data-propuesta-enviar]").click();
  // Llega a Mensajes del cliente: la misma conversación se abre para el profesional.
  await page.waitForURL(/\/mensajes\?conversation=/, { timeout: 30_000 });
  await expect(page.locator('[data-chat-card="proposal"]').first()).toContainText(/₡25/);
  // Cambiar a "necesito visitar para cotizar".
  await page.goto(`/solicitudes/${projectId}`);
  await expect(page.locator("[data-propuesta-propia]")).toContainText(/₡25/);
  await enviar.click();
  await form.locator('[data-campo="proposal-mode"]').click(); await page.locator('[data-opcion="visit"]').click();
  await expect(form.locator('input[name="price"]')).toHaveCount(0);
  for (const n of [2, 3, 4]) { await siguiente.click(); await paso(n); }
  await page.locator("[data-propuesta-enviar]").click();
  await expect(form).toHaveCount(0);
  await expect(page.locator("[data-propuesta-propia]")).toContainText(/Necesita visitar para cotizar|Needs a visit to quote/);
  await expectNoHorizontalOverflow(page);

  const { data: mine } = await db.from("proposals").select("price, price_max, needs_visit, start_when, status").eq("project_id", projectId).eq("professional_id", proA.professionalId!).single().throwOnError();
  expect(mine).toMatchObject({ price: null, price_max: null, needs_visit: true, start_when: "this_week", status: "pending" });
  // El aviso es el del mensaje; no llegan dos por lo mismo.
  const { data: notices } = await db.from("notifications").select("type").eq("user_id", client.id).in("type", ["direct_message", "proposal_received", "proposal_updated"]);
  const tipos = (notices ?? []).map((n) => n.type);
  expect(tipos).toContain("direct_message");
  expect(tipos).not.toContain("proposal_received");

  // RLS con la sesión real del profesional: solo su propia propuesta, nunca la de Beta.
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  expect((await anon.auth.signInWithPassword({ email: proA.email, password: proA.password })).error).toBeNull();
  const { data: visible } = await anon.from("proposals").select("id, professional_id").eq("project_id", projectId);
  expect((visible ?? []).map((p) => p.professional_id)).toEqual([proA.professionalId]);
  // Y desde el navegador ya no se escribe una propuesta saltándose la API (políticas quitadas en 650).
  const { error: direct } = await anon.from("proposals").insert({ project_id: projectId, professional_id: proA.professionalId, message: "x" });
  expect(direct).not.toBeNull();
});

test("el cliente compara lado a lado y elige; al otro profesional se le avisa", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  expect(projectId).toBeTruthy();
  await signIn(page, baseURL!, client);
  // Owner 2026-12-27 («¿por qué no veo la propuesta aquí?»): Mis solicitudes says how many arrived and its button leads to them.
  await page.goto("/dashboard/profesional?tab=sent_projects&mode=use");
  await expect(page.locator("[data-proposals-received]").filter({ visible: true }).first()).toHaveText(/2 (propuestas|proposals)/);
  await page.locator("[data-proposals-received]").filter({ visible: true }).first().click();
  await expect(page.locator('a[href*="#propuestas"]').filter({ visible: true }).first()).toHaveText(/Ver propuestas|View proposals/);
  await expectInstantLoad(page, `/solicitudes/${projectId}`);
  const list = page.locator("[data-propuestas-lista] > li");
  await expect(page.locator("[data-propuestas]")).toHaveAttribute("data-propuestas-count", "2");
  // Más nueva primero: Alfa respondió después que Beta.
  await expect(list.nth(0)).toHaveAttribute("data-propuesta", /.+/);
  await expect(list.nth(1)).toHaveAttribute("data-propuesta", proBProposalId);
  await expect(list.nth(0)).toContainText(/Necesita visitar para cotizar|Needs a visit to quote/);
  await expect(list.nth(1)).toContainText(/₡30/);
  await expect(list.nth(0)).toContainText("4.8");
  await expect(list.nth(0)).toContainText(/12 reseñas|12 reviews/);
  await expect(list.nth(0).locator("img").first()).toBeVisible();
  const desktop = (page.viewportSize()?.width ?? 1280) >= 640;
  if (desktop) {
    const [a, b] = [await list.nth(0).boundingBox(), await list.nth(1).boundingBox()];
    expect(Math.abs((a?.y ?? 0) - (b?.y ?? 0))).toBeLessThan(4); // lado a lado
  }
  await expectNoHorizontalOverflow(page);

  await expect(list.locator("[data-preguntar-propuesta]").filter({ visible: true })).toHaveCount(2);

  await list.nth(0).locator("[data-elegir-propuesta]").click();
  await page.getByRole("dialog").getByRole("button", { name: /^(Elegir|Choose)$/ }).click();
  await page.waitForURL(/\/mensajes\?conversation=/, { timeout: 30_000 });

  const { data: project } = await db.from("projects").select("status, accepted_professional_id").eq("id", projectId).single().throwOnError();
  expect(project).toMatchObject({ status: "in_progress", accepted_professional_id: proA.professionalId });
  const { data: beta } = await db.from("proposals").select("status").eq("id", proBProposalId).single().throwOnError();
  expect(beta!.status).toBe("declined");
  const { data: notices } = await db.from("notifications").select("user_id, type, message, data").in("user_id", [proA.id, proB.id]).in("type", ["project_proposal_accepted", "project_proposal_declined"]).contains("data", { project_id: projectId });
  expect(notices?.find((n) => n.user_id === proA.id)?.type).toBe("project_proposal_accepted");
  const declined = notices?.find((n) => n.user_id === proB.id);
  expect(declined?.type).toBe("project_proposal_declined");
  expect((declined?.data as { proposal_outcome?: string }).proposal_outcome).toBe("another_selected");
  expect(declined?.message).toContain("Gracias");

  // Beta lo ve en su campana y en la solicitud, con cortesía y sin datos del cliente.
  // The customer's chat is left before the account changes: open, it answers to the change on its own and cuts the next address.
  await expect(page.getByText("Fontanería Alfa").filter({ visible: true }).first()).toBeVisible();
  await page.goto("about:blank");
  await signIn(page, baseURL!, proB);
  await page.goto("/notificaciones");
  await expect(page.getByText(/eligió a otro profesional|chose another professional/).first()).toBeVisible({ timeout: 20_000 });
  await page.goto(`/solicitudes/${projectId}`);
  await expect(page.locator("[data-propuesta-cerrada]")).toContainText(/otro profesional|another professional/);
  expect(await html(page)).not.toContain(onlyDigits(CLIENT_PHONE).slice(3));
  const lead = await page.request.post("/api/contact/project-lead", { data: { projectId }, headers: { origin: baseURL! } });
  expect(lead.status()).toBe(403);
});

test("después de elegir, solo el elegido recibe el WhatsApp del cliente", async ({ page, baseURL }) => {
  expect(projectId).toBeTruthy();
  await signIn(page, baseURL!, proA);
  await page.goto(`/solicitudes/${projectId}`);
  await expect(page.locator("[data-le-eligieron]")).toBeVisible();
  await expect(page.locator("[data-cotizar-preparar]").filter({ visible: true })).toHaveCount(1);
  const lead = await page.request.post("/api/contact/project-lead", { data: { projectId }, headers: { origin: baseURL! } });
  expect(lead.status()).toBe(200);
  expect((await lead.json()).href).toContain(`wa.me/506${onlyDigits(CLIENT_PHONE).slice(-8)}`);
  // Ya no está en el tablero público.
  await page.context().clearCookies();
  const guest = await page.goto(`/solicitudes/${projectId}`);
  expect(guest?.status()).toBe(404);
});

test("Solicitar cotización en el app: llega como tarjeta y se contesta con una propuesta", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const { data: proRow } = await db.from("professionals").select("slug").eq("id", proA.professionalId!).single().throwOnError();
  await signIn(page, baseURL!, client);
  // El profesional recibe en el app.
  await page.route("**/api/direct-chat?conApp=*", (route) => route.fulfill({ json: { conApp: { [proA.professionalId!]: true } } }));
  await page.route("**/api/direct-chat?cotizar=*", (route) => route.fulfill({ json: { mensajes: true } }));
  await expectInstantLoad(page, `/profesionales/${proRow!.slug}`);
  const button = page.locator("[data-solicitar-cotizacion]").filter({ visible: true }).first();
  await expect(button).toBeVisible();
  // Escribir sigue disponible como acción secundaria.
  await expect(page.getByRole("link", { name: /Enviar mensaje|Send message|WhatsApp/ }).or(page.getByRole("button", { name: /Enviar mensaje|Send message|WhatsApp/ })).filter({ visible: true }).first()).toBeVisible();
  await button.click();
  const form = page.locator("[data-cotizacion-form]");
  await expect(form).toBeVisible();
  await form.locator('[data-guided-question="issue"] [data-guided-option="unclog"]').click();
  await page.locator('[data-cotizacion-siguiente]').click();
  await form.locator('[data-guided-question="area"] [data-guided-option="kitchen"]').click();
  await page.locator('[data-cotizacion-siguiente]').click();
  await form.locator('[data-guided-question="when"] [data-guided-option="today"]').click();
  await page.locator('[data-cotizacion-siguiente]').click();
  await expect(form.locator("[data-request-photos]")).toBeVisible();
  await form.locator("textarea").fill("El fregadero no traga.");
  const [sent] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST"),
    page.locator("[data-cotizacion-enviar]").click(),
  ]);
  expect(sent.status()).toBe(200);
  const direct = await sent.json();
  projects.push(direct.id);
  expect(direct.conversationId).toBeTruthy();
  await page.waitForURL(/\/mensajes\?conversation=/);
  const { data: row } = await db.from("projects").select("allow_direct_contact, target_professional_id, contact_mode").eq("id", direct.id).single().throwOnError();
  expect(row).toMatchObject({ allow_direct_contact: false, target_professional_id: proA.professionalId, contact_mode: "proposals" });
  // RLS: with the public key, only professional A (and the owner) can read the direct request; B sees nothing.
  for (const [who, rows] of [[proB, 0], [proA, 1]] as const) {
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    expect((await anon.auth.signInWithPassword({ email: who.email, password: who.password })).error).toBeNull();
    const { data: seen } = await anon.from("projects").select("id, contact_mode").eq("id", direct.id);
    expect(seen ?? []).toHaveLength(rows);
    // Its answers and photos come only from the site (941).
    expect((await anon.from("projects").select("id, photo_urls, guided_answers").eq("id", direct.id)).data ?? []).toHaveLength(0);
  }
  // Only professional A hears about it: no fan-out to B.
  const { data: fanout } = await db.from("notifications").select("id").eq("user_id", proB.id).eq("type", "new_project").contains("data", { project_id: direct.id });
  expect(fanout ?? []).toHaveLength(0);

  // El profesional la recibe en /mensajes como tarjeta y contesta.
  await signIn(page, baseURL!, proA);
  await page.goto(`/mensajes?conversation=${direct.conversationId}`);
  const card = page.locator('[data-chat-card="quote_request"]').first();
  await expect(card).toContainText(/Destaqueo|Unclogging/);
  await expect(card).toContainText(/Cocina|Kitchen/);
  await card.locator("[data-chat-card-action]").click();
  await page.waitForURL(new RegExp(`/solicitudes/${direct.id}`));
  const proposal = page.locator("[data-proposal-form]");
  await expect(proposal).toBeVisible();
  await proposal.locator('input[name="price"]').fill("18000");
  await page.locator("[data-propuesta-siguiente]").click();
  await proposal.locator('[data-campo="start-when"]').click(); await page.locator('[data-opcion="tomorrow"]').click();
  await page.locator("[data-propuesta-siguiente]").click();
  await proposal.locator('textarea[name="message"]').fill("Llevo la máquina para destaquear.");
  await page.locator("[data-propuesta-siguiente]").click();
  await page.locator("[data-propuesta-enviar]").click();
  await page.waitForURL(new RegExp(`/mensajes\\?conversation=${direct.conversationId}`));
  // Y queda en «Solicitudes de clientes», aparte de lo que él pidió.
  await page.goto("/dashboard/profesional?tab=received_requests");
  await expect(page.locator(`[data-received-request="enviada"][href*="-${direct.id.slice(0, 8)}"]`)).toBeVisible();
  // La propuesta aparece en la MISMA conversación para el cliente.
  await signIn(page, baseURL!, client);
  await page.goto(`/mensajes?conversation=${direct.conversationId}`);
  await expect(page.locator('[data-chat-card="proposal"]').filter({ hasText: /₡18/ }).first()).toBeVisible();
  await page.goto(`/solicitudes/${direct.id}`);
  await expect(page.locator("[data-propuestas]")).toHaveAttribute("data-propuestas-count", "1");
  // No está en el tablero ni la ve un invitado.
  await page.context().clearCookies();
  expect((await page.goto(`/solicitudes/${direct.id}`))?.status()).toBe(404);
});

for (const conSesion of [false, true]) test(`Solicitar cotización por WhatsApp ${conSesion ? "con sesión, profesional sin la app" : "sin sesión"}: el texto sale prellenado, sin datos privados`, async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const { data: proRow } = await db.from("professionals").select("slug").eq("id", proB.professionalId!).single().throwOnError();
  // Signed out, or a professional who does not use the app (B never registered a phone): WhatsApp, and no photos.
  if (conSesion) await signIn(page, baseURL!, client); else await page.context().clearCookies();
  await page.addInitScript(() => { (window as unknown as { __abiertos: string[] }).__abiertos = []; window.open = ((url?: string | URL) => { (window as unknown as { __abiertos: string[] }).__abiertos.push(String(url)); return null; }) as typeof window.open; });
  await page.goto(`/profesionales/${proRow!.slug}`);
  await page.locator("[data-solicitar-cotizacion]").filter({ visible: true }).first().click();
  const form = page.locator("[data-cotizacion-form]");
  await form.locator('[data-guided-question="issue"] [data-guided-option="install"]').click();
  await page.locator('[data-cotizacion-siguiente]').click();
  await form.locator('[data-guided-question="area"] [data-guided-option="outside"]').click();
  await page.locator('[data-cotizacion-siguiente]').click();
  await form.locator('[data-guided-question="when"] [data-guided-option="this_month"]').click();
  await page.locator('[data-cotizacion-siguiente]').click();
  await expect(page.locator('[data-cotizacion-enviar="whatsapp"]')).toHaveText(/Abrir WhatsApp|Open WhatsApp/);
  await expect(form.locator("[data-request-photos]")).toHaveCount(0);
  await form.locator("textarea").fill("Una llave de chorro nueva.");
  await page.locator("[data-cotizacion-enviar]").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __abiertos: string[] }).__abiertos.length)).toBe(1);
  const href = await page.evaluate(() => (window as unknown as { __abiertos: string[] }).__abiertos[0]);
  const url = new URL(href);
  expect(url.hostname).toBe("wa.me");
  const text = url.searchParams.get("text") ?? "";
  expect(text).toMatch(/cotización de|quote for/);
  expect(text).toMatch(/Instalación|Installation/);
  expect(text).toMatch(/Afuera o jardín|Outside or garden/);
  expect(text).toContain("Una llave de chorro nueva.");
  expect(text).not.toContain(CLIENT_CEDULA);
  expect(text).not.toContain(onlyDigits(CLIENT_PHONE).slice(-8));
  expect(text).not.toContain(client.email);
  expect(text.length).toBeLessThanOrEqual(700);
  // Nada se publicó ni se mandó solo: no hay solicitud nueva para B.
  const { data: rows } = await db.from("projects").select("id").eq("client_id", client.id).eq("target_professional_id", proB.professionalId!);
  expect(rows ?? []).toHaveLength(0);
});
