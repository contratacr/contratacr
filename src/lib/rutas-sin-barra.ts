/**
 * DÓNDE NO VA LA BARRA DE ABAJO EN LA APP.
 *
 * El panel administrativo y dos familias de pantallas viven sin ella:
 *
 * El panel admin tiene su propia navegación en todas sus secciones.
 *
 * 1. Los flujos de PANTALLA COMPLETA (publicar proyecto, empleo, promoción):
 *    sin cabecera del app ni barra, porque el formulario necesita el alto
 *    entero y trae su propia forma de volver.
 *
 * 2. Las pantallas de DETALLE (la ficha de un profesional, un proyecto, una
 *    promoción, un empleo): conservan la cabecera con flecha y título, pero no
 *    la barra. Son pantallas «de adentro», como un producto en Amazon o un
 *    alojamiento en Airbnb: la barra es de la portada, no de la ficha. Además
 *    la ficha ya lleva su propia franja de contactar abajo; franja + barra se
 *    comían 140pt de un teléfono y se disputaban el fondo con la tarjeta de
 *    seguimiento. Para saltar a otra pestaña se vuelve primero, que es lo que
 *    una pantalla con flecha ya pide.
 *
 * Las mismas expresiones (detalle, entrada, login) viven, en literal, en el script de arranque de
 * `src/app/layout.tsx` (corre antes de hidratar, no puede importar); el
 * contrato de `scripts/validate-mobile-native-config.mjs` vigila que las dos
 * no se separen.
 */
import { esRutaDeBusqueda } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";

const RUTA_DE_ADMIN = /^\/(?:(?:es|en)\/)?admin(?:\/|$)/;

const RUTA_DE_PANTALLA_COMPLETA = /(^|\/)(?:publicar-solicitud|cotizar|(?:empleos|promociones)\/publicar)(?:\/|$)/;

// Un solo tramo después de la sección; `publicar`, `mis-empleos` y
// `mis-promociones` son listas o flujos, no fichas, y se quedan con la barra.
const RUTA_DE_DETALLE = /^\/(?:(?:es|en)\/)?(?:profesionales\/[^/]+|solicitudes\/[^/]+|promociones\/(?!publicar\/?$|mis-promociones\/?$)[^/]+|empleos\/(?!publicar\/?$|mis-empleos\/?$)[^/]+)\/?$/;

// 3. EL FLUJO DE ENTRAR (dueño 2026-11-27): crear cuenta, recuperar la
//    contraseña y el código son pasos de una interrupción a pantalla completa,
//    sin barra. Iniciar sesión también, cuando la pidió una sección (`?redirect=`);
//    abierta sola (menú «Ingresar») es una pantalla raíz y conserva la barra.
const RUTA_DE_ENTRADA = /^\/(?:(?:es|en)\/)?(?:registro|olvide-contrasena)(?:\/|$)/;
const RUTA_DE_LOGIN = /^\/(?:(?:es|en)\/)?login\/?$/;

export function sinBarraDeAbajo(pathname: string | null | undefined, search = ""): boolean {
  const ruta = pathname ?? "";
  if (RUTA_DE_ENTRADA.test(ruta) || (RUTA_DE_LOGIN.test(ruta) && /[?&]redirect=/.test(search))) return true;
  // /profesionales/techos tiene la forma de una ficha pero es la búsqueda de
  // ese servicio: esa sí lleva la barra.
  return RUTA_DE_ADMIN.test(ruta) || RUTA_DE_PANTALLA_COMPLETA.test(ruta) || (RUTA_DE_DETALLE.test(ruta) && !esRutaDeBusqueda(ruta, esServicioDelCatalogo));
}

/**
 * WHERE THE BAR SLIDES AWAY WHILE READING (owner 2026-12-27: «hay que investigar dónde más deberíamos de agregarlo»). It was only on
 * the home page, the three boards and the search. Everything that is read by scrolling down (sections, guides, the page of a
 * business, prices, help and legal texts) gives the bar's room to the content; it comes back on a quick move up or at the top.
 * IT STAYS where a person works or moves between things: the panel, messages, the assistant (its box rests on the bar), tools and
 * every form, where a button that comes and goes under the thumb is worse than the 44 px it takes.
 */
const CONSERVA_LA_BARRA = /^\/(?:(?:es|en)\/)?(?:dashboard|mensajes|mis-mensajes|mis-reservas|asistente|herramientas|login|reset-password|onboarding|completar-perfil|continuar-perfil|mejorar-mi-perfil|confirmar-pro|verificacion-de-identidad|eliminar-cuenta|cotizacion|reserva|pagar|seguimiento|orden-proveedor|licitacion-proveedor|formulario-contacto|contacto|soporte|integraciones|baja-correos|baja-pro|yo|sitio|pro-preview)(?:\/|$)|\/(?:editar|postular|solicitar|reclamar)\/?$/;

export function laBarraSeRetira(pathname: string | null | undefined): boolean {
  return !CONSERVA_LA_BARRA.test(pathname || "/");
}
