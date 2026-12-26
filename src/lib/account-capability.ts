// What the header already knows of this account on this device (professional or not, business name). Mi panel paints its first
// frame with it, so the name does not change when the record arrives.
import { SESSION_KEY_PREFIX, dashboardCacheUpdatedAt, getDashboardCache, seedDashboardCache, setDashboardCache } from "@/lib/dashboard-prefetch-cache";

export type CapacidadGuardada = { userId: string; role: string | null; hasProfessionalProfile: boolean; capabilityKnown: boolean; businessName: string };
const CLAVE_CAPACIDAD = "ccr:capacidad-cuenta:";

export function leerCapacidadGuardada(userId: string): CapacidadGuardada | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE_CAPACIDAD + userId);
    if (!crudo) return null;
    const dato = JSON.parse(crudo) as CapacidadGuardada;
    return dato?.userId === userId ? dato : null;
  } catch {
    return null;
  }
}

export function guardarCapacidad(capacidad: CapacidadGuardada) {
  try { window.localStorage.setItem(CLAVE_CAPACIDAD + capacidad.userId, JSON.stringify(capacidad)); } catch { /* sin almacenamiento */ }
}

// What this tab knows for five minutes («Carga una vez por sesión», docs/diseno/reglas.md §12.1): the header mounts again with every screen.
const deLaSesion = (userId: string) => `${SESSION_KEY_PREFIX}capacidad-cuenta:${userId}`;
const VIGENCIA_MS = 5 * 60_000;

/** What was learned of this account less than five minutes ago, or null: it has to be asked. */
export function capacidadVigente(userId: string): CapacidadGuardada | null {
  const dato = getDashboardCache<CapacidadGuardada>(deLaSesion(userId));
  return dato?.capabilityKnown && Date.now() - dashboardCacheUpdatedAt(deLaSesion(userId)) < VIGENCIA_MS ? dato : null;
}

/** Only what was really known: a failure must not be remembered as «does not offer services». */
export function recordarCapacidad(capacidad: CapacidadGuardada) {
  if (!capacidad.capabilityKnown) return;
  guardarCapacidad(capacidad);
  setDashboardCache(deLaSesion(capacidad.userId), capacidad);
}

/** What the server has just read to paint this page (layout.tsx), before the first paint: the header does not ask it again. */
export function sembrarCapacidad(capacidad: CapacidadGuardada) {
  guardarCapacidad(capacidad);
  seedDashboardCache(deLaSesion(capacidad.userId), capacidad);
}
