import { ownFetch } from "@/lib/session/own-fetch";

/** Promociones, empleos y solicitudes guardados, por /api/saved. */
export type TipoGuardado = "offer" | "job" | "project";
export type FilaGuardada = { id: string; item_type: TipoGuardado; item_id: string; snapshot: Record<string, unknown> };

export const leerGuardados = (userId: string) =>
  ownFetch<{ items: FilaGuardada[] }>("/api/saved?tipo=items", { userId }).then((r) => r?.items ?? null);

export const guardarItem = (userId: string, tipo: TipoGuardado, id: string, snapshot: Record<string, unknown>) =>
  ownFetch("/api/saved", { userId, method: "POST", body: { item: { tipo, id, snapshot } } }).then(Boolean);

export const quitarItem = (userId: string, tipo: TipoGuardado, id: string) =>
  ownFetch("/api/saved", { userId, method: "DELETE", body: { item: { tipo, id } } }).then(Boolean);

type Espera = Map<string, ((guardado: boolean | null) => void)[]>;
const esperas = new Map<string, Espera>();
const POR_PETICION = 50;

/** ¿Está guardado? Una lista monta un botón por tarjeta: las preguntas del mismo instante van en una sola petición. */
export function estaGuardado(userId: string, clave: string): Promise<boolean | null> {
  return new Promise((resolve) => {
    let espera = esperas.get(userId);
    if (!espera) {
      const nueva: Espera = new Map();
      espera = nueva;
      esperas.set(userId, nueva);
      setTimeout(() => { esperas.delete(userId); void preguntar(userId, nueva); }, 0);
    }
    espera.set(clave, [...(espera.get(clave) ?? []), resolve]);
  });
}

async function preguntar(userId: string, espera: Espera) {
  const claves = [...espera.keys()];
  for (let i = 0; i < claves.length; i += POR_PETICION) {
    const grupo = claves.slice(i, i + POR_PETICION);
    const r = await ownFetch<{ claves: string[] }>(`/api/saved?claves=${grupo.join(",")}`, { userId });
    const guardadas = r && new Set(r.claves);
    for (const clave of grupo) for (const resolver of espera.get(clave)!) resolver(guardadas ? guardadas.has(clave) : null);
  }
}
