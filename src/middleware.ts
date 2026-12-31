import { iosAppStoreFallback } from "@/lib/mobile/ios-app-entry";
import { MAINTENANCE_BYPASS_COOKIE, MAINTENANCE_BYPASS_MAX_AGE, MAINTENANCE_HEADERS, MAINTENANCE_HTML, decideMaintenance } from "@/lib/maintenance";
import { enforceApiMfa } from "@/lib/auth/api-mfa";
import { proWorkspaceGate, PRO_WS_HEADERS } from "@/lib/pro/workspace-gate";
import { coreOn } from "@/lib/pro/core/switch";
import { proName } from "@/lib/pro/moved";
import { PRO_ADMINS_ONLY, PRO_ENABLED, isProAdminGateExempt, isProOnlyPath } from "@/lib/pro/enabled";
import { isVerifiedAdminRequest } from "@/lib/pro/admin-gate";
import { askProGate, carryProKnown } from "@/lib/pro/request-gate";
import { businessAddress, isBusinessTab, panelWithoutBusiness } from "@/lib/pro/business-tab";
import { PRO_DEMO_ENABLED, isDemoBlockedWrite, isDemoSession } from "@/lib/pro/demo";
import { proJobCanonicalPath, proJobRoutePath } from "@/lib/pro/job-route";
import { MIDDLEWARE_PRINT_ROUTES, PRINT_NONCE_HEADER, newPrintNonce, printContentPolicy } from "@/lib/pro/print-csp";
import { pendingRegistrationPath, registrationComplete } from "@/lib/auth/registration-state";
import { createServerClient } from "@supabase/ssr";
import { accountsFetch } from "@/lib/cuentas/puerta";
import { categorySlug, idDesdeDireccion } from "@/lib/data/category-slug";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { servicioDeUnaPalabra } from "@/lib/data/service-from-word";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { ALL_CATEGORIES } from "@/lib/data/categories";
import { RAIZ_DE_BUSQUEDA, SIN_SERVICIO, esProvinciaDeRuta, filtrosDeRuta, rutaDeBusqueda } from "@/lib/buscar-url";
import { RUTAS_DEL_SITIO } from "@/lib/site-routes";
import { idiomaDeRuta, rutaConIdioma, sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import createIntlMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { isUnsafeLocalProductionWrite, unsafeLocalProductionWriteResponse } from "./lib/security/write-guard";
import { PromiseTimeoutError, withPromiseTimeout } from "./lib/promise-timeout";
import { boundedSupabaseFetch } from "./lib/supabase/bounded-fetch";
import { hasAuthCookie as hayCookieDeSesion, isAuthCookie } from "./lib/session/cookie";
import { pageSessionIsValid } from "./lib/session/local-person";

const handleI18n = createIntlMiddleware(routing);

// Paths that require a logged-in + onboarding-complete session
const PROTECTED_PREFIXES = ["/dashboard"];

// Paths that are always public (never redirected to onboarding)
const PUBLIC_PREFIXES = [
  "/onboarding",
  "/continuar-perfil",
  "/login",
  "/registro",
  "/olvide-contrasena",
  "/reset-password",
  "/auth",
  "/buscar",
  "/profesionales",
  "/categorias",
  "/servicios",
  "/como-funciona",
  "/terminos",
  "/privacidad",
  // Pro local: public vendor page of a bid invitation (development-only route).
  "/licitacion-proveedor",
  // Pro local (row 51): public vendor page of a purchase order link (development-only route).
  "/orden-proveedor",
  // Pro local (leads area): public page of a published contact form.
  "/formulario-contacto",
  // Pro local (Round 6A): public hosted page of a payment link (development-only route).
  "/pagar",
  // Pro local (Round 6D): professional website and campaign unsubscribe page (development-only routes).
  "/sitio",
  "/baja-pro",
  // Pro local (post-security fixes): confirmation of a site-form email subscription (double opt-in, development-only).
  "/confirmar-pro",
  // Pro local (Round 7A): job invitation page; it keeps the #codigo fragment through sign-in itself
  // (a middleware redirect would drop it after login). The page checks the session (development-only).
  "/dashboard/unirse-proyecto",
];

// Cloudflare's OpenNext adapter does not yet support the Node.js-only `proxy.ts`
// convention introduced by Next.js 16. Keep this request boundary in the legacy
// Edge Middleware convention until the adapter supports Node Proxy. It still runs
// before every matched route: i18n locale routing + the Supabase auth gate.
// UNA REESCRITURA NUESTRA SALTA EL MIDDLEWARE DE next-intl, que es el que le
// dice a la página en qué idioma está (encabezado X-NEXT-INTL-LOCALE). Sin él la
// página cae al español: /en/profesionales/… salía con «3 profesionales en
// Santa Bárbara», los filtros y hasta el menú de abajo en español. El idioma
// sale de la ruta de destino (/es/… o /en/…).
function reescribirConIdioma(request: NextRequest, destino: URL) {
  const idioma = /^\/(en|es)(?=\/|$)/.exec(destino.pathname)?.[1] ?? "es";
  const encabezados = new Headers(request.headers);
  encabezados.set("X-NEXT-INTL-LOCALE", idioma);
  // What the root layout reads for <html lang>: without it /en/profesionales was served marked as Spanish.
  encabezados.set("x-ccr-locale", idioma);
  return NextResponse.rewrite(destino, { request: { headers: encabezados } });
}

// ¿/profesionales/<x> es un servicio? El catálogo real vive en la tabla
// `categories` —incluye los servicios creados desde el panel, que el código no
// conoce—. Se lee sin sesión (es público) y se guarda cinco minutos por
// instancia: un perfil no paga una consulta por visita. Si la base no contesta,
// decide la forma: sufijo personal antiguo o identificador comercial estable.
let serviciosPublicados: { ids: Set<string>; hasta: number } | null = null;
async function esServicioPublicado(id: string): Promise<boolean> {
  if (!serviciosPublicados || serviciosPublicados.hasta < Date.now()) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    try {
      if (!url || !llave) throw new Error("sin supabase");
      const respuesta = await withPromiseTimeout(
        fetch(`${url}/rest/v1/categories?select=id`, { headers: { apikey: llave, Authorization: `Bearer ${llave}` } }),
        1500,
        "catálogo de servicios: tiempo agotado",
      );
      if (!respuesta.ok) throw new Error(`catálogo ${respuesta.status}`);
      const filas = await respuesta.json() as Array<{ id: string }>;
      // Un catálogo VACÍO no es «no hay servicios»: es que la base no dejó
      // leerlo (1-oct-2026: la seguridad por filas de producción devolvía cero
      // filas y todo /profesionales/<servicio> abría «Perfil no encontrado»).
      // Se trata como una falla: decide la forma y se reintenta en la próxima.
      if (!Array.isArray(filas) || filas.length === 0) throw new Error("catálogo vacío");
      serviciosPublicados = { ids: new Set(filas.map((f) => f.id)), hasta: Date.now() + 5 * 60_000 };
    } catch {
      return !/-(?:[a-z0-9]{8}|[a-f0-9]{10}|[a-f0-9]{32})$/.test(categorySlug(id));
    }
  }
  return serviciosPublicados.ids.has(id) || CATALOGO_DEL_CODIGO.has(id);
}

// Lo que el código ya conoce como servicio nunca se toma por un perfil, aunque
// falte en la tabla: en producción hay servicios creados desde el panel que no
// están en las migraciones (electromecánica, energía solar…) y una base armada
// solo con migraciones —la del CI— no los tenía.
const CATALOGO_DEL_CODIGO = new Set(ALL_CATEGORIES.map((c) => c.id));


// Ronda 7B: una dirección con /es explícito es una elección de idioma. Saltaba
// a la raíz y, con la cookie de inglés de la visita, de ahí a /en: el /es de la
// URL perdía. La navegación de verdad (no una precarga) deja la cookie en
// español en ese mismo salto, y el salto no se guarda en caché para que la
// elección se vuelva a leer cada vez.
function idiomaExplicitoEs(request: NextRequest, response: NextResponse) {
  const destino = request.headers.get("sec-fetch-dest");
  const esPrecarga = (destino !== null && destino !== "document") || (request.headers.get("accept") ?? "").includes("text/x-component");
  response.headers.set("Cache-Control", "no-store");
  if (!esPrecarga && request.cookies.get("NEXT_LOCALE")?.value === "en") response.cookies.set("NEXT_LOCALE", "es", { path: "/", sameSite: "lax" });
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Modo mantenimiento (src/lib/maintenance.ts): solo con MAINTENANCE=1; sin la variable no cambia nada.
  if (process.env.MAINTENANCE === "1") {
    const mantenimiento = maintenanceResponse(request);
    if (mantenimiento) return mantenimiento;
  }
  // Overwrite any client-supplied value before locale/profile rewrites.
  request.headers.set("x-ccr-app-path", pathname + request.nextUrl.search);
  request.headers.set("x-ccr-app-host", request.nextUrl.hostname);
  // Final verification 2026-11-14: the company-workspace headers are server-only on every path
  // (pages, RSC and every API), not just /api/pro; routes also require the gate's signature.
  for (const name of Object.values(PRO_WS_HEADERS)) request.headers.delete(name);

  // A user-tapped cross-host Universal Link reaches the server only when iOS
  // did not hand it to the app. Keep this ahead of locale/auth/catalogue work.
  const storeFallback = request.method === "GET" || request.method === "HEAD"
    ? iosAppStoreFallback(request.nextUrl, request.headers.get("user-agent") ?? "") : null;
  if (storeFallback && request.cookies.get("ccr_platform")?.value !== "native") {
    const response = NextResponse.redirect(storeFallback, 307);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Vary", "User-Agent");
    response.headers.set("X-Robots-Tag", "noindex");
    return conCabecerasDeSeguridad(response);
  }

  // The QR endpoint has no locale or profile slug: let its route handler
  // choose the store before any session/onboarding or vanity routing.
  if (pathname === "/descargar" || pathname === "/abrir-app") return conCabecerasDeSeguridad(NextResponse.next());

  // Launch flag PRO_ENABLED (src/lib/pro/enabled.ts, server-only, OFF by default in production): with Pro off every
  // Pro-only page and /api/pro/* answers 404 here, before any session, workspace or locale rule. The page variant is
  // rewritten to a path with no route so the visitor gets the normal «not found» page in their language.
  if (!PRO_ENABLED && isProOnlyPath(sinPrefijoDeIdioma(pathname))) {
    if (pathname.startsWith("/api/")) return conCabecerasDeSeguridad(NextResponse.json({ error: "No disponible" }, { status: 404, headers: { "Cache-Control": "no-store" } }));
    return conCabecerasDeSeguridad(reescribirConIdioma(request, new URL(`/${idiomaDeRuta(pathname)}/pro-no-disponible`, request.url)));
  }
  // Pro «admins only» (PRO_ACCESS=admins, src/lib/pro/enabled.ts; the production default): every Pro-only page and
  // /api/pro/* answers the same 404 as Pro off unless the session is a verified admin (src/lib/pro/admin-gate.ts). Signed
  // out visitors get it too, before any login redirect. Only signed webhooks and the e-mail unsubscribe stay reachable.
  // Off by default: what the three checks below and the route ask about the account, in one question (src/lib/pro/request-gate.ts). Not for a request that is refused before them.
  const gate = !PRO_ENABLED || isProAdminGateExempt(pathname) || isUnsafeLocalProductionWrite(request)
    || (PRO_DEMO_ENABLED && isDemoBlockedWrite(request.method, pathname) && isDemoSession(request.cookies.getAll())) ? null : await askProGate(request, PRO_ADMINS_ONLY);
  const facts = gate === "lost" ? null : gate;
  if (PRO_ADMINS_ONLY && isProOnlyPath(sinPrefijoDeIdioma(pathname)) && !isProAdminGateExempt(sinPrefijoDeIdioma(pathname)) && !(await isVerifiedAdminRequest(request, facts))) {
    if (pathname.startsWith("/api/")) return conCabecerasDeSeguridad(NextResponse.json({ error: "No disponible" }, { status: 404, headers: { "Cache-Control": "no-store" } }));
    return conCabecerasDeSeguridad(reescribirConIdioma(request, new URL(`/${idiomaDeRuta(pathname)}/pro-no-disponible`, request.url)));
  }

  // The old query form of a Pro job (/dashboard/pro?tab=pro_agenda&cita=<id>[&vistaTrabajo=<section>], still used by
  // notifications, e-mails and bookmarks) answers a real 307 here. The page's own redirect() runs after
  // dashboard/pro/loading.tsx has already streamed a 200, so the browser painted the Pro shell and then
  // replaced the whole document (a surprise second load ~1 s later, losing anything done in between).
  if (PRO_ENABLED && /^(?:\/en)?\/dashboard\/pro\/?$/.test(pathname)) {
    const job = proJobRoutePath(idiomaDeRuta(pathname), request.nextUrl.searchParams);
    if (job) return conCabecerasDeSeguridad(NextResponse.redirect(new URL(job, request.url), 307));
    // ContrataCR Pro is part of Mi panel (owner 2026-12-12): /dashboard/pro renders Mi panel. Its old addresses keep
    // their section: no tab was the Pro home (now the business groups), and tab=quotes was the Pro quotes, a tab of
    // its own in Mi panel (there «Cotizaciones» is the classic section).
    const tab = request.nextUrl.searchParams.get("tab");
    if (!tab || tab === "quotes") {
      const target = request.nextUrl.clone();
      target.searchParams.set("tab", tab ? "pro_estimates" : "pro_tools");
      return conCabecerasDeSeguridad(NextResponse.redirect(target, 307));
    }
    // «Mi negocio» is a panel of its own (owner 2026-12-29): a section of Mi panel asked for here opens in Mi panel. It never comes
    // back: Mi panel only sends the business sections here, and those are the ones this rule leaves alone.
    if (!isBusinessTab(tab)) {
      const target = request.nextUrl.clone();
      target.pathname = pathname.replace(/\/pro\/?$/, "/profesional");
      return conCabecerasDeSeguridad(NextResponse.redirect(target, 307));
    }
  }
  // Same for the job route itself: /trabajo/<id>/summary and /trabajo/<id>[/<section>]?vistaTrabajo=<section>.
  if (PRO_ENABLED) {
    const route = /^(?:\/en)?\/dashboard\/pro\/trabajo\/([^/]+)(?:\/([^/]+))?\/?$/.exec(pathname);
    const job = route ? proJobCanonicalPath(idiomaDeRuta(pathname), route[1], route[2], request.nextUrl.searchParams) : null;
    if (job) return conCabecerasDeSeguridad(NextResponse.redirect(new URL(job, request.url), 307));
  }

  if (pathname.startsWith("/api/")) {
    if (isUnsafeLocalProductionWrite(request)) return unsafeLocalProductionWriteResponse();
    // Public Pro demo (test only, src/lib/pro/demo.ts): the shared demo session cannot send anything out or change the account.
    if (PRO_DEMO_ENABLED && isDemoBlockedWrite(request.method, pathname) && isDemoSession(request.cookies.getAll()))
      return conCabecerasDeSeguridad(NextResponse.json({ error: "Esta es una demostración: puede recorrer todo, pero los cambios no se guardan. Cree su cuenta gratis para usarlo con sus datos.", code: "pro_demo_blocked" }, { status: 403, headers: { "Cache-Control": "no-store" } }));
    const mfaResponse = await enforceApiMfa(request, facts);
    // Round 7C: company team roles. One gate for every /api/pro request (role → capability →
    // SQL helper); it also strips forged workspace headers. API requests forward the
    // (cleaned) request headers so the route sees only what the gate set.
    const teamResponse = mfaResponse ? null : await proWorkspaceGate(request, gate);
    // With the switch on: where the business in which this account works is (docs/infra/negocio-en-objetos.md, section 5). Off, it is not even loaded.
    const roleResponse = teamResponse ?? (!mfaResponse && coreOn() && proName(pathname).startsWith("/api/pro/") ? await (await import("@/lib/pro/core/place-gate")).placeGate(request, facts?.sub ?? null) : null);
    if (facts && !mfaResponse && !roleResponse) await carryProKnown(request, facts);
    // Fix 13: newer print routes get their nonce and strict policy from here (see src/lib/pro/print-csp.ts);
    // a client-supplied nonce header is always dropped.
    request.headers.delete(PRINT_NONCE_HEADER);
    const printRoute = MIDDLEWARE_PRINT_ROUTES.test(pathname), printNonceValue = printRoute ? newPrintNonce() : "";
    if (printRoute) request.headers.set(PRINT_NONCE_HEADER, printNonceValue);
    // Every API request forwards the cleaned headers (a bare next() would pass the client's copies).
    const forward = NextResponse.next({ request: { headers: request.headers } });
    if (printRoute && !mfaResponse && !roleResponse) {
      forward.headers.set("Content-Security-Policy", printContentPolicy(printNonceValue));
      forward.headers.set("Referrer-Policy", "no-referrer");
    }
    // Private print/file routes own their stricter per-response content policy (Fix 13: every *-print route).
    // MFA errors still receive the ordinary API defaults.
    return conCabecerasDeSeguridad(mfaResponse ?? roleResponse ?? forward, !mfaResponse && !roleResponse && /^\/api\/pro\/(?:invoice-print|payment-receipt-print|quote-print|work-changes-print|selections-print|allowances-print|contract-print|payment-plan-print|purchase-order-print|client-statement-print|work-files|team-task-discussion|company-files|daily-log-files)\/?$/.test(pathname));
  }

  // www.contratacr.com NO SE REDIRIGE (probado y deshecho el 1-oct-2026).
  // Quien agregó la app web a la pantalla de inicio desde www la tiene atada a
  // ese dominio: con www → contratacr.com, iOS la ve salir de su sitio y le pone
  // la barra de Safari arriba y abajo. No hay forma de distinguir desde aquí a
  // quien la abre desde el ícono. Para Google basta la canónica, que en todas
  // las páginas apunta a contratacr.com.

  // UNA REESCRITURA INTERNA YA PROCESADA PASA TAL CUAL. Con `next start` (el
  // servidor del CI) el middleware vuelve a correr sobre la dirección a la que
  // él mismo reescribió (/ → /es/…): las reglas de idioma la veían como una
  // visita con /es y la devolvían a /, en bucle —toda página en español
  // respondía 307/308 a sí misma y la regresión no podía ni arrancar desde el
  // 28-sep—. En Cloudflare no se vuelve a correr, por eso el sitio andaba. La
  // reescritura trae el idioma en X-NEXT-INTL-LOCALE y la ruta interna con su
  // prefijo; una visita real a /es/… no trae ese encabezado.
  if (request.headers.has("x-next-intl-locale") && /^\/(?:es|en)(?=\/|$)/.test(pathname)) {
    return conCabecerasDeSeguridad(NextResponse.next());
  }

  // El español vive en la raíz. Toda dirección con /es delante —años de enlaces
  // compartidos, sitemap viejo, avisos guardados— salta con 308 PERMANENTE a la
  // misma sin prefijo, con su consulta intacta, para que Google traslade lo
  // ganado en vez de tratarlas como dos páginas. Va antes de cualquier otra
  // regla: así ninguna reconstruye una dirección con /es.
  // LAS IMÁGENES PARA COMPARTIR NO SALTAN (4-oct-2026): /es/opengraph-image
  // saltaba a /opengraph-image, que sin idioma se lee como el perfil de un
  // profesional llamado «opengraph-image» y devolvía una página, no la imagen.
  // Facebook y WhatsApp quedaban sin vista previa en la portada, la búsqueda y
  // cada página que usa la imagen general. La imagen se sirve donde está.
  // En inglés, las de /en/buscar/… y /en/categorias/… (24-dic-2026): esas rutas saltan a /profesionales y /servicios, su imagen no.
  if (/\/opengraph-image\/?$/i.test(pathname) && /^\/(?:es\/|en\/(?:buscar|categorias)\/)/i.test(pathname)) {
    return conCabecerasDeSeguridad(NextResponse.next());
  }
  // La imagen general SIN idioma (6-oct-2026): nueve páginas con metadatos
  // propios (términos, privacidad, verificación, cotizar…) declaraban
  // /opengraph-image a secas, que se leía como el perfil de un profesional
  // llamado así y devolvía una página: Facebook y WhatsApp no mostraban nada.
  // Se sirve la imagen en español, que es la misma.
  if (/^\/opengraph-image\/?$/i.test(pathname)) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/es/opengraph-image";
    return conCabecerasDeSeguridad(reescribirConIdioma(request, destino));
  }
  const conEs = /^\/es(?=\/|$)/i.exec(pathname);
  if (conEs) {
    const destino = request.nextUrl.clone();
    // Y de paso el nombre viejo de la sección, para que sea UN salto.
    destino.pathname = (pathname.slice(3) || "/").replace(/^\/ofertas(?=\/|$)/i, "/promociones").replace(/^\/proyectos(?=\/|$)/i, "/solicitudes").replace(/^\/publicar-proyecto(?=\/|$)/i, "/publicar-solicitud").replace(/^\/promociones\/mis-ofertas(?=\/|$)/i, "/promociones/mis-promociones").replace(/^\/buscar(?=\/|$)/i, RAIZ_DE_BUSQUEDA);
    // /es/buscar?categoria=…: la búsqueda con parámetros va directo a la bonita.
    if (/^\/profesionales\/?$/.test(destino.pathname) && (destino.searchParams.has("categoria") || destino.searchParams.has("provincia"))) {
      return idiomaExplicitoEs(request, NextResponse.redirect(new URL(rutaDeBusqueda(destino.searchParams), request.url), 308));
    }
    return idiomaExplicitoEs(request, NextResponse.redirect(destino, 308));
  }
  // La sección del panel admin también se llamaba «ofertas».
  const adminViejo = /^(?:\/en)?\/admin\/ofertas\/?$/i.exec(pathname);
  if (adminViejo) {
    const destino = request.nextUrl.clone();
    destino.pathname = pathname.replace(/ofertas\/?$/i, "promociones");
    return NextResponse.redirect(destino, 308);
  }

  // Un enlace compartido sin prefijo siempre es español: ni el idioma del
  // rastreador ni las cookies deben cambiar su tarjeta o su caché. El inglés
  // sigue disponible en las rutas explícitas /en/….
  const VANITY: Record<string, string> = {
    "/ig": "/?utm_source=instagram&utm_medium=organic&utm_campaign=bio",
    "/tt": "/?utm_source=tiktok&utm_medium=organic&utm_campaign=bio",
    "/fb": "/?utm_source=facebook&utm_medium=organic&utm_campaign=bio",
    "/wa": "/?utm_source=whatsapp&utm_medium=referral&utm_campaign=bio",
    // Professional recruiting by hand (WhatsApp outreach) — lands on the signup.
    "/pro": "/registro/profesional?utm_source=whatsapp&utm_medium=outreach&utm_campaign=pro-invitacion",
  };
  if (VANITY[pathname]) {
    return NextResponse.redirect(new URL(VANITY[pathname], request.url), 307);
  }

  // Enlaces cortos de una ficha: contratacr.com/o/b1baacf7 (oferta),
  // /e/… (empleo) y /c/… (cotización). Se REESCRIBEN, no se redirigen: la
  // dirección se queda corta en la barra, que es de lo que se trata. La forma
  // larga de siempre sigue abriendo lo mismo.
  const FICHAS: Record<string, string> = { o: "promociones", e: "empleos", c: "cotizacion", p: "solicitudes" };
  const fichaCorta = /^\/([oecp])\/([a-z0-9][a-z0-9-]{3,80})$/i.exec(pathname);
  if (fichaCorta) {
    const locale = "es";
    const destino = new URL(`/${locale}/${FICHAS[fichaCorta[1].toLowerCase()]}/${fichaCorta[2].toLowerCase()}`, request.url);
    destino.search = request.nextUrl.search;
    return reescribirConIdioma(request, destino);
  }

  // Enlace público de cada profesional: contratacr.com/nombre-apellido (y la
  // forma con @ que se compartió antes). Solo entra aquí lo que no es una
  // sección del sitio (RUTAS_DEL_SITIO, verificada en CI).
  if (process.env.NODE_ENV === "development" && pathname === "/pro-preview") {
    return reescribirConIdioma(request, new URL("/es/pro-preview", request.url));
  }

  const perfilCorto = /^\/(?:(en)\/)?@?([a-z0-9][a-z0-9-]{2,80})$/.exec(pathname.toLowerCase());
  if (perfilCorto && !RUTAS_DEL_SITIO.has(perfilCorto[2])) {
    const locale = perfilCorto[1] || "es";
    // SE REESCRIBE, NO SE REDIRIGE (4-oct-2026): la ficha se sirve en la misma
    // dirección corta, así lo que se copia de la barra es contratacr.com/nombre,
    // igual que «Copiar enlace».
    const destino = new URL(`/${locale}/profesionales/${perfilCorto[2]}`, request.url);
    destino.search = request.nextUrl.search;
    return reescribirConIdioma(request, destino);
  }
  // Y su CV: contratacr.com/nombre-apellido/cv (15-nov-2026).
  const cvCorto = /^\/(?:(en)\/)?@?([a-z0-9][a-z0-9-]{2,80})\/cv\/?$/.exec(pathname.toLowerCase());
  if (cvCorto && !RUTAS_DEL_SITIO.has(cvCorto[2])) {
    const destino = new URL(`/${cvCorto[1] || "es"}/profesionales/${cvCorto[2]}/cv`, request.url);
    destino.search = request.nextUrl.search;
    return reescribirConIdioma(request, destino);
  }

  // Direcciones que se renombraron. Los `redirect()` que vivían en la propia
  // página NUNCA redirigieron de verdad: `/es/categorias` y `/es/contacto`
  // devolvían 200 con el título de la portada y sin canonical, en producción
  // incluida. En este app —middleware de next-intl + OpenNext— el redirect de
  // un componente no llega a la respuesta; el del middleware sí. Los archivos
  // de página se dejan como respaldo para la navegación interna.
  const RENOMBRADAS: Record<string, string> = {
    // Services first (owner 2026-12-02): the catalogue page is /servicios with the directory on or off.
    "/categorias": "/servicios",
    "/contacto": "/soporte",
    // Dos direcciones con nombre de otra época. La página se llama «¿Qué es la
    // verificación de identidad?» y el enlace del pie «Mejorar mi perfil»; las
    // rutas decían «proveedores autorizados» y «atraer clientes».
    "/proveedores-autorizados": "/verificacion-de-identidad",
    "/atraer-clientes": "/mejorar-mi-perfil",
  };
  // /ofertas → /promociones, con todo lo que cuelga: la ficha, publicar y
  // «mis ofertas» → «mis promociones». La sección se llama Promociones en
  // TODA la pantalla desde hace tiempo; solo la dirección conservaba el nombre
  // viejo. Es 308 permanente: hay 20 direcciones en el sitemap y enlaces
  // compartidos por WhatsApp, y Google tiene que trasladar lo ganado, no
  // tratarlas como dos páginas. Va antes del perfil corto y del prefijo de
  // idioma, así que `/ofertas` a secas también llega bien.
  const promociones = /^(?:\/(es|en))?\/ofertas(\/.*)?$/i.exec(pathname);
  if (promociones) {
    const idioma = promociones[1] ?? (request.cookies.get("NEXT_LOCALE")?.value === "en" ? "en" : "es");
    const cola = (promociones[2] ?? "").replace(/^\/mis-ofertas(?=\/|$)/i, "/mis-promociones");
    const destino = new URL(rutaConIdioma(idioma, `/promociones${cola}`), request.url);
    destino.search = request.nextUrl.search;
    return NextResponse.redirect(destino, 308);
  }

  // /lugar/<slug>[/menu|/reclamar] → /negocios/<slug>… (2026-11-27, owner: «son
  // negocios»). 308 permanente con los parámetros; el navegador conserva el #.
  // Solo con el directorio encendido: apagado, /lugar y /negocios siguen en 404.
  const fichaVieja = DIR_ENABLED ? /^(?:\/(es|en))?\/lugar(\/.+)$/i.exec(pathname) : null;
  if (fichaVieja) {
    const destino = new URL(rutaConIdioma(fichaVieja[1]?.toLowerCase(), `/negocios${fichaVieja[2]}`), request.url);
    destino.search = request.nextUrl.search;
    return NextResponse.redirect(destino, 308);
  }

  // /proyectos → /solicitudes y /publicar-proyecto → /publicar-solicitud
  // (16-nov-2026): la sección se llama Solicitudes. 308 permanente por lo mismo
  // que /ofertas: enlaces compartidos, correos y avisos guardados con la
  // dirección vieja, y Google.
  const solicitudes = /^(?:\/(es|en))?\/(proyectos|publicar-proyecto)(\/.*)?$/i.exec(pathname);
  if (solicitudes) {
    const idioma = solicitudes[1] ?? (request.cookies.get("NEXT_LOCALE")?.value === "en" ? "en" : "es");
    const raiz = solicitudes[2].toLowerCase() === "proyectos" ? "/solicitudes" : "/publicar-solicitud";
    const destino = new URL(rutaConIdioma(idioma, `${raiz}${solicitudes[3] ?? ""}`), request.url);
    destino.search = request.nextUrl.search;
    return NextResponse.redirect(destino, 308);
  }

  // /zona/<provincia>[?canton=] existed for one day (2026-12-21/22): «Ver todo en San José» is the ordinary search.
  const zona = /^(?:\/(es|en))?\/zona\/([a-z-]+)\/?$/i.exec(pathname);
  if (zona) {
    const canton = request.nextUrl.searchParams.get("canton") ?? undefined;
    const destino = rutaDeBusqueda({ provincia: zona[2].toLowerCase(), canton });
    return NextResponse.redirect(new URL(rutaConIdioma(zona[1]?.toLowerCase(), destino), request.url), 308);
  }

  const renombrada = /^(?:\/(en))?(\/[a-z-]+)\/?$/i.exec(pathname);
  if (renombrada && RENOMBRADAS[renombrada[2].toLowerCase()]) {
    const destino = new URL(rutaConIdioma(renombrada[1], RENOMBRADAS[renombrada[2].toLowerCase()]), request.url);
    destino.search = request.nextUrl.search;
    return NextResponse.redirect(destino, 308);
  }

  // Las páginas de oficio + provincia se nombraban con el código de dos letras
  // (`/servicios/electricidad/sj`). Son las direcciones con más intención de
  // compra del sitio —alguien que busca «electricista en San José» ya sabe lo
  // que quiere— y no decían el lugar: ni Google las lee, ni se entienden al
  // compartirlas. Ahora la canónica es `/san-jose` y el código viejo trae aquí
  // con un 308 permanente, para que Google traslade a la nueva lo que la vieja
  // hubiera ganado en vez de tratarlas como dos páginas distintas.
  //
  // Va en el middleware y no en la página por dos razones: la página se genera
  // estáticamente, así que un redirect en el componente no se ejecuta; y en
  // OpenNext/Cloudflare el middleware corre primero y se traga lo que devuelva
  // la página (ver el comentario de `next.config`).
  //
  // La misma regla arregla las DOS mitades de la dirección de un oficio, y en
  // un solo salto: el servicio con guiones en vez de guion bajo (Google separa
  // palabras por guion; el guion bajo las pega, así que leía
  // «aireacondicionado») y la provincia por su nombre en vez de su código. En
  // dos reglas encadenadas habría dos 308 seguidos para la misma dirección.
  // LA BÚSQUEDA DE PROFESIONALES VIVE EN /profesionales (ver lib/buscar-url.ts
  // para cómo se distingue de un perfil). Tres pasos, cada uno de un salto:
  //  1. /buscar/… (la dirección hasta el 29-sep-2026) → 308 a /profesionales/…
  //  2. la forma con parámetros (?categoria=…&provincia=al) → 308 a la bonita
  //  3. la bonita se REESCRIBE por dentro a /[locale]/buscar con parámetros,
  //     que es la página que busca. La reescritura no vuelve a pasar por aquí.
  // /dashboard sin más no tiene página (daba 404 con sesión): es Mi panel. Sin sesión, Mi panel manda al login.
  const panelSolo = /^(?:\/(en|es))?\/dashboard\/?$/.exec(pathname);
  if (panelSolo) {
    return NextResponse.redirect(new URL(rutaConIdioma(panelSolo[1] === "en" ? "en" : undefined, `/dashboard/profesional${request.nextUrl.search}`), request.url), 307);
  }
  const conFiltrosEnParametros = request.nextUrl.searchParams.has("categoria") || request.nextUrl.searchParams.has("provincia");
  const buscarViejo = /^(?:\/(en))?\/buscar(\/[^?#]*)?$/.exec(pathname);
  if (buscarViejo) {
    const cola = (buscarViejo[2] ?? "").replace(/\/$/, "");
    const destino = !cola && conFiltrosEnParametros
      ? rutaDeBusqueda(request.nextUrl.searchParams)
      : `${RAIZ_DE_BUSQUEDA}${cola}${request.nextUrl.search}`;
    return NextResponse.redirect(new URL(rutaConIdioma(buscarViejo[1], destino), request.url), 308);
  }
  const busqueda = /^(?:\/(en))?\/profesionales(?:\/([^/?#]+))?(?:\/([^/?#]+))?(?:\/([^/?#]+))?\/?$/.exec(pathname);
  if (busqueda) {
    // EL IDIOMA ELEGIDO MANDA, como en el resto del sitio. Esto armaba la
    // búsqueda en español siempre que la dirección no trajera /en (ya pasaba
    // con /buscar): con la app en inglés salía «3 profesionales en Santa
    // Bárbara». Una página pedida sin /en por quien eligió inglés salta a /en;
    // las cargas internas del router se arman en su idioma sin saltar.
    // Lanzamiento (2026-11-17): EL IDIOMA DE LA URL MANDA. Sin /en = español,
    // aunque la cookie diga inglés (ver el bloque «Sin prefijo = español» abajo).
    const idioma = busqueda[1] ?? "es";
    const [, , primero, segundo] = busqueda;
    // A duplicate service id (taxonomy 2026-12-09, service-id-aliases.ts): 308 to the live id's address in one hop, with
    // the same provincia/cantón and parameters. Hidden duplicates would otherwise read as a profile slug and 404.
    if (primero && primero.toLowerCase() !== SIN_SERVICIO) {
      const id = idDesdeDireccion(primero.toLowerCase());
      const vivo = canonicalServiceId(id);
      if (vivo !== id) {
        const destino = request.nextUrl.clone();
        destino.pathname = pathname.replace(/\/profesionales\/[^/?#]+/, `/profesionales/${categorySlug(vivo)}`);
        return NextResponse.redirect(destino, 308);
      }
      // The trade instead of the service (/profesionales/electricista/alajuela, 2026-12-23): it said «no hay
      // profesionales» while the search box takes the same word to Electricidad. Same address with the real service.
      // Only when it is not a service itself and what follows, if anything, is a province: a profile is never touched.
      const oficioDicho = (!segundo || esProvinciaDeRuta(segundo)) && !CATALOGO_DEL_CODIGO.has(id) ? servicioDeUnaPalabra(id) : null;
      if (oficioDicho && !(await esServicioPublicado(id)) && (await esServicioPublicado(oficioDicho))) {
        const destino = request.nextUrl.clone();
        destino.pathname = pathname.replace(/\/profesionales\/[^/?#]+/, `/profesionales/${categorySlug(oficioDicho)}`);
        return NextResponse.redirect(destino, 308);
      }
    }
    if (!primero && conFiltrosEnParametros) {
      const bonita = rutaDeBusqueda(request.nextUrl.searchParams);
      if (bonita.split("?")[0] !== RAIZ_DE_BUSQUEDA) return NextResponse.redirect(new URL(rutaConIdioma(busqueda[1], bonita), request.url), 308);
    }
    const esBusqueda = !primero
      || primero.toLowerCase() === SIN_SERVICIO
      // Also with a place: /profesionales/<anything>/san-jose listed every business of San José under that name (2026-12-27).
      || ((!segundo || esProvinciaDeRuta(segundo)) && await esServicioPublicado(idDesdeDireccion(primero.toLowerCase())));
    if (esBusqueda) {
      const destino = new URL(`/${idioma}/buscar`, request.url);
      destino.search = request.nextUrl.search;
      // Ya se sabe que es búsqueda: el servicio del primer tramo está confirmado.
      for (const [clave, valor] of Object.entries(filtrosDeRuta(pathname, () => true) ?? {})) if (valor) destino.searchParams.set(clave, valor);
      return reescribirConIdioma(request, destino);
    }
  }

  // LAS PÁGINAS POR SERVICIO SE BORRARON (3-oct-2026, decisión de Isaac): la
  // búsqueda de /profesionales ya hace eso mejor (mapa, filtros, contacto). Lo
  // que Google o un anuncio tenga guardado —/servicios/<servicio>[/<provincia>
  // [/<cantón>]]— salta con un 308 a esa misma búsqueda, sin enlaces rotos.
  const oficio = /^(?:\/(en))?\/servicios\/([a-z0-9_-]+)(?:\/([a-z-]{2,}))?(?:\/([a-z0-9-]+))?\/?$/i.exec(pathname);
  if (oficio) {
    const destino = new URL(rutaConIdioma(oficio[1], rutaDeBusqueda({
      categoria: idDesdeDireccion(oficio[2].toLowerCase()),
      provincia: oficio[3]?.toLowerCase(),
      canton: oficio[4]?.toLowerCase(),
    })), request.url);
    for (const [clave, valor] of request.nextUrl.searchParams) destino.searchParams.set(clave, valor);
    return NextResponse.redirect(destino, 308);
  }

  // Sin prefijo = español, siempre (ni la cookie ni el Accept-Language lo
  // cambian: un rastreador que dice preferir inglés recibe la página española,
  // que es la canónica).
  // Una PRECARGA no es una lectura: el selector de idioma precarga /en/… para
  // que el cambio sea instantáneo, y el navegador precarga cada enlace del
  // menú. Si esas peticiones contaran como «está leyendo en inglés», la cookie
  // quedaba en inglés después de precargar /en y desde ahí TODO enlace español
  // saltaba a inglés (pasó en producción el 28-sep-2026). Solo la navegación
  // de verdad —el documento— escribe la cookie.
  // Next le quita al middleware la cabecera RSC y el `_rsc`, así que la señal
  // es la del navegador: una navegación pide un documento; una precarga o una
  // carga de datos del router piden «text/x-component» o un destino vacío.
  const destino = request.headers.get("sec-fetch-dest");
  const esPrecarga = (destino !== null && destino !== "document")
    || (request.headers.get("accept") ?? "").includes("text/x-component");
  // Lanzamiento (2026-11-17): EL IDIOMA DE LA URL MANDA. Una dirección sin /en
  // es española aunque la visita venga del inglés: antes la cookie de la visita
  // la mandaba a /en/… con un 307 y /dashboard/pro o /trabajo/<id>/bids salían
  // en inglés. Los enlaces del app ya llevan su prefijo (Link de next-intl) y el
  // selector de idioma navega a la dirección del otro idioma, así que la cookie
  // ya no decide qué idioma se ve; solo se actualiza abajo con el de la URL.
  const locale = idiomaDeRuta(pathname);

  // Sin el prefijo de idioma, para comparar con las listas de rutas
  const withoutLocale = sinPrefijoDeIdioma(pathname);

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => withoutLocale === p || withoutLocale.startsWith(p + "/")
  );
  const isPublic = PUBLIC_PREFIXES.some(
    (p) => withoutLocale === p || withoutLocale.startsWith(p + "/")
  );
  const needsAuthGate = isProtected && !isPublic;

  // Base response carries i18n rewrites/headers; we attach any cookie changes.
  // El idioma que se está leyendo viaja como cabecera de la PETICIÓN para que
  // el armazón raíz —que está por encima de `[locale]` y no recibe params—
  // pueda escribir `<html lang>` bien desde el servidor. Antes el HTML siempre
  // decía español y un efecto lo corregía después de hidratar: un buscador que
  // lee /en recibía la página marcada como española.
  request.headers.set("x-ccr-locale", locale);
  const response = conCabecerasDeSeguridad(handleI18n(request));
  // La cookie recuerda el idioma que se está LEYENDO, no solo el que se eligió
  // con el botón. Sin esto, quien llega en inglés por un enlace y luego abre
  // una dirección explícita en inglés perdía su preferencia al navegar.
  // Los enlaces públicos cortos conservan el español independientemente de ella. Solo se escribe cuando cambia, para no ponerle
  // Set-Cookie a cada respuesta y romper la caché de las páginas públicas.
  //
  // ES COOKIE DE SESIÓN, sin fecha de vencimiento: el inglés dura lo que dura
  // la visita —dentro de ella todo sigue en inglés— y al cerrar la app o el
  // navegador se borra, así que la próxima vez vuelve a abrir en español, que
  // es el idioma del país. Antes duraba un año y quien probaba el inglés una
  // vez se quedaba en inglés para siempre.
  if (!esPrecarga && request.cookies.get("NEXT_LOCALE")?.value !== locale) {
    response.cookies.set("NEXT_LOCALE", locale, {
      path: "/",
      sameSite: "lax",
    });
  }

  // Anonymous visitors (incognito or simply logged out) have NO Supabase cookie
  // — skip all auth work (same fast path as before). Protected routes still go
  // to login.
  const hasAuthCookie = hayCookieDeSesion(request.cookies.getAll());

  if (!hasAuthCookie) {
    if (needsAuthGate) return redirectToLogin(locale, request, response);
    return response;
  }

  // «Mi negocio» written by hand in Mi panel (?tab=pro_tools, pro_clients…) by an account that may not open it: its normal Mi
  // panel. Decided here so the section's name is never painted and the old address leaves no history entry. A signed-out
  // visitor already went to sign in above, with the address kept: a business link opened by an administrator still works.
  const panelNormal = !PRO_ENABLED || PRO_ADMINS_ONLY ? panelWithoutBusiness(pathname, request.nextUrl.searchParams) : null;
  if (panelNormal) {
    // The administrator goes to the section in its own panel; with PRO_ACCESS=all Mi panel does it once it knows the access.
    const negocio = PRO_ENABLED && await isVerifiedAdminRequest(request) ? businessAddress(pathname + request.nextUrl.search) : null;
    return redirectKeepingCookies(negocio ?? panelNormal, request, response);
  }

  // A session cookie exists → validate / silently refresh it. If the token is
  // stale/invalid we recover gracefully: clear the bad cookie so the browser is
  // cleanly logged out (instead of crashing SSR with an AuthApiError on every
  // visit — the reason a normal browser failed where incognito worked).
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    // Local visual/mobile checks may run without Supabase env vars. Do not let
    // stale auth cookies crash the whole app before the page can render.
    clearAuthCookies(request, response);
    if (needsAuthGate) {
      return redirectToLogin(locale, request, response);
    }
    return response;
  }

  // SESSION_LOCAL_VERIFY=1 (off by default, docs/infra/salida-de-supabase.md): on a public reading page, a token that is
  // valid beyond doubt and not about to expire needs nothing else here. With the sessions in D1 (docs/infra/sesion-en-d1.md, also off)
  // that is any page but the sensitive ones, for a session that is still open. Everything else, renewals included, goes on below.
  if (await pageSessionIsValid(withoutLocale, request.cookies.getAll(), needsAuthGate)) return response;

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      // Same 5 s bound and breaker as the page clients (outage 2026-11-29); an abort is "could not check", never a sign-out.
      global: { fetch: accountsFetch(boundedSupabaseFetch()) },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  let user = null;
  // "No se pudo comprobar" no es "no hay sesión". Un corte de red o un 5xx de
  // Supabase no debe borrar las cookies: eso deslogueaba de verdad a alguien con
  // sesión válida (y en Mensajes lo mandaba al login). Solo un rechazo definitivo
  // —token inválido/expirado— limpia la sesión.
  let sesionSinComprobar = false;
  // Solo un RECHAZO del servidor de sesiones (401/403: token inválido, refresco
  // vencido, cuenta borrada) autoriza a limpiar las cookies. Antes bastaba con
  // que la comprobación fallara de una forma que la librería no clasificara como
  // "reintentable" —un 5xx, un fetch que no salió, el arranque en frío del worker
  // justo después de publicar— para borrarlas: eso deslogueaba de verdad, y por
  // eso cada publicación sacaba a la gente de la app.
  const rechazoDefinitivo = (error: unknown) => {
    const e = error as { status?: number } | null;
    return typeof e?.status === "number" && (e.status === 401 || e.status === 403);
  };
  try {
    const { data, error } = await withPromiseTimeout(supabase.auth.getUser(), 3_000, "proxy-auth-timeout");
    if (error) sesionSinComprobar = !rechazoDefinitivo(error);
    else user = data.user ?? null;
  } catch (error) {
    // A temporary Supabase/network stall must not leave the previous page behind
    // an endless route loader or erase a potentially valid session. Let the page
    // render; its browser auth guard will reconcile the cookie once connectivity
    // returns. Definite invalid-session responses still follow the cleanup below.
    if (error instanceof PromiseTimeoutError) return response;
    sesionSinComprobar = !rechazoDefinitivo(error);
    user = null;
  }

  // Igual que el timeout: se pinta la página con las cookies intactas y el
  // guardia del navegador reconcilia cuando vuelve la conexión.
  if (sesionSinComprobar) return response;

  if (!user) {
    clearAuthCookies(request, response);
    if (needsAuthGate) return redirectToLogin(locale, request, response);
    return response;
  }

  // A connected identity still needs a completed registration in both sources.
  if (needsAuthGate) {
    let onboardingDone = registrationComplete(user.user_metadata);
    if (onboardingDone) {
      try {
        const { data: profile, error } = await withPromiseTimeout(supabase.rpc("get_my_profile"), 6_000, "registration-profile-timeout");
        if (!error) onboardingDone = registrationComplete(user.user_metadata, profile?.onboarding_completed);
      } catch { /* Preserve a valid session during a temporary database outage. */ }
    }
    if (!onboardingDone) return redirectKeepingCookies(rutaConIdioma(locale, pendingRegistrationPath(user.user_metadata)), request, response);

    // Antes, una cuenta que había EMPEZADO el registro profesional sin
    // terminarlo no podía entrar al panel: cada visita la devolvía al
    // formulario. La bandera se pone al enviar el primer paso, así que alguien
    // que lo intentó y se arrepintió quedaba obligado a completarlo para volver
    // a su propia cuenta. El panel sabe atender a quien no es profesional
    // —es el panel de cliente— y ofrece continuar el registro desde un botón,
    // así que el desvío sobra y encerraba.
  }

  return response;
}

// Expire the Supabase auth cookies on the response so a stale/invalid session
// stops re-triggering errors on every visit. NEVER touch the PKCE
// `…-code-verifier` cookie — clearing it mid-OAuth would make the /auth/callback
// exchange fail (the auth=error a user hit when arriving from a deep-link).
function clearAuthCookies(request: NextRequest, response: NextResponse) {
  for (const c of request.cookies.getAll()) {
    if (isAuthCookie(c.name) && !c.name.includes("code-verifier")) {
      response.cookies.set(c.name, "", { maxAge: 0, path: "/" });
    }
  }
}

// Redirect to login, preserving the original gated destination (path + query) as
// `?redirect=` so login can return the user there — carried through Google OAuth
// (login → ?next= → /auth/callback). Used by both auth-gate branches.
function redirectToLogin(locale: string, request: NextRequest, response: NextResponse) {
  const url = new URL(rutaConIdioma(locale, "/login"), request.url);
  url.searchParams.set("redirect", request.nextUrl.pathname + request.nextUrl.search);
  const redirectRes = NextResponse.redirect(url);
  response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c));
  return redirectRes;
}

// Redirect while preserving any cookie changes already staged on `response`
// (refreshed or cleared session cookies).
function redirectKeepingCookies(path: string, request: NextRequest, response: NextResponse) {
  const redirectRes = NextResponse.redirect(new URL(path, request.url));
  response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c));
  return redirectRes;
}

export const config = {
  // Skip API routes, Next internals, static files, and /auth/* (OAuth callbacks must
  // reach the route handler directly — the i18n proxy would redirect /auth/callback
  // to /es/auth/callback, losing the PKCE code before it can be exchanged).
  matcher: ["/api/:path*", "/((?!_next|_vercel|auth|.*\\..*).*)"],
};

// Las cabeceras de seguridad viven aquí, no solo en next.config: el adaptador
// de Cloudflare (OpenNext) NO aplica `headers()` de next.config, y ni test ni
// producción las estaban mandando (comprobado con curl -I). El middleware
// sí corre en cada respuesta de página y de API, así que este es el único
// lugar donde de verdad llegan al navegador.
const CABECERAS_DE_SEGURIDAD: Record<string, string> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "frame-ancestors 'self'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // `Permissions-Policy` estaba solo en next.config, que en Cloudflare no se
  // aplica: nunca llegaba al navegador. Se apagan las capacidades que el app no
  // usa; la cámara y el micrófono los pide la propia página cuando toca.
  "Permissions-Policy": "geolocation=(self), camera=(self), microphone=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), interest-cohort=()",
  // Aísla la ventana de cualquier pestaña que la abra: sin esto, una página que
  // nos abra por `window.open` conserva una referencia a nuestra ventana.
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  // QA prod 2026-12-21: there was also a `Content-Security-Policy-Report-Only` (the full policy in warning mode) but
  // with no report-uri/report-to and no endpoint to receive reports, so it collected nothing and Safari logged it as an
  // error on every page. Removed; the enforced `Content-Security-Policy` above is unchanged. To bring it back, restore it
  // from git history together with a report endpoint.
};

// 503 de mantenimiento, o el paso con ?ccr_bypass=<secreto>: deja la cookie y redirige a la misma URL sin el
// parámetro (el secreto no queda en el historial ni en el Referer). null = seguir con el middleware normal.
function maintenanceResponse(request: NextRequest): NextResponse | null {
  const decision = decideMaintenance({
    flag: process.env.MAINTENANCE,
    secret: process.env.MAINTENANCE_BYPASS,
    pathname: request.nextUrl.pathname,
    cookie: request.cookies.get(MAINTENANCE_BYPASS_COOKIE)?.value,
    query: request.nextUrl.searchParams.get(MAINTENANCE_BYPASS_COOKIE),
  });
  if (decision === "pass") return null;
  if (decision === "set-cookie") {
    const destino = request.nextUrl.clone();
    destino.searchParams.delete(MAINTENANCE_BYPASS_COOKIE);
    const response = NextResponse.redirect(destino, 307);
    response.cookies.set(MAINTENANCE_BYPASS_COOKIE, process.env.MAINTENANCE_BYPASS ?? "", {
      path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: MAINTENANCE_BYPASS_MAX_AGE,
    });
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  }
  return new NextResponse(MAINTENANCE_HTML, { status: 503, headers: MAINTENANCE_HEADERS });
}

function conCabecerasDeSeguridad<T extends NextResponse>(response: T, routeOwnsContentPolicy = false): T {
  for (const [nombre, valor] of Object.entries(CABECERAS_DE_SEGURIDAD)) {
    if (routeOwnsContentPolicy && (nombre === "Content-Security-Policy" || nombre === "Referrer-Policy")) continue;
    if (!response.headers.has(nombre)) response.headers.set(nombre, valor);
  }
  return response;
}
