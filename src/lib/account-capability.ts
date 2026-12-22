// What the header already knows of this account on this device (professional or not, business name). Mi panel paints its first
// frame with it, so the name does not change when the record arrives.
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
