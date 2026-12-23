import type { Workplace } from "@/components/maps/workplaces-picker";
import type { NegocioEncontrado } from "@/components/auth/business-name-search";

/**
 * Lo escrito en el registro de profesional, para que recargar no lo borre. Vive solo en esta pestaña (sessionStorage), bajo
 * la cuenta que lo escribió, y se quita al terminar o al cerrar sesión. Nunca lleva la cédula ni la contraseña: la identidad
 * la vuelve a dar la cuenta.
 */
export type BorradorDeRegistro = {
  paso: number;
  sinCedula: boolean;
  noEsMiInformacion: boolean;
  negocio: string;
  soloNegocio: boolean;
  lugar: NegocioEncontrado | null;
  categoria: string;
  otras: string[];
  whatsapp: string;
  aceptaLlamadas: boolean;
  zonas: Workplace[];
  /** «Atiendo a domicilio» encendido, aunque todavía no tenga una zona. */
  aDomicilio: boolean;
  video: boolean;
  tarifa: string;
  unidad: string;
  unidadTocada: boolean;
};

const PREFIJO = "ccr:registro-profesional:v1:";

export function leerBorradorDeRegistro(cuenta: string): BorradorDeRegistro | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(PREFIJO + cuenta) || "null") as Partial<BorradorDeRegistro> | null;
    if (!v || typeof v !== "object") return null;
    const texto = (x: unknown) => (typeof x === "string" ? x : "");
    return {
      paso: v.paso === 1 || v.paso === 2 ? v.paso : 0,
      sinCedula: v.sinCedula === true,
      noEsMiInformacion: v.noEsMiInformacion === true,
      negocio: texto(v.negocio),
      soloNegocio: v.soloNegocio === true,
      lugar: v.lugar && typeof v.lugar.slug === "string" && typeof v.lugar.name === "string" ? v.lugar : null,
      categoria: texto(v.categoria),
      otras: Array.isArray(v.otras) ? v.otras.filter((x): x is string => typeof x === "string") : [],
      whatsapp: texto(v.whatsapp),
      aceptaLlamadas: v.aceptaLlamadas !== false,
      zonas: Array.isArray(v.zonas) ? v.zonas.filter((x) => !!x && typeof x === "object") : [],
      aDomicilio: v.aDomicilio === true,
      video: v.video === true,
      tarifa: texto(v.tarifa),
      unidad: texto(v.unidad),
      unidadTocada: v.unidadTocada === true,
    };
  } catch {
    return null;
  }
}

export function guardarBorradorDeRegistro(cuenta: string, borrador: BorradorDeRegistro) {
  try { window.sessionStorage.setItem(PREFIJO + cuenta, JSON.stringify(borrador)); } catch { /* sin almacenamiento */ }
}

/** Sin `cuenta` (al cerrar sesión) se quita el de cualquiera. */
export function borrarBorradorDeRegistro(cuenta?: string) {
  try {
    const claves = cuenta ? [PREFIJO + cuenta] : Object.keys(window.sessionStorage).filter((k) => k.startsWith(PREFIJO));
    claves.forEach((k) => window.sessionStorage.removeItem(k));
  } catch { /* sin almacenamiento */ }
}

/** Solo recargar ESTA pantalla devuelve al paso donde iba; entrar de nuevo empieza en el primero, con lo escrito puesto. */
export function registroRecargado(): boolean {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload" && /\/registro\/profesional\/?(?:[?#]|$)/.test(nav.name);
}
