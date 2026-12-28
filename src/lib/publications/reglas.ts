/** The switches of migration 936 (docs/infra/reglas-de-publicaciones.md). Off, or without its table, everything is as before. */
export type Regla = "channel" | "proposals" | "jobs" | "expired" | "messages" | "stale" | "closing_email" | "whatsapp_backup";
/** Since when each rule that is on counts, in milliseconds. One that is not here is off. */
export type Encendidas = ReadonlyMap<Regla, number>;
export const NINGUNA: Encendidas = new Map();

export function encendidas(filas: readonly { rule: string; state: string; since: string | null }[]): Encendidas {
  return new Map(filas.flatMap((f): [Regla, number][] => {
    const desde = Date.parse(f.since ?? "");
    return f.state === "on" && Number.isFinite(desde) ? [[f.rule as Regla, desde]] : [];
  }));
}
