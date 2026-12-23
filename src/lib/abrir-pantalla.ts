import { esRutaDeSeccion } from "@/lib/buscar-url";
import { sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";

/**
 * Screens that open inside the app without loading the document again. A plain <a href> (the photos of a business row,
 * "Lugares similares", a brand, a map pin) left a blank screen, painted the header and the bar again and lost the list
 * for the way back. Only public screens of this Worker: sign-in, registration, claims, Mi negocio, Pro and /api keep
 * their full load (session, cookies or another build).
 */
const PANTALLA = /^\/(?:$|(?:negocios\/[^/]+(?:\/menu)?|marca\/[^/]+|profesionales(?:\/.*)?|servicios|empleos(?:\/[^/]+)?|promociones(?:\/[^/]+)?|solicitudes(?:\/[^/]+)?|vehiculos(?:\/v\/[^/]+)?|inmuebles(?:\/i\/[^/]+)?|precios|guias-de-precios(?:\/[^/]+)?)\/?$)/;
const ES_ARCHIVO = /\/(?:cv|opengraph-image)[^/]*\/?$|\.[a-z0-9]{2,5}$/i;
const idioma = (ruta: string) => (/^\/en(?:\/|$)/.test(ruta) ? "en" : "es");

export function abreDentroDeLaApp(destino: URL, actual: { origin: string; pathname: string }): boolean {
  if (destino.origin !== actual.origin || idioma(destino.pathname) !== idioma(actual.pathname)) return false;
  const ruta = sinPrefijoDeIdioma(destino.pathname);
  return !ES_ARCHIVO.test(ruta) && (PANTALLA.test(ruta) || esRutaDeSeccion(ruta));
}

let navegar: ((href: string) => void) | null = null;
export function registrarNavegacion(ir: ((href: string) => void) | null): void { navegar = ir; }

/** Opens a screen from code outside React (a map pin card): in the app when it can, with a document load otherwise. */
export function abrirPantalla(href: string): void {
  const destino = new URL(href, window.location.href);
  if (navegar && abreDentroDeLaApp(destino, window.location)) navegar(destino.pathname + destino.search + destino.hash);
  else window.location.assign(href);
}
