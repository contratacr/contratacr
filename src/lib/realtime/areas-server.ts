import { AREAS, type Area } from "./senales";

// The switches: one per area, off unless it is exactly "1". The TIEMPO_REAL binding comes with them (scripts/cloudflare/realtime-binding.mjs).
const VARIABLE: Record<Area, string> = { avisos: "TIEMPO_REAL_AVISOS", chat: "TIEMPO_REAL_CHAT" };
type Entorno = Record<string, unknown>;

export const areaEncendida = (area: Area, env: Entorno = process.env) => env[VARIABLE[area]] === "1";
export const areasEncendidas = (env: Entorno = process.env): Area[] => AREAS.filter((area) => areaEncendida(area, env));

export type ObjetoDePersona = {
  fetch(input: string, init?: RequestInit): Promise<Response>;
  avisar(senales: unknown[]): Promise<number>;
  cerrar(): Promise<void>;
};
export type EnlaceTiempoReal = { idFromName(name: string): unknown; get(id: unknown): ObjetoDePersona };

export async function enlaceTiempoReal(): Promise<EnlaceTiempoReal | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { TIEMPO_REAL?: EnlaceTiempoReal }).TIEMPO_REAL ?? null;
  } catch { return null; /* next dev, next start: no Worker */ }
}

/** The areas the browser may use now: switched on AND with the object bound. With everything off it looks at nothing else. */
export async function areasParaElNavegador(): Promise<Area[]> {
  const areas = areasEncendidas();
  return areas.length && await enlaceTiempoReal() ? areas : [];
}
