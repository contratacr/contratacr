import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * EL PERMISO DE NOTIFICACIONES DEL TELÉFONO, para las pantallas que lo muestran.
 *
 * iOS (y Android tras dos negativas) solo deja preguntar una vez con su ventana.
 * Después el único camino es Ajustes, así que la app lleva hasta ahí:
 * - iPhone: la dirección `app-settings:` abre los ajustes de ContrataCR.
 * - Android: un método del complemento propio (desde la 1.0.14). En una versión
 *   anterior no existe y se quedan los pasos escritos.
 */
export type PermisoDeAvisos = "desconocido" | "concedido" | "sin-preguntar" | "negado";

export const EVENTO_PEDIR_AVISOS = "ccr:notificaciones:pedir";

let permiso: PermisoDeAvisos = "desconocido";
const oyentes = new Set<() => void>();

export function leerPermisoDeAvisos() { return permiso; }
export function permisoDeAvisosEnServidor(): PermisoDeAvisos { return "desconocido"; }
export function escucharPermisoDeAvisos(oyente: () => void) {
  oyentes.add(oyente);
  return () => { oyentes.delete(oyente); };
}
export function anotarPermisoDeAvisos(receive: string) {
  const nuevo: PermisoDeAvisos = receive === "granted" ? "concedido" : receive === "denied" ? "negado" : "sin-preguntar";
  if (nuevo === permiso) return;
  permiso = nuevo;
  for (const oyente of oyentes) oyente();
}

/** La persona tocó «Activar»: abre la hoja sin importar cuántas veces se le preguntó antes. */
export function pedirAvisosAhora() {
  window.dispatchEvent(new Event(EVENTO_PEDIR_AVISOS));
}

const nativo = registerPlugin<{ openNotificationSettings(): Promise<void> }>("ContrataCRMeasurement");

/** Devuelve false si esta versión de la app no puede abrir los ajustes. */
export async function abrirAjustesDeAvisos(): Promise<boolean> {
  try {
    if (Capacitor.getPlatform() === "ios") {
      window.open("app-settings:", "_blank");
      return true;
    }
    await nativo.openNotificationSettings();
    return true;
  } catch {
    return false;
  }
}
