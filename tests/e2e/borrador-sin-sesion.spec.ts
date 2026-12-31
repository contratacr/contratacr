import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, regressionAdminClient } from "./seed";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";

// LLENAR PRIMERO, CUENTA AL FINAL (4-oct-2026). Quien no tiene sesión llena un
// proyecto, un empleo, una promoción o una cotización completos; al publicar se
// le pide entrar o registrarse y, al volver, el formulario está lleno y se
// publica con un toque. Tres caminos por formulario:
//   1. entrar con una cuenta que ya existe;
//   2. crear una cuenta de cliente;
//   3. crear una cuenta de profesional.
// El alta y la verificación en Supabase se interceptan para no mandar correos
// a direcciones inventadas: el usuario se crea con la llave de administrador
// (generateLink, que no envía nada) y, al escribir el código en la pantalla
// real de verificación, se confirma y se le devuelve a la app una sesión de
// verdad. (El proyecto de test genera códigos de 8 dígitos y la pantalla tiene
// 6: con el código real no se podría.) Todo lo demás es la app de verdad.

test.skip(!canRunSeededRegression(), "Necesita la base de regresión (llave de administrador).");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

type Tipo = "proyecto" | "empleo" | "promocion" | "cotizacion";
const ONE_PIXEL_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z9Z8AAAAASUVORK5CYII=", "base64");
const creadas: DisposableAccount[] = [];
const correosNuevos: string[] = [];

test.afterEach(async () => {
  for (const cuenta of creadas) await cleanupDisposableAccount(cuenta).catch(() => {});
  const admin = regressionAdminClient();
  for (const correo of correosNuevos) {
    const { data } = await admin.from("profiles").select("id").eq("email", correo).maybeSingle();
    const id = (data as { id?: string } | null)?.id;
    if (id) await cleanupDisposableAccount({ id, email: correo, password: "" }).catch(() => {});
  }
  creadas.length = 0;
  correosNuevos.length = 0;
});

// Cada escenario registra cuentas: con su propia IP de origen el límite por
// IP (en memoria, local) no frena a los siguientes.
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
});

/** Escribe y comprueba que el texto se queda (si la página aún hidrataba, se borraba). */
async function escribirFirme(campo: ReturnType<Page["locator"]>, texto: string) {
  await expect(async () => {
    await campo.fill(texto);
    await campo.page().waitForTimeout(400);
    await expect(campo).toHaveValue(texto, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
}

/** Marca la casilla «Al registrarte aceptas…» tocando el cuadrito, como una
 *  persona: el centro del texto cae sobre el enlace de privacidad. */
async function aceptarTerminos(main: ReturnType<Page["locator"]>) {
  const casilla = main.getByRole("checkbox").first();
  const cuadrito = main.locator("label:has(input[type=checkbox])").first();
  await expect(async () => {
    if (!(await casilla.isChecked())) await cuadrito.click({ position: { x: 9, y: 9 } });
    await expect(casilla).toBeChecked({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

const TELEFONO_ESCRITO = "87776655";
/** Lo que la persona dejó contestado en la solicitud antes de entrar, fila por fila. */
let respondido: Record<string, string> = {};
const filasDelResumen = (page: Page) => page.locator("[data-guided-summary] [data-resumen-fila], [data-pasos-resumen] [data-resumen-fila]").evaluateAll((filas) =>
  Object.fromEntries(filas.map((fila) => [fila.getAttribute("data-resumen-fila")!, fila.querySelector("dd")!.textContent!.trim()])));

/** «Siguiente» en Empleo y Promoción, y espera el paso que toca. */
async function avanzar(page: Page, destino: number) {
  await page.locator("[data-pasos-siguiente]").click();
  await expect(page.locator("[data-form-paso]")).toHaveAttribute("data-form-paso", String(destino));
}

const MARCA = () => `Borrador ${Date.now().toString(36)}`;

/** Llena el formulario sin sesión y toca publicar; devuelve el texto que lo identifica. */
async function llenarSinSesion(page: Page, tipo: Tipo): Promise<string> {
  const marca = MARCA();
  if (tipo === "proyecto") {
    await gotoOK(page, "/publicar-solicitud?categoria=electricidad");
    await waitForInteractivePage(page);
    await page.locator("#publish-project-title").waitFor();
    // Cuatro pasos: el pedido (frase, servicio y cantón), las preguntas, lo opcional y la revisión. Se elige la ÚLTIMA
    // opción de cada pregunta para que nada de lo que vuelve pueda ser un valor por omisión.
    const formulario = page.locator("[data-publicar-paso]"), siguiente = page.locator("[data-publicar-siguiente]"), resumen = page.locator("[data-guided-summary]");
    await expect(formulario).toHaveAttribute("data-publicar-paso", "1");
    await escribirFirme(page.locator("#publicar-frase"), `${marca}: instalar tres tomacorrientes en la cocina.`);
    await formulario.getByRole("button", { name: "Provincia", exact: true }).click();
    await page.getByRole("option", { name: "Heredia", exact: true }).click();
    await formulario.getByRole("button", { name: "Cantón", exact: true }).click();
    await page.getByRole("option", { name: "Barva", exact: true }).click();
    await siguiente.click();
    await expect(formulario).toHaveAttribute("data-publicar-paso", "2");
    const preguntas = formulario.locator("[data-guided-question]");
    for (let i = 0; i < await preguntas.count(); i++) await preguntas.nth(i).locator("[data-guided-option]").last().click();
    await siguiente.click();
    await expect(formulario).toHaveAttribute("data-publicar-paso", "3");
    await page.locator("[data-pedido-referencia]").fill("cerca del parque");
    await siguiente.click();
    await expect(resumen).toBeVisible();
    await page.locator('input[type="tel"]').first().fill(TELEFONO_ESCRITO);
    respondido = await filasDelResumen(page);
    expect(respondido.servicio).toContain("Electricidad");
    expect(respondido.donde).toContain("Barva, Heredia");
    expect(respondido.detalles).toContain(marca);
    expect(respondido.opcionales).toContain("cerca del parque");
    expect(Object.keys(respondido).length, "con las preguntas del servicio").toBeGreaterThan(3);
    await page.getByRole("button", { name: /^Publicar solicitud$/ }).last().click();
  } else if (tipo === "empleo") {
    await gotoOK(page, "/empleos/publicar");
    await waitForInteractivePage(page);
    await escribirFirme(page.locator('input[name="title"]'), marca);
    // El buscador de servicio solo abre ya hidratada la página: se reintenta.
    const buscador = page.getByPlaceholder(/Buscar servicio|Search service/);
    await expect(async () => {
      await page.locator("text=/Ej\\.: fontanería|E\\.g\\. plumbing/").first().click();
      await expect(buscador).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await buscador.fill("Desarrollo web");
    await page.getByRole("button", { name: /^Desarrollo web$/ }).first().click();
    // Por pasos (dic-2026): se marca la última opción de los que preguntan, para que nada sea un valor por omisión.
    await avanzar(page, 2); await page.locator("[data-form-paso]").getByRole("radio").last().click();
    await avanzar(page, 3); await page.locator("[data-form-paso]").getByRole("radio").last().click();
    await avanzar(page, 4); await page.getByRole("radio", { name: /^Remoto$/ }).click();
    await avanzar(page, 5); await page.locator('input[name="salary_min"]').fill("456000");
    await avanzar(page, 6); await page.locator('textarea[name="description"]').fill("Empleo escrito sin sesión por la regresión para probar que el borrador sobrevive al registro.");
    await avanzar(page, 7); await avanzar(page, 8);
    respondido = await filasDelResumen(page);
    expect(Object.values(respondido).join(" | ")).toMatch(/456/);
    await page.getByRole("button", { name: /^Publicar empleo$/ }).click();
  } else if (tipo === "promocion") {
    await gotoOK(page, "/promociones/publicar");
    await waitForInteractivePage(page);
    await escribirFirme(page.locator('input[name="title"]'), marca);
    const buscadorPromo = page.getByPlaceholder(/Ejemplo: Redes e internet/);
    await expect(async () => {
      await page.locator("#offer-service").click();
      await expect(buscadorPromo).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await buscadorPromo.fill("Desarrollo");
    await page.locator("#offer-service-options").getByRole("option").first().click();
    await avanzar(page, 2); await page.locator("[data-form-paso]").getByRole("radio").last().click();
    await avanzar(page, 3); await page.locator('input[name="price_now"]').fill("45000");
    await avanzar(page, 4); await avanzar(page, 5);
    await page.locator('textarea[name="description"]').fill("Promoción escrita sin sesión por la regresión, con foto y precio.");
    await page.locator('input[type="file"]').setInputFiles({ name: "borrador.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG });
    await expect(page.locator('img[src^="blob:"]').first()).toBeVisible({ timeout: 15_000 });
    await avanzar(page, 6); await avanzar(page, 7);
    await page.locator('input[type="tel"]:visible').first().fill("88887777");
    respondido = await filasDelResumen(page);
    expect(Object.values(respondido).join(" | ")).toMatch(/45[.\s]?000/);
    await page.getByRole("button", { name: /^Publicar promoción$/ }).click();
  } else {
    await gotoOK(page, "/cotizar");
    await waitForInteractivePage(page);
    const dlg = page.getByRole("dialog");
    await escribirFirme(dlg.getByPlaceholder("Ej.: María Rodríguez"), "María Prueba");
    // Por pasos (22-dic-2026): cliente, trabajo y precios, condiciones y revisar.
    await dlg.locator("[data-pasos-siguiente]").click();
    await dlg.getByPlaceholder("Ej.: Instalación de 4 tomas").fill(marca);
    await dlg.getByRole("textbox", { name: "Descripción", exact: true }).first().fill("Mano de obra");
    await dlg.getByPlaceholder("0", { exact: true }).first().fill("25000");
    await dlg.locator("[data-pasos-siguiente]").click();
    await dlg.locator("[data-pasos-siguiente]").click();
    await dlg.getByRole("button", { name: /^Crear cotización$/ }).click();
  }
  await page.waitForURL(/\/login\?redirect=/, { timeout: 30_000 });
  expect(decodeURIComponent(page.url())).toContain("borrador=1");
  return marca;
}

/** Al volver con sesión, el formulario está lleno con lo escrito. */
async function esperarLleno(page: Page, tipo: Tipo, marca: string) {
  if (tipo === "proyecto") {
    // Vuelve abierta en la revisión, con cada respuesta igual y el teléfono que escribió (no el de la cuenta).
    await expect(page.locator("[data-guided-summary]")).toBeVisible({ timeout: 45_000 });
    await expect.poll(() => filasDelResumen(page), { timeout: 15_000 }).toEqual(respondido);
    expect(respondido.detalles).toContain(marca);
    await expect.poll(async () => (await page.locator('input[type="tel"]:visible').first().inputValue()).replace(/\D/g, "")).toContain(TELEFONO_ESCRITO);
    return;
  }
  // Mientras navega, la lectura puede caer en medio de un cambio de página.
  const conValor = async () => {
    try {
      const campos = await page.locator("input:visible, textarea:visible").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
      // Un formulario por pasos vuelve abierto en su revisión: ahí lo escrito es texto.
      return [...campos, ...await page.locator("[data-pasos-resumen]:visible").allInnerTexts()].join(" | ");
    } catch {
      return "";
    }
  };
  await expect.poll(conValor, { timeout: 45_000, message: `el ${tipo} vuelve lleno` }).toContain(marca);
  // Empleo y promoción: cada fila de la revisión, igual que antes de entrar.
  if (tipo === "empleo" || tipo === "promocion") await expect.poll(() => filasDelResumen(page), { timeout: 15_000 }).toMatchObject(respondido);
  // La foto vuelve con el borrador; en la revisión se ve como fila («1 foto») y la miniatura está en su paso.
  if (tipo === "promocion") {
    expect(respondido.fotos).toMatch(/1/);
    await expect(page.locator('img[src^="blob:"]').first()).toBeAttached({ timeout: 15_000 });
  }
}

/** Publica y comprueba que quedó guardado de verdad. */
async function publicar(page: Page, tipo: Tipo, marca: string, opciones: { enRevision?: boolean } = {}) {
  // La promoción lleva foto y solo acepta direcciones https. Ni el almacén local (http) ni CI (sin servidor de
  // imágenes) dan una: se responde la subida aquí, con una dirección que nunca sale del navegador.
  const foto = `https://res.cloudinary.com/prueba-local/image/upload/${marca.replace(/\W/g, "-")}.png`;
  if (tipo === "promocion") {
    await page.route("https://res.cloudinary.com/**", (ruta) => ruta.fulfill({ contentType: "image/png", body: ONE_PIXEL_PNG }));
    await page.route("**/api/upload/photo", (ruta) => ruta.fulfill({ json: { url: foto, publicId: "prueba-local" } }));
  }
  if (tipo === "proyecto") {
    const identification = page.locator("#cedula-del-proyecto");
    // Identification is requested after login, never stored in the guest draft.
    // All zeros are synthetic: exercise the non-confirmed lookup path without
    // assigning any real person's document to a disposable account.
    if (await identification.isVisible()) await identification.fill("000000000000");
  }
  if (opciones.enRevision) {
    // El WhatsApp de la vacante es obligatorio para un cliente; si su cuenta no trae teléfono, se escribe aquí.
    const tel = page.locator('input[type="tel"]:visible').first();
    if ((await tel.count()) && !(await tel.inputValue())) await tel.fill("88886666");
  }
  const guardado = await page.evaluate(() => window.localStorage.getItem("ccr:borrador:proyecto"));
  const api = { proyecto: "/api/projects", empleo: "/api/jobs/posts", promocion: "/api/offers", cotizacion: "/api/quotes" }[tipo];
  const respuesta = page.waitForResponse((r) => new URL(r.url()).pathname === api && r.request().method() === "POST", { timeout: 60_000 });
  const boton = { proyecto: /^Publicar solicitud$/, empleo: /^Publicar empleo$/, promocion: /^Publicar promoción$/, cotizacion: /^Crear cotización$/ }[tipo];
  await page.getByRole("button", { name: boton }).filter({ visible: true }).last().click();
  const r = await respuesta;
  expect(r.status(), `${tipo}: ${await r.text().catch(() => "")}`).toBeLessThan(300);
  // Un empleo de cliente no sale publicado: queda en revisión hasta que un administrador lo apruebe.
  if (opciones.enRevision) expect((await r.json().catch(() => ({}))).enRevision, `${tipo}: debe quedar en revisión`).toBe(true);
  // El borrador se borra al publicar: no vuelve a aparecer.
  // Polled: the form deletes it after reading the answer, which can be a moment after the answer arrives.
  await expect.poll(() => page.evaluate((t) => window.localStorage.getItem(`ccr:borrador:${t}`), tipo)).toBeNull();
  if (tipo === "promocion") {
    const { data } = await regressionAdminClient().from("professional_offers").select("title, price_now, image_urls, status").ilike("title", `${marca}%`).single().throwOnError();
    expect(data).toMatchObject({ price_now: 45000, image_urls: [foto], status: "published" });
  }
  if (tipo === "empleo") {
    const { data } = await regressionAdminClient().from("job_posts").select("title, salary_min, workplace_type").ilike("title", `${marca}%`).single().throwOnError();
    expect(data).toMatchObject({ salary_min: 456000, workplace_type: "remote" });
  }
  if (tipo === "proyecto") {
    // Lo publicado es lo que contestó, no solo «respondió 200».
    const { data } = await regressionAdminClient().from("projects").select("category_id, description, guided_answers, contact_mode, provincia_id, canton_id").ilike("description", `${marca}%`).single().throwOnError();
    const fila = data as { category_id: string; description: string; guided_answers: Record<string, string>; contact_mode: string; provincia_id: string; canton_id: string };
    expect(fila.category_id).toBe("electricidad");
    expect(fila.contact_mode).toBe("proposals");
    expect(Object.keys(fila.guided_answers).sort()).toEqual(Object.keys(respondido).filter((id) => !["servicio", "donde", "detalles", "opcionales"].includes(id)).sort());
    // «Opcionales» is a row of the review, not an answer: what was written there goes in the request itself.
    expect(fila.description).toContain("cerca del parque");
    const antes = (JSON.parse(guardado!) as { datos: { respuestas: Record<string, string>; form: { provinciaId: string; cantonId: string } } }).datos;
    expect(fila.guided_answers).toEqual(antes.respuestas);
    expect([fila.provincia_id, fila.canton_id]).toEqual([antes.form.provinciaId, antes.form.cantonId]);
    expect(fila.provincia_id).toBe("he");
  }
}

/** Intercepta el alta (sin correo) y deja el código para la pantalla de verificación. */
async function interceptarAlta(page: Page) {
  const admin = regressionAdminClient();
  const estado: { codigo?: string; correo?: string } = {};
  await page.route("**/auth/v1/signup**", async (route) => {
    const cuerpo = route.request().postDataJSON() as { email: string; password: string; data?: Record<string, unknown> };
    const { data, error } = await admin.auth.admin.generateLink({ type: "signup", email: cuerpo.email, password: cuerpo.password, options: { data: cuerpo.data ?? {} } });
    if (error || !data.user) return route.fulfill({ status: 400, json: { msg: error?.message ?? "sin usuario" } });
    estado.codigo = "123456";
    estado.correo = cuerpo.email;
    correosNuevos.push(cuerpo.email);
    await route.fulfill({ status: 200, json: data.user });
  });
  await page.route("**/auth/v1/verify**", async (route) => {
    if (!estado.correo) return route.continue();
    const { data: lista } = await admin.from("profiles").select("id").eq("email", estado.correo).maybeSingle();
    void lista;
    const { data: usuarios } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    const usuario = usuarios.users.find((u) => u.email === estado.correo);
    if (!usuario) return route.fulfill({ status: 400, json: { msg: "sin usuario" } });
    await admin.auth.admin.updateUserById(usuario.id, { email_confirm: true });
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data: entrada, error } = await anon.auth.signInWithPassword({ email: estado.correo, password: CLAVE });
    if (error || !entrada.session) return route.fulfill({ status: 400, json: { msg: error?.message ?? "sin sesión" } });
    await route.fulfill({ status: 200, json: { ...entrada.session, user: entrada.user } });
  });
  return estado;
}

async function escribirCodigo(page: Page, codigo: string) {
  const casillas = page.locator('input[inputmode="numeric"]').filter({ visible: true });
  await expect(casillas.first()).toBeVisible({ timeout: 30_000 });
  // Como si se pegara: la casilla acepta los 6 dígitos de una vez. Si la
  // pantalla aún no estaba lista, se vuelve a intentar hasta que se envía.
  for (let intento = 0; intento < 6; intento++) {
    const enviada = page.waitForRequest((r) => r.url().includes("/auth/v1/verify"), { timeout: 4_000 }).then(() => true, () => false);
    await casillas.first().fill(codigo);
    if (await enviada) return;
  }
  throw new Error("La pantalla de verificación nunca envió el código.");
}

async function entrar(page: Page, correo: string, clave: string) {
  const main = page.locator("main");
  const conCorreo = main.getByRole("button", { name: /correo|email/i }).first();
  if (await conCorreo.isVisible().catch(() => false)) await conCorreo.click();
  await main.locator('input[type="email"]').fill(correo);
  await main.locator('input[type="password"]').fill(clave);
  // La casilla de términos solo se toca si el botón la está esperando.
  const ingresar = main.getByRole("button", { name: /^Ingresar$/ }).first();
  if (await ingresar.isDisabled().catch(() => false)) await main.getByRole("checkbox").first().check({ force: true });
  await ingresar.click();
}

const correoNuevo = (tipo: string) => `borrador-${tipo}-${Date.now()}-${randomUUID().slice(0, 6)}@contratacr.test`;
const CLAVE = `Borrador!${randomUUID().slice(0, 8)}aA1`;

async function registrarCliente(page: Page, tipo: Tipo) {
  const alta = await interceptarAlta(page);
  await page.locator("main").getByRole("link", { name: /Regístrese|Crear cuenta|Sign up/i }).first().click();
  await page.waitForURL(/\/registro\?/, { timeout: 30_000 });
  await page.locator('a[href*="/registro/cliente"]').first().click();
  await page.waitForURL(/\/registro\/cliente/, { timeout: 30_000 });
  const main = page.locator("main");
  await main.getByPlaceholder("Su nombre y apellidos").fill("Cliente Borrador");
  await main.locator('input[type="email"]').fill(correoNuevo(tipo));
  await main.getByPlaceholder("Mínimo 8 caracteres").fill(CLAVE);
  await main.getByPlaceholder("Repita su contraseña").fill(CLAVE);
  const tel = main.locator('input[type="tel"]');
  if (await tel.count()) await tel.first().fill("88886666");
  await aceptarTerminos(main);
  await main.getByRole("button", { name: /Crear cuenta|Continuar|Registrarme/i }).last().click();
  await expect.poll(() => alta.codigo, { timeout: 30_000 }).toBeTruthy();
  await escribirCodigo(page, alta.codigo!);
}

/**
 * Los profesionales que esta prueba registra de verdad NO deben salir en la
 * búsqueda: la lista pública se guarda en caché, y uno que aparece y luego se
 * borra le mueve la pantalla a las pruebas que corren después (así falló
 * «/buscar no salta» en la exhaustiva del 5-oct).
 */
async function ocultarDelBuscador() {
  const correo = correosNuevos[correosNuevos.length - 1];
  if (!correo) return;
  const admin = regressionAdminClient();
  await expect.poll(async () => {
    const { data: perfil } = await admin.from("profiles").select("id").eq("email", correo).maybeSingle();
    const id = (perfil as { id?: string } | null)?.id;
    if (!id) return 0;
    const { data } = await admin.from("professionals").update({ oculto_del_buscador: true }).eq("profile_id", id).select("id");
    return (data ?? []).length;
  }, { timeout: 30_000, message: "el profesional recién registrado queda fuera del buscador" }).toBeGreaterThan(0);
}

/** Pasos 2 y 3 del registro de profesional: servicio, lugar, WhatsApp y publicar. */
async function completarPerfilProfesional(page: Page) {
  const main = page.locator("main");
  await main.getByRole("button", { name: "Busque su servicio" }).click();
  await page.getByPlaceholder("Buscar servicio…").fill("Desarrollo web");
  await page.getByRole("button", { name: /^Desarrollo web/ }).or(page.getByRole("option", { name: /^Desarrollo web/ })).first().click();
  // «Ubicación del servicio»: la misma pieza del panel (AttentionModalities).
  const ubicacion = main.locator('[data-field="location"]');
  await ubicacion.getByRole("switch", { name: /Atiendo a domicilio/ }).click();
  await ubicacion.getByRole("button", { name: "Elija una provincia", exact: true }).click();
  await page.getByRole("option", { name: /^Alajuela$/ }).first().click();
  await ubicacion.getByRole("button", { name: "Elija un cantón", exact: true }).click();
  await page.getByRole("option", { name: /^Atenas$/ }).first().click();
  await ubicacion.getByRole("button", { name: "Agregar zona", exact: true }).click();
  await expect(ubicacion.getByText("Atenas, Alajuela", { exact: true })).toBeVisible();
  const tel = main.locator('input[type="tel"]');
  if (!(await tel.inputValue())) await tel.fill("88885555");
  await main.getByRole("button", { name: /^Continuar$/ }).click();
  await main.getByRole("button", { name: /^Publicar mi perfil$/ }).click();
  await ocultarDelBuscador();
}

/** Crea la cuenta de profesional desde cero (sin identificación) y llena el perfil. */
async function registrarProfesional(page: Page, tipo: Tipo) {
  const alta = await interceptarAlta(page);
  await page.locator("main").getByRole("link", { name: /Regístrese|Crear cuenta|Sign up/i }).first().click();
  await page.waitForURL(/\/registro\?/, { timeout: 30_000 });
  await page.locator('a[href*="/registro/profesional"]').first().click();
  await page.waitForURL(/\/registro\/profesional/, { timeout: 30_000 });
  const main = page.locator("main");
  await main.getByRole("button", { name: "Registrarme sin identificación por ahora" }).click();
  await main.getByPlaceholder("Su nombre completo").fill("Pro Borrador Prueba");
  await main.locator('input[type="email"]').fill(correoNuevo(tipo));
  await main.getByPlaceholder("Mínimo 8 caracteres").fill(CLAVE);
  await main.getByPlaceholder("Repita su contraseña").fill(CLAVE);
  await aceptarTerminos(main);
  await main.getByRole("button", { name: /^Continuar$/ }).click();
  await expect.poll(() => alta.codigo, { timeout: 30_000 }).toBeTruthy();
  await escribirCodigo(page, alta.codigo!);
  await completarPerfilProfesional(page);
}

for (const tipo of ["proyecto", "empleo", "promocion", "cotizacion"] as Tipo[]) {
  test(`${tipo}: sin sesión → entrar con una cuenta existente → vuelve lleno y se publica`, async ({ page }) => {
    test.slow();
    const cuenta = await createDisposableAccount({ prefix: `borrador-${tipo}`, professional: tipo !== "proyecto", publicDiscoverable: tipo !== "proyecto" });
    creadas.push(cuenta);
    const marca = await llenarSinSesion(page, tipo);
    await entrar(page, cuenta.email, cuenta.password);
    await esperarLleno(page, tipo, marca);
    await publicar(page, tipo, marca);
  });

  test(`${tipo}: sin sesión → crear cuenta de cliente → vuelve lleno y se publica`, async ({ page }) => {
    test.slow();
    const marca = await llenarSinSesion(page, tipo);
    await registrarCliente(page, tipo);
    // Un cliente también publica empleos (migración 775): se queda en el
    // formulario, sin registro de profesional, y el empleo sale en revisión.
    if (tipo !== "proyecto" && tipo !== "empleo") {
      // Promociones y cotizaciones son de profesionales: la cuenta de
      // cliente pasa por el registro de profesional y después vuelve.
      await page.waitForURL(/\/registro\/profesional\?redirect=.*borrador%3D1/, { timeout: 45_000 });
      // Espera a que el paso 1 termine de cargar los datos de la cuenta.
      await page.getByRole("button", { name: "Registrarme sin identificación por ahora" }).waitFor({ timeout: 30_000 });
      // Ya con sesión, el primer paso pide solo lo que falta; luego el perfil.
      const main = page.locator("main");
      const continuar = main.getByRole("button", { name: /^Continuar$/ });
      await continuar.waitFor({ timeout: 30_000 });
      const sinId = main.getByRole("button", { name: "Registrarme sin identificación por ahora" });
      if (await sinId.isVisible().catch(() => false)) await sinId.click();
      const nombre = main.getByPlaceholder("Su nombre completo");
      if (await nombre.isVisible().catch(() => false) && !(await nombre.inputValue())) await nombre.fill("Cliente Borrador");
      if (await main.getByText(/^Al registrarse acepta/).first().isVisible().catch(() => false)) await aceptarTerminos(main);
      await continuar.click();
      await completarPerfilProfesional(page);
    }
    await esperarLleno(page, tipo, marca);
    await publicar(page, tipo, marca, { enRevision: tipo === "empleo" });
  });
  test(`${tipo}: sin sesión → crear cuenta de profesional → vuelve lleno y se publica`, async ({ page }) => {
    test.slow();
    const marca = await llenarSinSesion(page, tipo);
    await registrarProfesional(page, tipo);
    await esperarLleno(page, tipo, marca);
    await publicar(page, tipo, marca);
  });
}



// Lo mismo en una computadora: el resto de este archivo usa siempre la pantalla de un teléfono.
test("proyecto en computadora: sin sesión → entrar → vuelve con todas las respuestas y se publica", async ({ browser, baseURL }) => {
  test.slow();
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  const page = await context.newPage();
  try {
    const cuenta = await createDisposableAccount({ prefix: "borrador-pc" });
    creadas.push(cuenta);
    const marca = await llenarSinSesion(page, "proyecto");
    await entrar(page, cuenta.email, cuenta.password);
    await esperarLleno(page, "proyecto", marca);
    await publicar(page, "proyecto", marca);
  } finally { await context.close(); }
});

// EL REGISTRO DE PROFESIONAL, PASO A PASO (lista de Isaac del 5-oct-2026).
// Cada comprobación es algo que estuvo roto o que se pidió a mano: si alguna
// se pierde, esta prueba lo dice antes que un usuario.
test("registro de profesional: contraseña, provincia, tarifa, fijo, abre arriba y avisos de bienvenida", async ({ page }) => {
  test.slow();
  await gotoOK(page, "/registro/profesional");
  await waitForInteractivePage(page);
  const alta = await interceptarAlta(page);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Registrarme sin identificación por ahora" }).click();
  await escribirFirme(main.getByPlaceholder("Su nombre completo"), "Pro Ajustes Octubre");
  const correo = correoNuevo("ajustes");
  await main.locator('input[type="email"]').fill(correo);
  await main.getByPlaceholder("Mínimo 8 caracteres").fill(CLAVE);

  // 1. «Confirmar contraseña» existe y frena cuando no coincide.
  await main.getByPlaceholder("Repita su contraseña").fill(`${CLAVE}x`);
  await aceptarTerminos(main);
  await main.getByRole("button", { name: /^Continuar$/ }).click();
  await expect(main.getByText("Las contraseñas no coinciden")).toBeVisible();
  expect(alta.codigo, "con contraseñas distintas no se crea la cuenta").toBeUndefined();
  await main.getByPlaceholder("Repita su contraseña").fill(CLAVE);
  await main.getByRole("button", { name: /^Continuar$/ }).click();
  await expect.poll(() => alta.codigo, { timeout: 30_000 }).toBeTruthy();

  // 2. La pantalla del código abre ARRIBA (venía del formulario, desplazado).
  await expect(page.locator('input[inputmode="numeric"]').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 3_000 }).toBeLessThanOrEqual(4);
  await escribirCodigo(page, alta.codigo!);

  // 3. Paso 2: la tarifa va junto al servicio, con su texto corto.
  await main.getByRole("button", { name: "Busque su servicio" }).waitFor({ timeout: 30_000 });
  await expect(main.getByText("¿Desde cuánto cobra?")).toBeVisible();
  await expect(main.getByText(/su perfil dirá "Precio a consultar"/)).toBeVisible();

  // 4. Una zona requiere provincia y cantón; una cobertura amplia no los sustituye.
  //    «Ubicación del servicio» es la misma pieza del panel: con todo apagado
  //    no hay formulario de zona hasta encender «Atiendo a domicilio».
  const ubicacion = main.locator('[data-field="location"]');
  const agregarZona = ubicacion.getByRole("button", { name: "Agregar zona", exact: true });
  await expect(agregarZona).toHaveCount(0);
  await main.getByRole("button", { name: "Busque su servicio" }).click();
  await page.getByPlaceholder("Buscar servicio…").fill("Desarrollo web");
  await page.getByRole("button", { name: /^Desarrollo web/ }).or(page.getByRole("option", { name: /^Desarrollo web/ })).first().click();

  // 5. Sin lugar de base no se puede continuar.
  await main.locator('input[type="tel"]').fill("88885555");
  await main.getByRole("button", { name: /^Continuar$/ }).click();
  await expect(ubicacion.getByText("Elija al menos una provincia y un cantón de base.")).toBeVisible();

  await ubicacion.getByRole("switch", { name: /Atiendo a domicilio/ }).click();
  await expect(agregarZona).toBeDisabled();
  await ubicacion.getByRole("button", { name: "Elija una provincia", exact: true }).click();
  await page.getByRole("option", { name: /^Alajuela$/ }).first().click();
  await expect(agregarZona).toBeDisabled();
  await ubicacion.getByRole("button", { name: "Elija un cantón", exact: true }).click();
  await page.getByRole("option", { name: /^Atenas$/ }).first().click();
  await agregarZona.click();
  await expect(ubicacion.getByText("Atenas, Alajuela", { exact: true })).toBeVisible();
  // Cobertura nacional: se agrega como otra zona, sin reemplazar la base.
  await ubicacion.getByRole("button", { name: "Agregar otra zona", exact: true }).click();
  await ubicacion.getByRole("button", { name: "Un cantón", exact: true }).click();
  await page.getByRole("option", { name: "Todo Costa Rica", exact: true }).click();
  await agregarZona.click();
  await expect(ubicacion.getByText("Atenas, Alajuela", { exact: true })).toBeVisible();
  await expect(ubicacion.getByText("Todo Costa Rica", { exact: true })).toBeVisible();
  await expect(ubicacion.getByRole("button", { name: "Quitar Todo Costa Rica", exact: true })).toBeVisible();

  // 6. Un teléfono fijo no sirve de WhatsApp.
  await main.locator('input[type="tel"]').fill("22223333");
  await main.getByRole("button", { name: /^Continuar$/ }).click();
  await expect(main.getByText(/parece de teléfono fijo/)).toBeVisible();
  await main.locator('input[type="tel"]').fill("88885555");
  await main.getByRole("button", { name: /^Continuar$/ }).click();

  // 7. Paso 3: solo la foto; la tarifa ya no está ahí.
  const publicarPerfil = main.getByRole("button", { name: /^Publicar mi perfil$/ });
  await publicarPerfil.waitFor({ timeout: 30_000 });
  await expect(main.getByText("¿Desde cuánto cobra?")).toHaveCount(0);
  await publicarPerfil.click();

  // 8. Cae en el PANEL, no en la lista de pasos (2026-12-22). «Complete su perfil» se abre aparte y lista solo lo
  //    pendiente de los cinco pasos, sin grupo de opcionales (31-dic-2026).
  await page.waitForURL((url) => url.pathname.endsWith("/dashboard/profesional") && !url.searchParams.has("tab"), { timeout: 60_000 });
  await ocultarDelBuscador();
  await gotoOK(page, "/dashboard/profesional?mode=offer&tab=completion");
  await expect(page.locator('[data-completion-step="photo"]')).toBeVisible({ timeout: 30_000 });
  const pendientes = await page.locator("[data-completion-step]").evaluateAll((filas) => filas.map((f) => f.getAttribute("data-completion-step")!));
  expect(pendientes.filter((clave) => !["photo", "whatsapp", "location", "services", "bio"].includes(clave))).toEqual([]);
  await expect(page.locator("[data-completion-progress]")).toHaveText(`${5 - pendientes.length} de 5 listos`);
  await expect(page.getByText("Opcionales", { exact: true })).toHaveCount(0);

  // 9. El aviso de bienvenida EXISTE en la base (el 4-oct la base los
  //    rechazaba en silencio y en producción no llegó ninguno).
  const admin = regressionAdminClient();
  const { data: perfil } = await admin.from("profiles").select("id").eq("email", correo).maybeSingle();
  const idPerfil = (perfil as { id?: string } | null)?.id;
  expect(idPerfil, "la cuenta nueva tiene perfil").toBeTruthy();
  await expect.poll(async () => {
    const { data } = await admin.from("notifications").select("type").eq("user_id", idPerfil!);
    return (data ?? []).map((f) => (f as { type: string }).type).sort().join(",");
  // «¿Necesitas a alguien?» ya no le llega a un profesional (9-oct-2026).
  }, { timeout: 15_000 }).toBe("completa_perfil");

  // 10. Notificaciones: el texto se lee COMPLETO y cada aviso lleva su raya.
  await gotoOK(page, "/notificaciones");
  // Nombra solo lo que falta (18-nov-2026): esta cuenta no subió foto.
  const largo = page.getByText(/^Agregue su foto.* para que los clientes conozcan lo que ofrece\.$/);
  await expect(largo).toBeVisible({ timeout: 30_000 });
  const medidas = await largo.evaluate((el) => {
    const fila = el.closest('[role="button"]') as HTMLElement;
    return { cortado: el.scrollHeight > el.clientHeight + 1, raya: getComputedStyle(fila).borderBottomWidth, derecha: parseFloat(getComputedStyle(fila).paddingRight) };
  });
  expect(medidas.cortado, "el aviso no se corta").toBe(false);
  expect(medidas.raya).toBe("1px");
  expect(medidas.derecha, "sin hueco grande a la derecha en el teléfono").toBeLessThanOrEqual(48);
  await expect(page.getByText(/Publique lo que necesita y los profesionales le (responden|contactan)/)).toHaveCount(0);
});
