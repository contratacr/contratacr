import { ownFetch } from "@/lib/session/own-fetch";

/** Los avisos de esta persona, por /api/notifications. Todo contesta null o false si no se pudo. */
const RUTA = "/api/notifications";

export const leerAvisos = <T>(userId: string, consulta: string) =>
  ownFetch<{ items: T[] }>(`${RUTA}?${consulta}`, { userId }).then((r) => r?.items ?? null);

export const contarAvisos = (userId: string, consulta: string) =>
  ownFetch<{ count: number }>(`${RUTA}?${consulta}`, { userId }).then((r) => r?.count ?? null);

export const marcarLeidos = (userId: string, cuales: { todas: true } | { ids: string[] } | { ticketId: string }) =>
  ownFetch(RUTA, { userId, method: "PATCH", body: cuales }).then(Boolean);

export const borrarAvisos = (userId: string | undefined, cuales: { todas: true } | { ids: string[] }) =>
  ownFetch(RUTA, { userId, method: "DELETE", body: cuales }).then(Boolean);
