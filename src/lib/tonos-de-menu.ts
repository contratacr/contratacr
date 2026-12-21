// Tonos ALTERNOS de los menús y de Mi panel (dueño, 2026-12-21): en el menú del teléfono, en el menú de la cuenta, en el
// menú «Explorar», en «Yo» y en las filas de Mi panel los íconos van cielo / hielo / cielo / hielo contados sobre las filas
// que la persona VE. «Mi negocio» y «Panel admin» solo salen a quien los tiene, así que un mapa fijo por id dejaba dos
// vecinos iguales para unos u otros; aquí el tono sale de la posición visible (par = cielo, impar = hielo) y se reinicia
// en cada bloque con título. Las cuadrículas de categorías y secciones siguen con el mapa fijo de iconos-tonos.ts.
// Sin imports de valor: lo prueba tests/iconos/tonos-de-menu.test.mjs transpilando solo este archivo.
import type { TonoIcono } from "./iconos-tonos";

/** Tono de la fila visible número `i` (0 = la primera): par cielo, impar hielo. */
export function tonoAlterno(i: number): TonoIcono {
  return i % 2 === 0 ? "cielo" : "hielo";
}

/** Recibe las filas de una lista en el orden en pantalla, cada una con si se ve; devuelve las visibles con su tono. */
export function tonosVisibles<K extends string>(filas: ReadonlyArray<readonly [K, boolean]>): Partial<Record<K, TonoIcono>> {
  const tonos: Partial<Record<K, TonoIcono>> = {};
  let i = 0;
  for (const [clave, visible] of filas) if (visible) tonos[clave] = tonoAlterno(i++);
  return tonos;
}

/** Menú de la cuenta de la computadora (el ícono de la persona en la barra): «Salir», aunque vaya tras una línea, es la
 * última fila del mismo menú y sigue la cuenta. */
export function filasMenuCuenta(f: { admin: boolean; herramientas: boolean; miNegocio: boolean }) {
  return [
    ["admin", f.admin], ["mi-panel", true], ["herramientas", f.herramientas], ["mensajes", true],
    ["mi-negocio", f.miNegocio], ["guardados", true], ["cuenta", true], ["salir", true],
  ] as const;
}

/** Menú del teléfono (hamburguesa). Solo cuentan las filas con ícono: con foto de perfil la fila de la cuenta lleva la
 * foto y no gasta tono; los submenús de Herramientas y Ayuda no llevan ícono. */
export function filasCajon(f: {
  sesion: boolean; iconoCuenta: boolean; ofrecer: boolean; empleos: boolean; asistente: boolean;
  miNegocio: boolean; admin: boolean; descargar: boolean;
}) {
  return [
    ["cuenta", f.sesion && f.iconoCuenta], ["ofrecer", f.sesion && f.ofrecer], ["buscar", true], ["categorias", true],
    ["empleos", f.empleos], ["promociones", true], ["solicitudes", true], ["herramientas", true],
    ["asistente", f.asistente], ["mensajes", f.sesion], ["mi-negocio", f.sesion && f.miNegocio],
    ["admin", f.sesion && f.admin], ["descargar", f.descargar], ["ayuda", true],
  ] as const;
}

/** Menú «Explorar» de la computadora. Con Pro apagado las tres herramientas gratis van bajo su propio título y cuentan
 * aparte (filasExplorarHerramientas). */
export function filasExplorar(f: { empleos: boolean; pro: boolean }) {
  return [
    ["categorias", true], ["empleos", f.empleos], ["promociones", true], ["solicitudes", true], ["herramientas", f.pro],
  ] as const;
}
export const FILAS_EXPLORAR_HERRAMIENTAS = [["quotes", true], ["cv", true], ["letter", true]] as const;
