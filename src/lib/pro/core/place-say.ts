import { mensajeDeError } from "@/lib/api-errors";

// What a person reads when their business cannot be used in this moment.

/** Between the database and its object, for some seconds. */
export const MOVING = { es: "Estamos pasando su negocio a un lugar más rápido. Intente de nuevo en unos segundos.", en: "We are moving your business to a faster place. Try again in a few seconds." };
/** It is not known where it is. */
export const AGAIN = { es: "No se pudo comprobar su negocio. Intente de nuevo.", en: "Your business could not be checked. Try again." };
export const again = { "Cache-Control": "private, no-store", "Retry-After": "10" };
export const refusal = (request: Request, said: { es: string; en: string }, more: Record<string, string> = {}) => ({ error: mensajeDeError(request, said), ...more });
export const refused = (request: Request, said: { es: string; en: string }, more?: Record<string, string>) => Response.json(refusal(request, said, more), { status: 503, headers: again });
