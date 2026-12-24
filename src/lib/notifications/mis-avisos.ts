import { APP_RESUME_EVENT } from "@/lib/app-events";
import { ownFetch } from "@/lib/session/own-fetch";

/** Los avisos de esta persona, por /api/notifications. Todo contesta null o false si no se pudo. */
const RUTA = "/api/notifications";

// The server may read from a copy that is up to a minute behind (docs/infra/avisos-d1.md). Right after something changed, and
// when the page has just opened or is looked at again (maybe from a push), the question says so and the database answers.
const FRESCO_MS = 2 * 60_000;
let cambioEn = Date.now();
export const marcarCambioDeAvisos = () => { cambioEn = Date.now(); };
// Registered when this module loads, before the screens that ask again on this event.
if (typeof window !== "undefined") for (const evento of ["notificationsChanged", "focus", "pageshow", APP_RESUME_EVENT]) window.addEventListener(evento, marcarCambioDeAvisos);
if (typeof document !== "undefined") document.addEventListener("visibilitychange", marcarCambioDeAvisos);
const ruta = (consulta: string) => `${RUTA}?${consulta}${Date.now() - cambioEn < FRESCO_MS ? "&fresco=1" : ""}`;

export const leerAvisos = <T>(userId: string, consulta: string) =>
  ownFetch<{ items: T[] }>(ruta(consulta), { userId }).then((r) => r?.items ?? null);

export const contarAvisos = (userId: string, consulta: string) =>
  ownFetch<{ count: number }>(ruta(consulta), { userId }).then((r) => r?.count ?? null);

export const marcarLeidos = (userId: string, cuales: { todas: true } | { ids: string[] } | { ticketId: string }) =>
  ownFetch(RUTA, { userId, method: "PATCH", body: cuales }).then(Boolean);

export const borrarAvisos = (userId: string | undefined, cuales: { todas: true } | { ids: string[] }) =>
  ownFetch(RUTA, { userId, method: "DELETE", body: cuales }).then(Boolean);
