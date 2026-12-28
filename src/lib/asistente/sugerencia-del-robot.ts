/**
 * COMPUTADORA: lo que el robot de la esquina ofrece según la página, en un globito pequeño (dueño 2026-12-27).
 * Una vez por visita, y si la persona lo cierra, no vuelve en 30 días. Solo donde hay algo útil que ofrecer: nunca en
 * formularios, entrar, mensajes ni paneles.
 */
export type SugerenciaDelRobot = "empleos" | "solicitudes" | "promociones" | "resultados" | "herramientas";

export const ESPERA_DEL_GLOBITO_MS = 15_000;
export const DESCANSO_DEL_GLOBITO_MS = 30 * 86_400_000;
export const GLOBITO_VISTO = "ccr:robot-globito";
export const GLOBITO_CERRADO = "ccr:robot-globito-cerrado";

/** `ruta` sin prefijo de idioma. */
export function sugerenciaDelRobot(ruta: string): SugerenciaDelRobot | null {
  if (/^\/(?:empleos|promociones)\/(?:publicar|mis-)|\/(?:editar|postular)(?:\/|$)/.test(ruta)) return null;
  if (/^\/empleos(?:\/|$)/.test(ruta)) return "empleos";
  if (/^\/solicitudes(?:\/|$)/.test(ruta)) return "solicitudes";
  if (/^\/promociones(?:\/|$)/.test(ruta)) return "promociones";
  if (/^\/herramientas(?:\/|$)/.test(ruta)) return "herramientas";
  // El perfil de una persona no: ahí ya eligió con quién hablar.
  if (/^\/(?:buscar|servicios)(?:\/|$)|^\/profesionales\/?$/.test(ruta)) return "resultados";
  return null;
}

/** ¿Descansa todavía? `cerrado`: cuándo lo cerró (ms), como quedó guardado. */
export function globitoDescansa(cerrado: string | null, ahora: number): boolean {
  const cuando = Number(cerrado);
  return !!cerrado && Number.isFinite(cuando) && ahora - cuando < DESCANSO_DEL_GLOBITO_MS;
}
