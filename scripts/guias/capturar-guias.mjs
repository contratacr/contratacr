// Imágenes de los pasos de Guías (Mi panel): public/guias/<idioma>/<guía>-<paso>.webp
//
//   PLAYWRIGHT_BASE_URL=https://test.contratacr.com E2E_TEST_PASSWORD=... node scripts/guias/capturar-guias.mjs [guía ...] [--en | --es]
//
// Se toman de TEST o de un servidor propio contra la base local, en tamaño de teléfono, con la cuenta sembrada. No guarda ni envía nada: cada recorrido se detiene antes
// del último botón y toda escritura del app se corta. Los nombres, textos y fotos de la pantalla se cambian por datos
// inventados antes de la foto (`DATOS`), así que nunca sale una persona real. Al cambiar una pantalla del app: correrlo con
// el nombre de la guía, mirar las imágenes y subir VERSION_DE_IMAGENES en src/lib/guias.ts.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import ACTORES from "../actores-de-regresion.json" with { type: "json" };

const BASE = (process.env.PLAYWRIGHT_BASE_URL || "https://test.contratacr.com").replace(/\/$/, "");
if (/^https:\/\/(www\.)?contratacr\.com/.test(BASE)) throw new Error("Las guías se capturan en test, nunca en producción.");
if (!process.env.E2E_TEST_PASSWORD) throw new Error("Falta E2E_TEST_PASSWORD.");
const ANCHO = 390, ALTO = 260;
const args = process.argv.slice(2);
const pedidas = args.filter((a) => !a.startsWith("--"));
const idiomas = args.includes("--en") ? ["en"] : args.includes("--es") ? ["es"] : ["es", "en"];
const PANEL = "/dashboard/profesional?tab=";
const SOLICITUD = "/solicitudes/pintar-la-sala-y-el-comedor-152f9b51";

/** [lo que hay en test o en la base local, español, inglés]. Un negocio de pintura y su clienta, los dos inventados. */
const DATOS = [
  [/[\s\S]*necesita una página rápida[\s\S]*/g, "Sala y comedor juntos, unos 40 m² de pared.", "Living and dining room together, about 40 m² of wall."],
  [/Redes Bahía: proyecto in_progress/g, "Pintar la sala y el comedor", "Paint the living and dining room"],
  [/Pintar la sala y el comedor/g, "Pintar la sala y el comedor", "Paint the living and dining room"],
  [/Sala y comedor juntos, unos 40 m² de pared\.[\s\S]*/g, "Sala y comedor juntos, unos 40 m² de pared.", "Living and dining room together, about 40 m² of wall."],
  [/Proyecto determinista[\s\S]*/g, "Sala y comedor juntos, unos 40 m² de pared.", "Living and dining room together, about 40 m² of wall."],
  [/Redes Bahía|Estudio Delta/g, "Pinturas Herrera", "Pinturas Herrera"],
  [/^(Redes|Estudio)$/g, "Pinturas", "Pinturas"],
  [/^(Bahía|Delta)$/g, "Herrera", "Herrera"],
  [/[\s\S]*(cuenta de prueba|test account)[\s\S]*/g, "Pintamos casas y locales. Trabajo limpio y a tiempo.", "We paint homes and shops. Clean work, on time."],
  [/^(Desarrollo web y|Web development and)[\s\S]*/g, "Pintura · Heredia", "Painting · Heredia"],
  [/^(Sin indicar|Not specified|Not provided)$/g, "Heredia", "Heredia"],
  [/^(Sin detalles|No details)$/g, "Sala y comedor, unos 40 m²", "Living and dining room, about 40 m²"],
  [/Nueva página de servicios/g, "Pintar la sala y el comedor", "Paint the living and dining room"],
  [/Página de servicios/g, "Pintura", "Painting"],
  [/^1 (propuesta|proposal)$/g, "2 propuestas", "2 proposals"],
  [/^(Ver propuesta|View proposal)$/g, "Ver propuestas", "View proposals"],
  [/^(Diseño de apps|App design)$/g, "Pintura", "Painting"],
  [/Atenas, Alajuela/g, "Heredia", "Heredia"],
  [/^(Soporte técnico|Tech support|Technical support)$/g, "Murales", "Murals"],
  [/^(Aire acondicionado|Air conditioning)$/g, "Impermeabilización", "Waterproofing"],
  [/Servicio sintético local[\s\S]*/g, "Interiores y exteriores. Incluye preparar las paredes.", "Interiors and exteriors. Wall preparation included."],
  [/^(Le falta 1 paso|1 step left)$/g, "Le faltan 3 pasos", "3 steps left"],
  [/Sitio web corporativo|Corporate website/g, "Pintura de una casa", "House painting"],
  [/^Mateo H\.$/g, "Camila R.", "Camila R."],
  [/^(Desarrollo de apps móviles|Mobile app development|Desarrollo web|Web development|Redes e internet|Network(s|ing)? (and|&) internet)$/gi, "Pintura", "Painting"],
  [/^(Cámaras de seguridad|Security cameras)$/gi, "Murales", "Murals"],
  [/Diseño, Venta de Equipo[\s\S]*/g, "Interiores y exteriores. Incluye preparar las paredes.", "Interiors and exteriors. Wall preparation included."],
  [/Diseño, Instalación, Config[\s\S]*/g, "Murales para casas y locales.", "Murals for homes and shops."],
  [/Asistente administrativa de proyectos/g, "Asistente administrativa", "Administrative assistant"],
  [/Maestro de obra para remodelaciones residenciales/g, "Maestro de obra", "Construction foreman"],
  [/Solís\s+Construcción\s+y\s+Remodelación/g, "Constructora Los Robles", "Constructora Los Robles"],
  [/Apoyo administrativo para[\s\S]*/g, "Apoyo en la oficina con cotizaciones, facturas y clientes.", "Office support with quotes, invoices and clients."],
  [/María Fernanda Villalobos Echeverría/g, "Lucía Méndez", "Lucía Méndez"],
  [/Instalación de red/g, "Pintar sala y comedor", "Paint living and dining room"],
  [/Cableado estructurado/g, "Pintura de paredes", "Wall painting"],
  [/^(Cajera|Cashier)$/g, "Asistente administrativa", "Administrative assistant"],
  [/Mateo Herrera Solís/g, "Lucía Méndez Rojas", "Lucía Méndez Rojas"],
  [/e2e\.pro@contratacr\.test/g, "lucia.mendez@correo.com", "lucia.mendez@email.com"],
  [/(https:\/\/)?test\.contratacr\.com\/redes-bahia-988428c7a0/g, "contratacr.com/pinturas-herrera", "contratacr.com/pinturas-herrera"],
  [/https:\/\/test\.contratacr\.com\/redes-/g, "contratacr.com/", "contratacr.com/"],
  [/contratacr\.com\/profesionales\/redes-bahia-988428c7a0/g, "contratacr.com/lucia-mendez", "contratacr.com/lucia-mendez"],
  [/(https:\/\/)?sgsolutionscr\.com\/?/g, "Pintura de fachada", "House front painting"],
  [/En SG Solutions[\s\S]*/g, "Lavado, sellador y dos manos de pintura.", "Washing, sealer and two coats of paint."],
  [/Andrea\s+Vargas/g, "Andrés Solano", "Andrés Solano"],
  [/Instalar dos cámaras en la entrada/g, "Instalar dos cámaras en la entrada", "Install two cameras at the entrance"],
  [/Cambiar la llave de la cocina/g, "Cambiar la llave de la cocina", "Replace the kitchen tap"],
  [/Trabajé como cajera[\s\S]*/g, "Tres años en atención de clientes y manejo de oficina.", "Three years in customer service and office work."],
  [/(Cajera|Cashier) — Walmart/g, "Asistente — Oficina Central", "Assistant — Oficina Central"],
  [/Cajera|Cashier/g, "Asistente administrativa", "Administrative assistant"],
];

const T = {
  siguiente: /^(Siguiente|Next)$/, cotizar: /^(Cotizar|Solicitar cotización|Get a quote|Quote|Request a quote)$/,
};

/**
 * Los pasos. `ir` deja la pantalla lista; `marca` son los elementos que se señalan (un marco que los abarca a todos);
 * `centro` mueve el recorte cuando conviene ver más arriba o más abajo.
 */
const GUIAS = {
  findPro: [
    { ir: async (h) => { await h.go(`/profesionales?q=${h.t("pintura", "painting")}`); await h.p.mouse.click(180, 42); await h.espera(1500); }, marca: (h) => [h.p.locator("input").filter({ visible: true }).first(), h.p.getByPlaceholder(/^(Ubicación|Location)$/).or(h.p.getByText(/^(Ubicación|Location)$/)).filter({ visible: true }).first()], margen: 14, y: 0 },
    { ir: async (h) => { await h.go(`/profesionales?q=${h.t("pintura", "painting")}`); await h.unResultado(); }, marca: (h) => [h.p.locator("[data-guia-ficha]")], margen: 10 },
    { ir: async (h) => { await h.go(`/${ACTORES.cliente.slug}`); await h.portada(); }, marca: (h) => [h.boton(T.cotizar)] },
    { ir: async (h) => { await h.go(`/${ACTORES.cliente.slug}`); await h.boton(T.cotizar).click(); await h.espera(1800); await h.quitarOpciones(); }, marca: (h) => [h.d.getByRole("radio").first()], y: 60 },
  ],
  publishRequest: [
    { ir: (h) => h.go(`${PANEL}sent_projects`), marca: (h) => [h.boton(/^(Publicar solicitud|Post (a )?request)$/)], y: 0 },
    { ir: async (h) => { await h.publicar(); }, marca: (h) => [h.d.getByRole("radio", { name: h.t(/^Pintura$/, /^Painting$/) }).first()] },
    { ir: async (h) => { await h.publicar(); await h.siguiente(); await h.d.getByRole("radio").or(h.d.getByRole("checkbox")).or(h.d.locator("button[aria-pressed]")).first().click(); await h.espera(400); }, marca: (h) => [h.d.getByRole("radio").or(h.d.getByRole("checkbox")).or(h.d.locator("button[aria-pressed]")).first()] },
    { ir: async (h) => { await h.publicar(); await h.hastaElFinal(); }, marca: (h) => [h.d.getByRole("button").last()] },
  ],
  chooseProposal: [
    { ir: async (h) => {
      await h.go(`${PANEL}sent_projects`); await h.boton(/Nueva página|Pintar la sala/).click(); await h.espera(900);
      // Solo se ve la solicitud que se está comparando.
      await h.p.evaluate(() => { const fichas = [...document.querySelectorAll("main article, main li, main div")].filter((e) => /border/.test(e.className) && /Redes Bahía|Nueva página/.test(e.textContent) && e.getBoundingClientRect().width > 300 && /oportunidad|in_progress|Nueva página/.test(e.textContent)); for (const f of fichas) if (!/Nueva página/.test(f.textContent)) f.style.display = "none"; });
    }, marca: (h) => [h.boton(/^(Ver propuestas?|View proposals?)$/)], baja: -95 },
    { ir: (h) => h.propuestas(), marca: (h) => [h.p.locator("[data-propuesta-precio]").first(), h.p.locator("[data-propuesta-precio] + p").first()], margen: 6 },
    { ir: (h) => h.propuestas(), marca: (h) => [h.p.locator("[data-elegir-propuesta]").first()] },
    { ir: (h) => h.propuestas("accepted"), marca: (h) => [h.p.locator("[data-propuesta-elegida] button").first()] },
  ],
  leaveReview: [
    { ir: async (h) => { await h.go(`/${ACTORES.cliente.slug}`); await h.portada(); }, marca: (h) => [h.p.getByRole("tab", { name: /^(Reseñas|Reviews)$/ }).or(h.boton(/^(Reseñas|Reviews)$/)).first()] },
    { ir: async (h) => { await h.resena(); }, marca: (h) => [h.p.locator("[data-guia-estrellas]")], margen: 6 },
    { ir: async (h) => { await h.resena(); }, marca: (h) => [h.p.locator("[data-guia-enviar]")], baja: -70 },
  ],
  moreClients: [
    { ir: (h) => h.go(`${PANEL}home`), marca: (h) => [h.boton(/Le faltan? \d|\d+ steps? (left|to go)|steps?/)], margen: 4 },
    { ir: (h) => h.go(`${PANEL}home`), marca: (h) => [h.boton(/^(Compartir|Share)$/)], baja: -70 },
    { ir: async (h) => { await h.go(`${PANEL}home`); await h.boton(/^(Compartir|Share)$/).click(); await h.espera(900); }, marca: (h) => [h.d.getByRole("button", { name: /WhatsApp/ }).or(h.d.getByRole("link", { name: /WhatsApp/ })).first()] },
  ],
  services: [
    { ir: (h) => h.go(`${PANEL}services`), marca: (h) => [h.boton(/^(Agregar servicio|Add service)$/)], y: 0 },
    { ir: (h) => h.editarCategoria(), marca: (h) => [h.p.locator("textarea").filter({ visible: true }).first()] },
    { ir: async (h) => { await h.editarCategoria(); await h.p.locator('input[inputmode="numeric"]').filter({ visible: true }).first().scrollIntoViewIfNeeded(); await h.p.mouse.move(200, 400); await h.p.mouse.wheel(0, 260); await h.espera(500); }, marca: (h) => [h.p.locator('input[inputmode="numeric"]').filter({ visible: true }).first()], margen: 8, baja: 60 },
    { ir: async (h) => { await h.editarCategoria(); await h.p.mouse.move(200, 400); await h.p.mouse.wheel(0, 3000); await h.espera(700); }, marca: (h) => [h.boton(/^(Guardar cambios|Save changes)$/)] },
  ],
  showWork: [
    { ir: (h) => h.go(`${PANEL}photos`), marca: (h) => [h.boton(/^(Agregar un caso de éxito|Add a success story)$/)], y: 0 },
    { ir: (h) => h.casoNuevo(), marca: (h) => [h.p.getByText(/^(Agregar foto|Add photo)$/).filter({ visible: true }).first().locator("xpath=ancestor-or-self::*[self::button or self::label][1]")] },
    { ir: async (h) => { await h.casoNuevo(); await h.p.locator("input[placeholder]").filter({ visible: true }).first().fill(h.t("Pintura de fachada", "House front painting")); await h.p.locator("textarea").filter({ visible: true }).first().fill(h.t("Lavado, sellador y dos manos de pintura.", "Washing, sealer and two coats of paint.")); }, marca: (h) => [h.p.locator("input[placeholder]").filter({ visible: true }).first(), h.p.locator("textarea").filter({ visible: true }).first()], margen: 6 },
    { ir: async (h) => { await h.casoNuevo(); await h.p.locator("input[placeholder]").filter({ visible: true }).first().fill(h.t("Pintura de fachada", "House front painting")); await h.p.mouse.move(200, 400); await h.p.mouse.wheel(0, 3000); await h.espera(700); }, marca: (h) => [h.boton(/^(Guardar|Save)$/)] },
  ],
  askReviews: [
    { ir: (h) => h.go(`${PANEL}home`), marca: (h) => [h.boton(/^(Compartir|Share)$/)] },
    { ir: async (h) => { await h.go(`${PANEL}home`); await h.boton(/^(Compartir|Share)$/).click(); await h.espera(900); }, marca: (h) => [h.d.getByRole("button", { name: /Pedir una reseña|Ask for a review|Request a review/ })] },
    { ir: async (h) => { await h.go(`${PANEL}home`); await h.boton(/^(Compartir|Share)$/).click(); await h.espera(900); await h.d.getByRole("button", { name: /Pedir una reseña|Ask for a review|Request a review/ }).click(); await h.espera(900); }, marca: (h) => [h.d.getByRole("button", { name: /WhatsApp/ }).or(h.d.getByRole("link", { name: /WhatsApp/ })).first()] },
  ],
  sendProposal: [
    { ir: async (h) => { await h.go("/solicitudes"); await h.p.evaluate(() => { const van = /Pintar la sala|Instalar dos cámaras|Cambiar la llave/; const filas = [...document.querySelectorAll("main li, main article, main a, main [role=button]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 300 && r.height > 60 && r.height < 200; }); for (const f of filas) if (!van.test(f.textContent)) f.style.display = "none"; }); }, marca: (h) => [h.p.getByText("Pintar la sala y el comedor").first().locator("xpath=ancestor-or-self::*[self::a or self::li or self::article][last()]")], margen: 2 },
    { ir: (h) => h.go(SOLICITUD), marca: (h) => [h.boton(/Enviar propuesta|Send (a )?proposal/)], juntar: true },
    { ir: async (h) => { await h.go(`${SOLICITUD}?propuesta=1`); await h.d.locator("input").first().fill("180.000"); }, marca: (h) => [h.d.locator("input").first()], y: 120 },
    { ir: (h) => h.propuestaLista(), marca: (h) => [h.d.getByRole("button", { name: /^(Enviar propuesta|Send (a )?proposal)$/ })], juntar: true },
  ],
  makeQuote: [
    { ir: (h) => h.go(`${PANEL}quotes`), marca: (h) => [h.boton(/^(Nueva cotización|New quote)$/)], y: 0 },
    { ir: async (h) => { await h.go(`${PANEL}quotes`); await h.boton(/^(Nueva cotización|New quote)$/).click(); await h.d.getByPlaceholder(/María Rodríguez/).fill("Lucía Méndez"); await h.espera(500); }, marca: (h) => [h.d.getByPlaceholder(/María Rodríguez/)] },
    { ir: (h) => h.lineaDeCotizacion(), marca: (h) => [h.d.getByPlaceholder(/^(Descripción|Description)$/), h.d.getByPlaceholder("0").last()], margen: 6 },
    { ir: async (h) => { await h.go(`${PANEL}quotes`); await h.boton(/María Fernanda/).click(); await h.espera(1500); await h.p.evaluate(() => { const c = [...document.querySelectorAll("[role=dialog] *")].find((e) => /^(Vencida|Expired)$/.test(e.textContent.trim()) && !e.children.length); if (c) (c.closest("div") || c).style.display = "none"; }); }, marca: (h) => [h.d.getByRole("button", { name: /PDF/ })], juntar: true },
  ],
  cv: [
    { ir: (h) => h.go(`${PANEL}cv`), marca: (h) => [h.boton(/^(Nuevo CV|New (CV|resume))$/i)], y: 0 },
    { ir: async (h) => { await h.go(`${PANEL}cv`); await h.boton(/^(Nuevo CV|New (CV|resume))$/i).click(); await h.espera(1200); }, marca: (h) => [h.boton(/Hacerlo con el asistente|with the assistant/i)] },
    { ir: (h) => h.cvAbierto(), marca: (h) => [h.boton(/^(Editar|Edit)$/, 1)] },
    { ir: (h) => h.cvAbierto(), marca: (h) => [h.boton(/^(Descargar PDF|Download PDF)$/)] },
  ],
  applyJob: [
    { ir: (h) => h.go("/empleos"), marca: (h) => [h.p.getByText("Asistente administrativa de proyectos").first().locator("xpath=ancestor-or-self::*[self::a or self::li or self::article][last()]")], margen: 0 },
    { ir: async (h) => { await h.go("/empleos"); await h.p.getByText("Asistente administrativa de proyectos").first().click(); await h.espera(3000); }, marca: (h) => [h.boton(/^(Postularme|Apply)$/)] },
    { ir: (h) => h.postular(), marca: (h) => [h.p.getByText(/^(Subir CV|Upload (CV|resume))$/i).first().locator("xpath=ancestor-or-self::*[self::button or self::label][1]")] },
    { ir: (h) => h.postular(), marca: (h) => [h.boton(/^(Enviar postulación|Send application|Submit application)$/)] },
  ],
  messages: [
    { ir: async (h) => { await h.go("/mensajes"); await h.p.getByText("Estudio Delta").filter({ visible: true }).first().waitFor({ timeout: 30_000 }); await h.chats(); }, marca: (h) => [h.p.locator("[data-guia-chat]")], margen: 0 },
    { ir: async (h) => { await h.conversacion(); await h.p.locator("textarea, [contenteditable=true]").filter({ visible: true }).last().fill(h.t("Sí, a las 9.", "Yes, at 9.")); await h.espera(600); }, marca: (h) => [h.boton(/^(Enviar|Send)( mensaje| message)?$/)] },
    { ir: (h) => h.conversacion(), marca: (h) => [h.boton(/adjunt|attach|archivo|file/i)] },
  ],
  alerts: [
    { ir: (h) => h.go(`${PANEL}home`), marca: (h) => [h.boton(/^(Notificaciones|Notifications)/)], y: 0 },
    { app: true, ir: async (h) => { await h.go("/notificaciones", 6000); await h.boton(/^(Ahora no|Not now)$/).click().catch(() => {}); await h.p.getByTestId("avisos-apagados").waitFor(); await h.espera(1200); await h.p.evaluate(() => { for (const e of document.querySelectorAll("p,div,span")) if (!e.children.length && /guardar como leída|as read/.test(e.textContent)) e.style.visibility = "hidden"; }); }, marca: (h) => [h.p.getByTestId("avisos-apagados").getByRole("button")], y: 0 },
    // Con el permiso negado, la app abre esta hoja sola; si no, la abre "Activar".
    { app: true, ir: async (h) => { await h.go("/notificaciones", 6000); if (!(await h.boton(/^(Abrir Ajustes|Open Settings)$/).isVisible().catch(() => false))) await h.p.getByTestId("avisos-apagados").getByRole("button").click(); await h.espera(1500); }, marca: (h) => [h.boton(/^(Abrir Ajustes|Open Settings)$/)] },
  ],
  accountData: [
    { ir: (h) => h.go(`${PANEL}home`), marca: (h) => [h.boton(/^(Perfil|Mi perfil|Profile|My profile)$/)] },
    { ir: (h) => h.go(`${PANEL}profile`), marca: (h) => [h.boton(/^(Cuenta y seguridad|Account (and|&) security)/)] },
    { ir: (h) => h.go(`${PANEL}cuenta`), marca: (h) => [h.boton(/^(Cambiar correo|Change email)$/)], y: 0 },
  ],
};

function ayudas(p, idioma) {
  const h = {
    p,
    t: (es, en) => (idioma === "en" ? en : es),
    espera: (ms) => p.waitForTimeout(ms),
    get d() { return p.locator('[role="dialog"]').filter({ visible: true }).last(); },
    boton: (nombre, i = 0) => p.getByRole("button", { name: nombre }).or(p.getByRole("link", { name: nombre })).filter({ visible: true }).nth(i),
    async go(ruta, ms = 3500) {
      await p.goto(BASE + (idioma === "en" ? "/en" : "") + ruta, { waitUntil: "load" });
      await h.espera(ms);
      const galletas = p.getByRole("button", { name: /^(Continuar|Continue|Continue to site)$/ }).filter({ visible: true });
      if (await p.getByText(/^Cookies/).first().isVisible().catch(() => false)) await galletas.first().click().catch(() => {});
    },
    siguiente: async () => { await h.d.getByRole("button", { name: T.siguiente }).last().click(); await h.espera(900); },
    async publicar() {
      await h.go(`${PANEL}sent_projects`);
      await h.boton(/^(Publicar solicitud|Post (a )?request)$/).click(); await h.espera(1500);
      await h.d.getByRole("radio", { name: h.t(/^Pintura$/, /^Painting$/) }).first().click(); await h.espera(400);
    },
    async hastaElFinal() {
      for (let i = 0; i < 9; i += 1) {
        const quedan = h.d.getByRole("button", { name: T.siguiente }).last();
        if (!(await quedan.isVisible().catch(() => false))) return;
        const opcion = h.d.getByRole("radio").or(h.d.getByRole("checkbox")).or(h.d.locator("button[aria-pressed]")).first();
        if (i > 0 && await opcion.isVisible().catch(() => false)) await opcion.click().catch(() => {});
        await h.siguiente();
      }
    },
    /** La lista de resultados con un solo negocio, el inventado. */
    async unResultado() {
      await p.evaluate(() => {
        const boton = [...document.querySelectorAll("a,button")].find((b) => /^(Solicitar cotización|Cotizar|Request a quote|Get a quote|Quote)$/.test((b.innerText || "").trim()) && b.getBoundingClientRect().height);
        let ficha = boton; while (ficha && !/^\s*1\.\s/m.test(ficha.innerText || "")) ficha = ficha.parentElement;
        ficha.setAttribute("data-guia-ficha", "");
        for (let nivel = ficha; nivel && nivel !== document.body; nivel = nivel.parentElement) for (let hermana = nivel.nextElementSibling; hermana; hermana = hermana.nextElementSibling) hermana.style.visibility = "hidden";
        const nombre = [...ficha.querySelectorAll("*")].find((e) => !e.children.length && /\S{3}/.test(e.textContent) && !/^\s*1\.\s*$/.test(e.textContent));
        const alto = nombre.getBoundingClientRect().top;
        for (const e of ficha.querySelectorAll("*")) if (!e.children.length && e !== nombre && !e.closest("svg") && Math.abs(e.getBoundingClientRect().top - alto) < 12 && !/^\s*1\.\s*$/.test(e.textContent)) e.textContent = "";
        for (const n of nombre.parentElement.childNodes) if (n.nodeType === 3 && n.nodeValue.trim() && !/^\s*1\./.test(n.nodeValue)) n.nodeValue = "";
        nombre.textContent = /^\s*1\./.test(nombre.textContent) ? "1. Pinturas Herrera" : "Pinturas Herrera";
        for (const e of ficha.querySelectorAll("*")) if (!e.children.length) { if (/^\s*\+\d+\s*$/.test(e.textContent)) e.textContent = ""; if (/,\s*(Alajuela|San José|Cartago|Heredia|Guanacaste|Limón|Puntarenas)/.test(e.textContent)) e.textContent = "Heredia"; }
      });
    },
    /** Portada lisa en vez de la foto del perfil. */
    portada: () => p.evaluate(() => { for (const i of document.querySelectorAll("main img, header ~ * img")) if (i.getBoundingClientRect().width > 200) i.style.visibility = "hidden"; for (const e of document.querySelectorAll("*")) if (e.scrollWidth > e.clientWidth + 20 && /Reseñas|Reviews/.test(e.textContent) && e.clientHeight < 80) e.scrollLeft = 9999; }),
    quitarOpciones: () => p.evaluate(() => { const r = [...document.querySelectorAll('[role=dialog] [role=radio], [role=dialog] label')]; r.forEach((e, i) => { const n = [...e.querySelectorAll("*")].find((x) => !x.children.length && x.textContent.trim()); if (i === 1 && n) n.textContent = document.documentElement.lang === "en" ? "Murals" : "Murales"; if (i > 1) e.style.display = "none"; }); }),
    /** La ficha de una solicitud propia con dos propuestas: los componentes reales con datos inventados, sin escribir nada en test. */
    async propuestas(estado = "pending") {
      const una = (id, nombre, precio, resenas, mensaje, cuando, status) => ({ id, professionalId: id, proName: nombre, proAvatar: null, proSlug: "ejemplo", rating: 4.9, reviewCount: resenas, workPhotos: [], price: precio, priceMax: null, needsVisit: false, startWhen: cuando, message: mensaje, status, createdAt: "2026-12-20T15:00:00Z" });
      const lista = [una("a1", "Pinturas Herrera", 180000, 12, h.t("Incluye preparar las paredes y dos manos de pintura.", "Includes wall preparation and two coats of paint."), "this_week", estado), una("a2", "Color y Brocha", 210000, 7, h.t("Incluye materiales.", "Materials included."), "next_week", estado === "accepted" ? "declined" : "pending")];
      const dato = JSON.stringify(JSON.stringify(lista)).slice(1, -1);
      await p.route(`**${SOLICITUD}*`, async (ruta) => {
        if (ruta.request().resourceType() !== "document") return ruta.continue();
        const r = await ruta.fetch();
        const cuerpo = (await r.text()).replace('\\"viewer\\":\\"pro\\"', '\\"viewer\\":\\"owner\\"').replace('\\"proposals\\":\\"$undefined\\"', () => `\\"proposals\\":${dato}`);
        await ruta.fulfill({ response: r, body: cuerpo });
      });
      await h.go(SOLICITUD, 4500);
      await p.unroute(`**${SOLICITUD}*`);
      await p.locator("[data-propuestas-lista]").waitFor({ timeout: 10_000 });
      // La ficha es de otra persona: su dueña no ve "Enviar propuesta" abajo.
      await p.evaluate(() => { for (const b of document.querySelectorAll("button")) if (/^(Enviar propuesta|Send (a )?proposal)$/.test(b.innerText.trim())) b.closest("div").style.visibility = "hidden"; });
      if (estado === "accepted") return;
      await p.locator("[data-propuesta]").first().scrollIntoViewIfNeeded();
    },
    async resena() {
      await h.go(`/${ACTORES.cliente.slug}?tab=resenas`, 4500);
      await p.evaluate((en) => {
        const area = [...document.querySelectorAll("textarea")].find((a) => a.getBoundingClientRect().height);
        const caja = area.closest("form") || area.parentElement.parentElement;
        const envia = [...caja.querySelectorAll("button")].find((b) => /reseña|review/i.test(b.innerText)); envia.setAttribute("data-guia-enviar", "");
        // La cuenta ya dejó una: se ve como la primera vez.
        for (const e of caja.querySelectorAll("*")) if (!e.children.length) { if (/^(Editar su reseña|Edit your review)$/.test(e.textContent.trim())) e.textContent = en ? "Write a review" : "Escriba una reseña"; if (/^(Actualizar reseña|Update review)$/.test(e.textContent.trim())) e.textContent = en ? "Post review" : "Publicar reseña"; }
        area.value = en ? "On time and very careful work. Everything was left clean." : "Puntual y muy cuidadoso. Dejó todo limpio.";
        let estrellas = caja.querySelector('[aria-label*="estrella"], [aria-label*="star"]'); while (estrellas.getBoundingClientRect().width < 120) estrellas = estrellas.parentElement; estrellas.setAttribute("data-guia-estrellas", "");
        area.scrollIntoView({ block: "center" });
      }, idioma === "en");
      await h.espera(400);
    },
    async editarCategoria() {
      await h.go(`${PANEL}services`); await h.boton(/^(Editar información|Edit (information|details|info))$/).click(); await h.espera(1500);
      await p.locator("textarea").filter({ visible: true }).first().fill(h.t("Interiores y exteriores. Incluye preparar las paredes y dos manos de pintura.", "Interiors and exteriors. Includes wall preparation and two coats of paint."));
    },
    async casoNuevo() { await h.go(`${PANEL}photos`); await h.boton(/^(Agregar un caso de éxito|Add a success story)$/).click(); await h.espera(1500); },
    async propuestaLista() {
      await h.go(`${SOLICITUD}?propuesta=1`); await h.d.locator("input").first().fill("180000"); await h.siguiente();
      const lista = h.d.locator("select");
      if (await lista.count()) await lista.first().selectOption({ index: 2 });
      else { await h.d.getByText(/^(Elija una opción|Choose an option)$/).click(); await h.espera(500); await p.getByRole("option").nth(1).click(); }
      await h.siguiente(); await h.d.locator("textarea").first().fill(h.t("Incluye preparar las paredes y dos manos de pintura.", "Includes wall preparation and two coats of paint.")); await h.siguiente();
    },
    async lineaDeCotizacion() {
      await h.go(`${PANEL}quotes`); await h.boton(/^(Nueva cotización|New quote)$/).click(); await h.espera(900);
      await h.d.getByPlaceholder(/María Rod/).fill("Lucía Méndez"); await h.siguiente();
      await h.d.getByPlaceholder(/^(Descripción|Description)$/).fill(h.t("Pintar sala y comedor", "Paint living and dining room"));
      await h.d.getByPlaceholder("0").last().fill("90000"); await h.espera(400);
    },
    async cvAbierto() { await h.go(`${PANEL}cv`); await h.boton(/^(Cajera|Cashier)/).click(); await h.espera(2500); },
    async postular() {
      await h.go("/empleos"); await p.getByText("Asistente administrativa de proyectos").first().click(); await h.espera(2500);
      await h.boton(/^(Postularme|Apply)$/).click(); await h.espera(3000);
      // La cuenta de prueba tiene el mismo CV dos veces.
      await p.evaluate(() => { const r = [...document.querySelectorAll("main [role=radio], main input[type=radio]")]; let f = r[1]; while (f && f.getBoundingClientRect().width < 280) f = f.parentElement; if (f) f.style.display = "none"; if (r[0] && !(r[0].checked || r[0].getAttribute("aria-checked") === "true")) r[0].click(); });
    },
    chats: () => p.evaluate((en) => {
      const filas = [...document.querySelectorAll("li, a, button, [role=listitem]")].filter((e) => /Estudio Delta|Publicidad ContrataCR|Camila Rojas/.test(e.textContent) && e.getBoundingClientRect().height > 40 && e.getBoundingClientRect().height < 130);
      const unicas = filas.filter((f) => !filas.some((o) => o !== f && o.contains(f)));
      const datos = [["LM", "Lucía Méndez", en ? "Can you come on Thursday morning?" : "¿Puede venir el jueves en la mañana?", "9:20"], ["AS", "Andrés Solano", en ? "Thank you, see you tomorrow." : "Gracias, nos vemos mañana.", en ? "Yesterday" : "Ayer"]];
      unicas.forEach((f, i) => {
        if (!datos[i]) { f.style.display = "none"; return; }
        if (!i) f.setAttribute("data-guia-chat", "");
        f.dataset.guiaIniciales = datos[i][0];
        const hojas = [...f.querySelectorAll("*")].filter((e) => !e.children.length && e.textContent.trim() && !e.closest("svg"));
        const nombre = hojas.find((e) => /Estudio Delta|Publicidad ContrataCR|Camila Rojas/.test(e.textContent)); nombre.textContent = datos[i][1];
        const fecha = hojas.find((e) => /^\d{1,2} \p{L}+\.?$|^\p{L}+\.? \d{1,2}$/u.test(e.textContent.trim())); if (fecha) fecha.textContent = datos[i][3];
        const texto = hojas.filter((e) => e !== nombre && e !== fecha && e.textContent.trim().length > 12).at(-1); if (texto) texto.textContent = datos[i][2];
      });
    }, idioma === "en"),
    async conversacion() {
      await h.go("/mensajes"); await h.boton(/Estudio Delta/).click({ timeout: 30_000 }); await h.espera(8000);
      await p.evaluate((en) => {
        const textos = en ? ["Hi, how much is it to paint the living room?", "Hello, with pleasure. When could I come to see it?", "Can you come on Thursday morning?"] : ["Hola, ¿cuánto cuesta pintar la sala?", "Buenas, con gusto. ¿Cuándo puedo ir a verla?", "¿Puede venir el jueves en la mañana?"];
        document.body.dataset.guiaIniciales = "LM";
        const campo = [...document.querySelectorAll("textarea,[contenteditable=true],input[placeholder]")].filter((e) => e.getBoundingClientRect().height).at(-1);
        const barra = campo.getBoundingClientRect().top;
        const hojas = [...document.querySelectorAll("p,span,div")].filter((e) => !e.children.length && /Te compartimos|E2E|Queremos mostrar|Perfecto/.test(e.textContent) && e.getBoundingClientRect().top < barra);
        const cuantas = hojas.length; hojas.forEach((e, i) => { const k = i - (cuantas - 1); e.textContent = k === 0 ? textos[2] : k === -1 ? textos[1] : textos[0]; });
      }, idioma === "en");
    },
  };
  return h;
}

async function cambiarDatos(p, idioma) {
  await p.evaluate(({ datos, en }) => {
    const reglas = datos.map(([f, b, es, ing]) => [new RegExp(f, b), en ? ing : es]);
    const pasar = (s) => reglas.reduce((x, [r, y]) => x.replace(r, y), s);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (!/^(SCRIPT|STYLE)$/.test(n.parentElement?.tagName ?? "")) { const v = n.nodeValue; const c = v.trim(); if (c) { const q = pasar(c); if (q !== c) n.nodeValue = v.replace(c, () => q); } }
    for (const c of document.querySelectorAll("input,textarea")) { if (c.placeholder) c.placeholder = pasar(c.placeholder); const v = pasar(c.value || ""); if (v !== c.value) c.value = v; }
    for (const e of document.querySelectorAll("span,p")) if (!e.children.length && /^(Vencida|Expired)$/.test(e.textContent.trim())) e.style.visibility = "hidden";
    // Toda foto de perfil pasa a iniciales.
    for (const i of document.images) {
      const r = i.getBoundingClientRect();
      if (r.width < 24 || r.width > 130 || /brand|logo-mark/.test(i.currentSrc)) continue;
      const deCamila = /^\s*Camila R\./.test(i.parentElement?.parentElement?.innerText ?? "") || /^\s*Camila R\./.test(i.parentElement?.parentElement?.parentElement?.innerText ?? "");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#dff1fa"/><text x="40" y="50" font-family="Inter,Arial" font-weight="800" font-size="28" text-anchor="middle" fill="#0089bb">${i.closest("[data-guia-iniciales]")?.dataset.guiaIniciales ?? (deCamila ? "CR" : "PH")}</text></svg>`;
      i.removeAttribute("srcset"); i.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }
  }, { datos: DATOS.map(([r, es, ing]) => [r.source, r.flags, es, ing]), en: idioma === "en" });
}

async function foto(p, h, paso, destino) {
  // Se anotan antes de cambiar los textos: varias se buscan por lo que dice test.
  const marcas = [];
  for (const [i, m] of paso.marca(h).entries()) { await m.scrollIntoViewIfNeeded({ timeout: 8000 }); await m.evaluate((e, n) => e.setAttribute("data-guia-marca", n), String(i)); marcas.push(p.locator(`[data-guia-marca="${i}"]`)); }
  // Un botón fijo abajo queda lejos de lo que se lee: con la pantalla más corta se ven juntos.
  if (paso.juntar) await p.setViewportSize({ width: ANCHO, height: paso.alto ?? 470 });
  await cambiarDatos(p, h.t("es", "en"));
  await h.espera(500);
  await cambiarDatos(p, h.t("es", "en"));
  const cajas = [];
  for (const m of marcas) cajas.push(await m.boundingBox({ timeout: 5000 }));
  const alto = p.viewportSize().height, m = paso.margen ?? 4;
  const x0 = Math.max(3, Math.min(...cajas.map((c) => c.x)) - m), y0 = Math.max(3, Math.min(...cajas.map((c) => c.y)) - m);
  const x1 = Math.min(ANCHO - 3, Math.max(...cajas.map((c) => c.x + c.width)) + m), y1 = Math.min(alto - 3, Math.max(...cajas.map((c) => c.y + c.height)) + m);
  const y = Math.round(Math.max(0, Math.min(alto - ALTO, paso.y ?? (y0 + y1) / 2 - ALTO / 2 + (paso.baja ?? 0))));
  const redondo = await marcas[0].evaluate((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0);
  await p.evaluate(({ x0, y0, x1, y1, r }) => {
    document.querySelectorAll("[data-guia-marco]").forEach((e) => e.remove());
    const d = document.createElement("div"); d.setAttribute("data-guia-marco", "");
    d.style.cssText = `position:fixed;left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px;border-radius:${r}px;outline:3px solid #162543;outline-offset:0;box-shadow:0 0 0 9999px rgba(22,37,67,.1);z-index:2147483647;pointer-events:none`;
    document.body.appendChild(d);
  }, { x0, y0, x1, y1, r: Math.min(Math.max(redondo + m, 12), (y1 - y0) / 2) });
  // Si la pantalla se movió después de medir, el marco quedó en otro lado: se intenta de nuevo.
  for (const [i, m] of marcas.entries()) { const b = await m.boundingBox({ timeout: 5000 }); if (!b || Math.abs(b.y - cajas[i].y) > 3 || b.y + b.height < y || b.y > y + ALTO) throw new Error("La pantalla se movió al capturar"); }
  const png = await p.screenshot({ clip: { x: 0, y, width: ANCHO, height: ALTO } });
  await sharp(png).resize(780, 520).webp({ quality: 78 }).toFile(destino);
}

const navegador = await chromium.launch();
let fallos = 0;
for (const idioma of idiomas) {
  const carpeta = new URL(`../../public/guias/${idioma}/`, import.meta.url).pathname;
  mkdirSync(carpeta, { recursive: true });
  const opciones = { viewport: { width: ANCHO, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce", locale: idioma === "en" ? "en-US" : "es-CR" };
  const entrada = await navegador.newContext(opciones);
  const e = await entrada.newPage();
  await e.goto(`${BASE}/login`, { waitUntil: "load" }); await e.waitForTimeout(2500);
  const portada = e.locator(".ccr-login-portada");
  if (await portada.isVisible().catch(() => false)) await portada.getByRole("button", { name: /Inicie sesión|Log in/i }).first().click();
  await e.locator('main input[type="email"]').fill(ACTORES.profesional.correo);
  await e.locator('main input[type="password"]').fill(process.env.E2E_TEST_PASSWORD);
  const terminos = e.locator("main").getByRole("checkbox"); if (await terminos.isVisible().catch(() => false)) await terminos.check();
  await e.locator("main").getByRole("button", { name: /Ingresar|Log in/i }).first().click();
  await e.waitForURL(/dashboard\/profesional/, { timeout: 40_000 }); await e.waitForTimeout(3000);
  // Las cookies se responden una vez; así ninguna imagen sale con esa ventana encima.
  await e.getByRole("button", { name: /^(Continuar|Continue|Continue to site)$/ }).first().click({ timeout: 8000 }).catch(() => {});
  await e.waitForTimeout(500);
  const sesion = await entrada.storageState(); await entrada.close();

  for (const [guia, pasos] of Object.entries(GUIAS)) {
    if (pedidas.length && !pedidas.includes(guia)) continue;
    // Test a veces responde con un error pasajero: hasta tres intentos por imagen.
    for (const [i, paso] of pasos.entries()) for (let intento = 1; intento <= 3; intento += 1) {
      const c = await navegador.newContext({ ...opciones, storageState: sesion });
      const p = await c.newPage();
      // Nada se guarda: solo pasan las lecturas y lo que el app necesita para reconocer la sesión.
      await c.route((u) => /\/api\/|\/rest\/v1\//.test(u.pathname), (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) || /\/rpc\/|\/auth\//.test(r.request().url()) ? r.continue() : /notifications/.test(r.request().url()) ? r.fulfill({ status: 204, body: "" }) : r.abort()));
      await p.addStyleTag({ content: "" }).catch(() => {});
      await p.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ".ccr-gorro-navidad,.ccr-gorro-de-carga,nextjs-portal{display:none!important}*{caret-color:transparent!important}"; document.head.appendChild(s); }); });
      if (paso.app) await p.addInitScript(() => {
        // La app del iPhone con las notificaciones apagadas.
        window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
        const metodos = ["checkPermissions", "requestPermissions", "register", "addListener", "removeListener", "removeAllListeners", "getDeliveredNotifications", "createChannel"];
        window.Capacitor = { PluginHeaders: [{ name: "PushNotifications", methods: metodos.map((name) => ({ name, rtype: name === "addListener" ? "callback" : "promise" })) }], nativePromise: async () => ({ receive: "denied", notifications: [] }), nativeCallback: () => "1", isNativePlatform: () => true, getPlatform: () => "ios" };
      });
      const destino = `${carpeta}${guia}-${i + 1}.webp`;
      const h = ayudas(p, idioma);
      p.setDefaultTimeout(12_000); p.setDefaultNavigationTimeout(30_000);
      let salio = false;
      try { await paso.ir(h); await foto(p, h, paso, destino); salio = true; console.log("listo", idioma, guia, i + 1); }
      catch (error) { if (intento === 3) fallos += 1; console.log("FALLO", idioma, guia, i + 1, String(error).split("\n").slice(0, 3).join(" ").slice(0, 260)); if (process.env.GUIAS_DEPURAR) await p.screenshot({ path: `${process.env.GUIAS_DEPURAR}/${idioma}-${guia}-${i + 1}.png` }); }
      await c.close();
      if (salio) break;
    }
  }
}
await navegador.close();
if (fallos) { console.log(`${fallos} sin capturar`); process.exitCode = 1; }
