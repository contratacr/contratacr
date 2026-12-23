/**
 * Dónde NO va la pestaña del asistente en la web (`components/asistente/lanzador.tsx`).
 *
 * - Entrar, crear la cuenta y verificarla: un paso a la vez, sin nada al lado.
 * - Formularios largos y pagos: la pestaña taparía sus botones y distrae de terminar.
 * - Conversaciones (mensajes, casos de soporte), administración, Pro (tiene su propio asistente) y la pantalla /asistente.
 * - Páginas que se abren con un enlace enviado a un cliente (cotización, reserva, seguimiento) y los sitios de negocios.
 *
 * Lo que depende de lo que hay en pantalla (teclado, chat abierto, mapa a pantalla completa en el teléfono, el botón
 * del asistente de Mi negocio) lo esconde globals.css, `[data-asistente-pestana]`.
 */
const RUTAS_SIN_ASISTENTE = new RegExp(
  "^/(?:" + [
    "asistente", "admin", "pro-preview", "contratacr-pro", "integraciones", "mantenimiento", "servicio-no-disponible",
    "login", "registro", "olvide-contrasena", "reset-password", "onboarding", "completar-perfil", "continuar-perfil",
    "verificacion-de-identidad", "eliminar-cuenta", "baja-correos", "baja-pro", "confirmar-pro",
    "mensajes", "mis-mensajes", "soporte/caso", "dashboard/negocio/(?:mensajes|perfil|menu|lugar|fotos)", "dashboard/pro",
    "dashboard/unirse-proyecto", "dashboard/subcontratista", "dashboard/mi-proyecto",
    "publicar-solicitud", "cotizar", "pagar", "formulario-contacto", "licitacion-proveedor", "orden-proveedor",
    "(?:empleos|promociones)/publicar", "(?:empleos|promociones)/[^/]+/(?:editar|postular)",
    "negocios/[^/]+/reclamar", "(?:inmuebles/i|vehiculos/v)/[^/]+/solicitar",
    "cotizacion", "reserva", "seguimiento", "resena-google", "sitio",
  ].join("|") + ")(?:/|$)",
);

/** Secciones de Mi panel que son un chat o un formulario largo (`?tab=`). */
const SECCIONES_SIN_ASISTENTE = new Set(["chat", "soporte", "profile", "services", "photos", "verificacion", "completion", "cuenta", "quotes", "cv", "carta"]);

/** `ruta` sin prefijo de idioma (la de `usePathname` de next-intl). */
export function llevaPestanaDelAsistente(ruta: string, seccion: string | null = null): boolean {
  if (RUTAS_SIN_ASISTENTE.test(ruta)) return false;
  return !(ruta.startsWith("/dashboard/") && seccion !== null && SECCIONES_SIN_ASISTENTE.has(seccion));
}
