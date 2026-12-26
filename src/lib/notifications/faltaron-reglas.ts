const HORA = 3_600_000;
/** Before this the notice may still be on its way; after this it is old news. */
export const ESPERA_MS = HORA / 2, VENTANA_MS = 7 * 24 * HORA;

/** What was published and has people to tell, but nobody was told. */
export function sinAvisar<T extends { id: string }>(publicadas: T[], avisadas: ReadonlySet<string>): T[] {
  return publicadas.filter((p) => !avisadas.has(p.id));
}

export type CotizacionAbierta = { id: string; createdAt: string; contestada: boolean };
/** A quote asked to one professional: the e-mail that never went out, or one reminder two days later if it is still unanswered. */
export function queLeToca(c: CotizacionAbierta, primerCorreo: string | undefined, ahora: number): "correo" | "recordatorio" | null {
  const edad = ahora - Date.parse(c.createdAt);
  if (c.contestada || edad < ESPERA_MS || edad > VENTANA_MS) return null;
  if (!primerCorreo) return "correo";
  return edad >= 48 * HORA && ahora - Date.parse(primerCorreo) >= 24 * HORA ? "recordatorio" : null;
}
