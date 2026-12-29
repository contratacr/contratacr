/**
 * COMPUTADORA: dónde NO va el robot del asistente en la esquina (`components/asistente/lanzador.tsx`). Va en TODAS las páginas,
 * también en el panel, los formularios y las cuentas (dueño 2026-12-24), menos:
 *
 * - /asistente (es el asistente), administración y /dashboard/pro/asistente. Mi negocio usa este mismo robot (dueño 2026-12-29).
 * - Páginas que se abren con un enlace enviado a un cliente (cotización, reserva, seguimiento, pago), los sitios de negocios,
 *   las ventanas de integraciones y los avisos de mantenimiento: no son pantallas donde se use ContrataCR.
 *
 * Lo que depende de lo que hay en pantalla (el campo de un chat en pantallas angostas) lo
 * esconde globals.css, `[data-asistente-boton]`.
 */
const RUTAS_SIN_ASISTENTE = new RegExp(
  "^/(?:" + [
    "asistente", "admin", "pro-preview", "dashboard/pro/asistente", "integraciones", "mantenimiento", "servicio-no-disponible",
    "dashboard/unirse-proyecto", "dashboard/subcontratista", "dashboard/mi-proyecto",
    "pagar", "formulario-contacto", "licitacion-proveedor", "orden-proveedor",
    "cotizacion", "reserva", "seguimiento", "resena-google", "sitio",
  ].join("|") + ")(?:/|$)",
);

/** `ruta` sin prefijo de idioma (la de `usePathname` de next-intl). */
export function llevaBotonDelAsistente(ruta: string): boolean {
  return !RUTAS_SIN_ASISTENTE.test(ruta);
}

/**
 * TELÉFONO: dónde NO va el asistente en la cabecera de la web (`components/asistente/boton-de-cabecera.tsx`), que es angosta.
 *
 * - Entrar, crear la cuenta y verificarla: un paso a la vez, sin nada al lado.
 * - Formularios largos y pagos: distrae de terminar.
 * - Conversaciones (mensajes, casos de soporte), administración y las pantallas del asistente.
 * - Páginas que se abren con un enlace enviado a un cliente (cotización, reserva, seguimiento) y los sitios de negocios.
 */
const TELEFONO_SIN_ASISTENTE = new RegExp(
  "^/(?:" + [
    "asistente", "admin", "pro-preview", "contratacr-pro", "integraciones", "mantenimiento", "servicio-no-disponible",
    "login", "registro", "olvide-contrasena", "reset-password", "onboarding", "completar-perfil", "continuar-perfil",
    "verificacion-de-identidad", "eliminar-cuenta", "baja-correos", "baja-pro", "confirmar-pro",
    "mensajes", "mis-mensajes", "soporte/caso", "dashboard/negocio/(?:mensajes|perfil|menu|lugar|fotos)", "dashboard/pro/asistente",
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
export function cabeceraLlevaAsistente(ruta: string, seccion: string | null = null): boolean {
  if (TELEFONO_SIN_ASISTENTE.test(ruta)) return false;
  return !(ruta.startsWith("/dashboard/") && seccion !== null && SECCIONES_SIN_ASISTENTE.has(seccion));
}
