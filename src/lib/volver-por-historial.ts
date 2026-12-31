/**
 * VOLVER COMO EN LAS APPS: a la misma altura de la lista de la que se salió.
 *
 * Las flechas de «volver» eran enlaces nuevos (`push`) a la lista: la lista se
 * abría desde arriba y había que buscar otra vez dónde se iba. Ahora:
 *  - Mientras se navega se anota, por dirección, hasta dónde se había bajado.
 *  - Si la flecha lleva a la pantalla ANTERIOR, se vuelve por el historial
 *    (como la flecha del navegador) en vez de abrirla de nuevo.
 *  - Al volver por el historial, la pantalla se repone a la altura anotada
 *    (RouteScrollReset); una navegación nueva sigue estrenando arriba.
 */

import { marcarEntrada, soltarCapas, tomaEntradaEntregada } from "@/lib/cerrar-con-atras";

const CLAVE_POSICIONES = "ccr:posiciones";
const CLAVE_ANTERIOR = "ccr:ruta-anterior";
const CLAVE_ACTUAL = "ccr:ruta-actual";

export function claveDeRuta(url: string = typeof window === "undefined" ? "" : window.location.pathname + window.location.search): string {
  try {
    const u = new URL(url, "https://x");
    return (u.pathname.replace(/\/$/, "") || "/") + u.search;
  } catch {
    return url;
  }
}

/** `a`/`d`: the first result card on screen and its distance to the top of the scroller (see tarjetaVisible). `o`: the ad open
 *  in the right panel of a board (Empleos, Promociones on computers). */
type Posicion = { s: string; y: number; a?: string; d?: number; o?: string };

function leer(): Record<string, Posicion> {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_POSICIONES) || "{}"); } catch { return {}; }
}

// Lo que se desplaza depende de la pantalla: la ventana (web), <main> (app),
// la lista de un tablero (Promociones, Empleos, Proyectos) o la hoja de
// resultados de /profesionales. Se anota CUÁL se movió para reponer ese mismo.
const DESPLAZADORES = [".ccr-lista-tablero", ".ccr-search-sheet-scroll", "main"];

function elementoDe(s: string): Element | null {
  if (s === "ventana") return document.scrollingElement ?? document.documentElement;
  return document.querySelector(s);
}

// RESULT LISTS: the height alone is not enough to come back. Cards far from the screen are
// markers and the photos and texts can wrap differently, so the same height could show cards two or three places further
// down. The card that was at the top of the screen is noted too, and the list comes back to THAT card.
const TARJETAS = ".ccr-search-card-slot";
const claveDeTarjeta = (el: HTMLElement): string => el.id || el.dataset.resultId || el.querySelector("a[href]")?.getAttribute("href") || "";
const bordeDe = (s: string, el: Element | null): number => (s === "ventana" ? 0 : el?.getBoundingClientRect().top ?? 0);

function tarjetaVisible(s: string, el: Element | null): { a: string; d: number } | null {
  const borde = bordeDe(s, el);
  for (const tarjeta of (el ?? document).querySelectorAll<HTMLElement>(TARJETAS)) {
    const caja = tarjeta.getBoundingClientRect();
    // 100 px: a card that only shows its last strip (under the site's header on computers) is not the one being read.
    if (caja.height === 0 || caja.bottom - borde <= 100) continue;
    const a = claveDeTarjeta(tarjeta);
    return a ? { a, d: Math.round(caja.top - borde) } : null;
  }
  return null;
}

/** How far the noted card is from where it was; null when it is not in the list (yet). */
function desvioDeTarjeta(p: Posicion, el: Element | null): number | null {
  if (!p.a || p.d === undefined) return null;
  for (const tarjeta of (el ?? document).querySelectorAll<HTMLElement>(TARJETAS)) {
    if (claveDeTarjeta(tarjeta) !== p.a) continue;
    const caja = tarjeta.getBoundingClientRect();
    if (caja.height > 0) return caja.top - bordeDe(p.s, el) - p.d;
  }
  return null;
}

export function anotarPosicion(objetivo: EventTarget | null): void {
  try {
    let s: string | null = null;
    if (objetivo === document || objetivo === window || objetivo === document.scrollingElement || objetivo === document.documentElement) s = "ventana";
    else if (objetivo instanceof Element) s = DESPLAZADORES.find((sel) => objetivo.matches(sel)) ?? null;
    if (!s) return;
    const el = elementoDe(s);
    const y = s === "ventana" ? window.scrollY : (el?.scrollTop ?? 0);
    const todas = leer();
    const ruta = claveDeRuta(), abierto = todas[ruta]?.o;
    todas[ruta] = { s, y: Math.round(y), ...tarjetaVisible(s, el), ...(abierto ? { o: abierto } : {}) };
    sessionStorage.setItem(CLAVE_POSICIONES, JSON.stringify(todas));
  } catch { /* sin almacenamiento: se vuelve arriba, como antes */ }
}

export function posicionAnotada(): Posicion | null {
  const p = leer()[claveDeRuta()];
  return p && p.y > 0 ? p : null;
}

/** The ad open beside the list of a board, noted with the place of that list. */
export function anotarAbierto(id: string): void {
  if (!id) return;
  try {
    const todas = leer(), ruta = claveDeRuta();
    if (todas[ruta]?.o === id) return;
    todas[ruta] = { ...(todas[ruta] ?? { s: "ventana", y: 0 }), o: id };
    sessionStorage.setItem(CLAVE_POSICIONES, JSON.stringify(todas));
  } catch { /* no storage: the first ad opens, as before */ }
}
export function abiertoAnotado(): string | null {
  return leer()[claveDeRuta()]?.o ?? null;
}

// While a list is being put back at its height the page moves by itself: nobody is scrolling, so what follows the finger
// (the tab bar that slides away on the way down) must stay still.
let reposicionEnCurso = false;
export const marcarReposicion = (si: boolean): void => { reposicionEnCurso = si; };
export const seEstaReponiendo = (): boolean => reposicionEnCurso;

/** Lleva el desplazador anotado a su altura; devuelve si ya llegó. */
export function reponer(p: Posicion): boolean {
  const zona = elementoDe(p.s);
  const desvio = zona && desvioDeTarjeta(p, zona);
  if (zona && typeof desvio === "number") {
    if (Math.abs(desvio) > 1) zona.scrollTo({ top: zona.scrollTop + desvio, left: 0, behavior: "instant" as ScrollBehavior });
    return Math.abs(desvioDeTarjeta(p, zona) ?? 0) <= 2;
  }
  if (p.s === "ventana") {
    const max = (document.scrollingElement ?? document.documentElement).scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.min(p.y, max), left: 0, behavior: "instant" as ScrollBehavior });
    return !p.a && Math.abs(window.scrollY - p.y) <= 2;
  }
  const el = elementoDe(p.s) as HTMLElement | null;
  if (!el) return false;
  el.scrollTop = Math.min(p.y, el.scrollHeight - el.clientHeight);
  return !p.a && Math.abs(el.scrollTop - p.y) <= 2;
}

// The last step through the history inside this document: the address it led to and when.
let ultimoRegreso = { ruta: "", en: -Infinity };
if (typeof window !== "undefined") window.addEventListener("popstate", () => { ultimoRegreso = { ruta: claveDeRuta(), en: performance.now() }; });

/** Whether the screen being drawn is a return through the history (back or forward), not a new visit. */
export function regresoPorHistorial(): boolean {
  return typeof window !== "undefined" && ultimoRegreso.ruta === claveDeRuta() && performance.now() - ultimoRegreso.en < 4000;
}

/** Whether the browser loaded this document again to come back to it (Back from a page opened with a plain link). Hydration
 *  cannot use it while rendering: the server does not know. Apply what it says in an effect. */
export function documentoPorHistorial(): boolean {
  if (typeof window === "undefined") return false;
  const entrada = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return entrada?.type === "back_forward" && entrada.name.split("#")[0] === window.location.href.split("#")[0];
}

/** La pantalla de la que se vino (dentro de la app), o null. */
export function rutaAnterior(): string | null {
  try {
    // Mientras la pantalla nueva se pinta, el registro aún no la anotó: la
    // «actual» anotada ES la anterior. Ya anotada, la anterior es la otra.
    const actual = sessionStorage.getItem(CLAVE_ACTUAL);
    if (actual && actual !== claveDeRuta()) return actual;
    return sessionStorage.getItem(CLAVE_ANTERIOR);
  } catch {
    return null;
  }
}

// The in-app screens of this tab, oldest first (the last one is the current screen). Hash entries (#fotos), the big map
// and URL syncs live INSIDE one screen and never count: the back arrow must leave the screen, not step through them.
const CLAVE_PILA = "ccr:pila-rutas";
const MAX_PILA = 40;
function leerPila(): string[] {
  try { const p = JSON.parse(sessionStorage.getItem(CLAVE_PILA) || "[]"); return Array.isArray(p) ? p.filter((x) => typeof x === "string") : []; } catch { return []; }
}

/** Se llama en cada cambio de ruta: la que había pasa a ser «la anterior». `documentoNuevo`: first route of a document. */
export function anotarCambioDeRuta(documentoNuevo = false): void {
  try {
    const actual = claveDeRuta();
    const previa = sessionStorage.getItem(CLAVE_ACTUAL);
    if (previa && previa !== actual) sessionStorage.setItem(CLAVE_ANTERIOR, previa);
    sessionStorage.setItem(CLAVE_ACTUAL, actual);
    let pila = leerPila();
    // A document opened from outside the site (typed URL, Google, a shared link) starts a new trail: the screens
    // seen before in this tab are no longer behind it in the history.
    if (documentoNuevo) {
      const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
      let deAqui = false;
      try { deAqui = !!document.referrer && new URL(document.referrer).origin === window.location.origin; } catch { /* sin referrer */ }
      if ((nav?.type ?? "navigate") === "navigate" && !deAqui) pila = [];
    }
    if (pila.length >= 2 && pila[pila.length - 2] === actual) pila.pop();
    else if (pila[pila.length - 1] !== actual) pila.push(actual);
    sessionStorage.setItem(CLAVE_PILA, JSON.stringify(pila.slice(-MAX_PILA)));
  } catch { /* sin almacenamiento */ }
}

/** The current screen changed its address in place (replaceState, e.g. the profile's short URL): rename it in the trail. */
export function renombrarPantallaActual(anterior: string): void {
  try {
    const antes = claveDeRuta(anterior), ahora = claveDeRuta();
    const pila = leerPila();
    if (pila[pila.length - 1] === antes) { pila[pila.length - 1] = ahora; sessionStorage.setItem(CLAVE_PILA, JSON.stringify(pila)); }
    if (sessionStorage.getItem(CLAVE_ACTUAL) === antes) sessionStorage.setItem(CLAVE_ACTUAL, ahora);
    const abierto = leer()[antes]?.o;
    if (abierto && antes !== ahora) anotarAbierto(abierto);
  } catch { /* sin almacenamiento */ }
}

// HOW MANY IN-APP SCREENS ARE BEHIND THIS ENTRY (owner 2026-12-21, iPhone app: «casi todas las flechas de atrás se
// portan mal»; the brand page's arrow jumped to the home page instead of the business it was opened from). The trail
// above lives in sessionStorage and is only noted when the PATHNAME changes, so it drifted from the real history: a
// query written in place (filters, ?conversacion=, results syncing the map), a page restored from the back/forward
// cache or a full-page link whose document arrived without a same-origin referrer (WKWebView) left its last screen
// different from the current address, and every arrow then took its fallback ("/") instead of going back. The answer
// now travels WITH each history entry (history.state.ccrN), which the browser keeps per entry across documents,
// reloads and the back/forward cache: 0 = opened from outside, n > 0 = an in-app entry is behind.
const ESTADO_N = "ccrN";
const CLAVE_N = "ccr:n-actual";
const CLAVE_RUTAS_N = "ccr:rutas-por-n";
let nActual: number | null = null;
let claveActual: string | null = null;

function nDelEstado(estado: unknown): number | null {
  const n = estado && typeof estado === "object" ? (estado as Record<string, unknown>)[ESTADO_N] : undefined;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
}
function recordar(n: number | null): void {
  nActual = n;
  claveActual = claveDeRuta();
  try {
    if (n === null) { sessionStorage.removeItem(CLAVE_N); return; }
    sessionStorage.setItem(CLAVE_N, String(n));
    const rutas = leerRutasPorN();
    if (rutas[n] !== claveActual) sessionStorage.setItem(CLAVE_RUTAS_N, JSON.stringify({ ...rutas, [n]: claveActual }));
  } catch { /* sin almacenamiento */ }
}
/** The screen at each depth of this tab's history. Only the depths under the current one are true: a push rewrites its own. */
function leerRutasPorN(): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_RUTAS_N) || "{}") ?? {}; } catch { return {}; }
}
/** The depth of the entry on screen, or null when it is unknown (an entry written before this existed). */
function nDeEstaEntrada(): number | null {
  return nDelEstado(window.history.state) ?? (claveActual === claveDeRuta() ? nActual : null);
}
function esAppNativa(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !!cap?.isNativePlatform?.() || document.documentElement.classList.contains("ccr-native-app") || !!document.body?.classList.contains("ccr-native-app");
}

let instalado = false;
/**
 * Called once per document, before Next's router hydrates (RouteScrollReset's module). Every history write keeps the
 * entry's depth: a push to another address is one more screen, a push to the same address (#fotos, the big map) and
 * every replace keep it. Only state objects are tagged: an entry without Next's marker would make Next reload on it.
 */
export function instalarProfundidadDelHistorial(): void {
  if (typeof window === "undefined" || instalado) return;
  instalado = true;
  try {
    const propia = nDelEstado(window.history.state);
    if (propia !== null) recordar(propia);
    else {
      const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
      // Reload or back/forward to an entry written before this existed: unknown, the old trail decides.
      if ((nav?.type ?? "navigate") === "navigate") {
        let origen: "aqui" | "fuera" | "nada" = "nada";
        try { if (document.referrer) origen = new URL(document.referrer).origin === window.location.origin ? "aqui" : "fuera"; } catch { origen = "fuera"; }
        let previa: number | null = null;
        try { const v = sessionStorage.getItem(CLAVE_N); previa = v === null ? null : Number(v); } catch { /* sin almacenamiento */ }
        // A same-origin full-page link (the brand page, a branch) continues the trail; the app has no address bar, so
        // a link without referrer there is one too. A typed URL, a bookmark or another site starts a new one.
        const sigue = window.history.length > 1 && (origen === "aqui" || (origen === "nada" && esAppNativa() && previa !== null));
        recordar(sigue ? (Number.isFinite(previa) ? (previa as number) : 0) + 1 : 0);
        if (window.history.state && typeof window.history.state === "object") window.history.replaceState({ ...window.history.state, [ESTADO_N]: nActual }, "");
      }
    }
  } catch { /* sin almacenamiento: queda la pila */ }
  seguirSaliendo();
  const push = window.history.pushState;
  const replace = window.history.replaceState;
  // Only the tap that armed it: a later one is another navigation.
  window.addEventListener("pointerdown", desarmarSubida, true);
  window.history.pushState = function (this: History, data: unknown, unused: string, url?: string | URL | null) {
    const antes = claveDeRuta(), rutaAntes = window.location.pathname;
    const base = nDeEstaEntrada();
    let despues = antes;
    try { if (url != null) despues = claveDeRuta(new URL(String(url), window.location.href).href); } catch { /* dirección rara: misma pantalla */ }
    // An arrow going up with nothing behind (subirEnSuLugar): same entry written as a push, in place of this one.
    const enSuLugar = despues !== antes && enSuLugarDesde > 0 && performance.now() - enSuLugarDesde < 15_000;
    if (despues !== antes) desarmarSubida();
    // Pushing from the current in-app entry always leaves an in-app entry behind.
    const n = despues === antes || enSuLugar ? (base ?? 0) : (base ?? 0) + 1;
    // The phone menu hands its entry to the page its link opens: that page is written in its place.
    const entregada = despues !== antes && tomaEntradaEntregada();
    const marcado = marcarEntrada("push", data, despues === antes, url == null ? window.location.href : String(url));
    const datos = marcado && typeof marcado === "object" ? { ...(marcado as Record<string, unknown>), [ESTADO_N]: n } : marcado;
    const r = (enSuLugar || entregada ? replace : push).call(this, datos, unused, url);
    recordar(n);
    if (window.location.pathname === rutaAntes && despues !== antes) {
      // Up within the same address path (/herramientas?vista=pro → /herramientas): no route change will note it.
      if (enSuLugar) anotarCambioDeRuta(); else renombrarPantallaActual(antes);
    }
    return r;
  };
  window.history.replaceState = function (this: History, data: unknown, unused: string, url?: string | URL | null) {
    const antes = claveDeRuta(), rutaAntes = window.location.pathname;
    const n = nDeEstaEntrada();
    const marcado = marcarEntrada("replace", data, true, "");
    const datos = n !== null && marcado && typeof marcado === "object" ? { ...(marcado as Record<string, unknown>), [ESTADO_N]: n } : marcado;
    const r = replace.call(this, datos, unused, url);
    if (n !== null) recordar(n); else claveActual = claveDeRuta();
    // An address synced in place (filters, the profile's short URL) is the same screen under a new name.
    if (window.location.pathname === rutaAntes && claveDeRuta() !== antes) renombrarPantallaActual(antes);
    return r;
  };
  const alRecorrer = () => {
    desarmarSubida();
    const propia = nDelEstado(window.history.state);
    // A hash entry (#fotos) has no state of its own: same screen, same depth. Another untagged entry is unknown.
    if (propia !== null) recordar(propia);
    else if (claveActual !== claveDeRuta()) recordar(null);
  };
  window.addEventListener("popstate", alRecorrer);
  window.addEventListener("hashchange", alRecorrer);
  // Back to a page kept in the back/forward cache: no route change runs, so the trail is told here.
  window.addEventListener("pageshow", (e) => { if (e.persisted) { alRecorrer(); anotarCambioDeRuta(); seguirSaliendo(); } });
}

/** True when an in-app screen is behind the current one in this tab's history. */
export function hayPantallaAnterior(): boolean {
  if (typeof window === "undefined" || window.history.length < 2) return false;
  const n = nDeEstaEntrada();
  if (n !== null) return n > 0;
  const pila = leerPila();
  return pila.length >= 2 && pila[pila.length - 1] === claveDeRuta();
}

/**
 * The address (path and query, as `claveDeRuta`) of the in-app entry right behind this one, or null when it is unknown or
 * this entry was opened from outside. For a screen whose arrow goes "up": when the upper screen IS the entry behind, the
 * arrow is a step back (so the browser's Back does not return to the screen just left); otherwise it takes its place.
 */
export function rutaDeLaEntradaAnterior(): string | null {
  if (typeof window === "undefined" || window.history.length < 2) return null;
  const n = nDeEstaEntrada();
  if (n === null || n < 1) return null;
  return leerRutasPorN()[n - 1] ?? null;
}

// UP, WITHOUT A NEW ENTRY (owner 2026-12-28: a price guide opened by its link, «atrás», «atrás»… and never out of the
// guides). With nothing behind, the arrow opens the screen above by its address. As a NEW entry, that screen had the one
// just left behind it and its arrow returned there, forever. The screen above takes this entry's place instead: the
// arrow goes up once, and from the top one home. Armed only for the navigation started by the tap that asked for it.
let enSuLugarDesde = 0;
const desarmarSubida = () => { enSuLugarDesde = 0; };
/** Call right before an arrow opens its fixed address. Does nothing when an in-app screen is behind. */
export function subirEnSuLugar(): void {
  if (typeof window === "undefined" || hayPantallaAnterior()) return;
  enSuLugarDesde = performance.now();
  // The screen left is no longer behind the next one: the trail must not say it is.
  try { for (const clave of [CLAVE_ACTUAL, CLAVE_ANTERIOR, CLAVE_PILA]) sessionStorage.removeItem(clave); } catch { /* sin almacenamiento */ }
}
/** An arrow with a fixed destination: a step back when that screen IS the entry behind (opening it again would leave the
 *  two returning to each other); otherwise `abrir`, taking this entry's place when nothing is behind. */
export function irArriba(href: string, abrir: () => void): void {
  const ruta = (r: string) => sinIdiomaNiBarra(claveDeRuta(r).split("?")[0]);
  const detras = rutaDeLaEntradaAnterior();
  if (detras && ruta(detras) === ruta(href)) { volverHastaSalir(); return; }
  subirEnSuLugar();
  abrir();
}

/** The header arrow everywhere: the previous in-app screen by the history, else `alternativa` (opened directly). */
export function volverAPantallaAnterior(alternativa: () => void): void {
  if (hayPantallaAnterior()) volverHastaSalir();
  else { subirEnSuLugar(); alternativa(); }
}

let saliendo: (() => void) | null = null;
/**
 * Goes back in the history until the screen (path + query) changes: entries inside the same screen (a #fotos anchor,
 * the big map, an old duplicate) are skipped instead of leaving the user on the same page. Only call it when
 * `hayPantallaAnterior()` says there is a screen to go back to.
 */
export function volverHastaSalir(): void {
  if (typeof window === "undefined") return;
  // The steps of a form or an open window leave first: they would take these steps back for the person's own «atrás».
  if (soltarCapas(volverHastaSalir)) return;
  saliendo?.();
  const inicio = claveDeRuta();
  let pasos = 0;
  const fin = () => { window.removeEventListener("popstate", alVolver); window.removeEventListener("pagehide", fin); saliendo = null; };
  function alVolver() {
    if (claveDeRuta() !== inicio || ++pasos > 20) { fin(); return; }
    window.history.back();
  }
  window.addEventListener("popstate", alVolver);
  window.addEventListener("pagehide", fin);
  saliendo = fin;
  window.history.back();
}

// THE ARROW OF THE RESULTS (owner 2026-12-23: «si la sección anterior es un perfil, queda en un bucle, nunca puedo salir de los
// search»). A profile opened directly sends its arrow to the results, and theirs went back to the profile, forever. The results
// never go back to a profile or a business: they leave to the screen the person was on before, or to the home page.
const CLAVE_FICHAS = "ccr:fichas";
const CLAVE_SALIENDO = "ccr:saliendo-a";
/** A profile whose address was rewritten to its short one (/juan-perez), which says nothing by itself. */
export function anotarFicha(pathname: string): void {
  try {
    const fichas: string[] = JSON.parse(sessionStorage.getItem(CLAVE_FICHAS) || "[]");
    const clave = sinIdiomaNiBarra(pathname);
    if (!fichas.includes(clave)) sessionStorage.setItem(CLAVE_FICHAS, JSON.stringify([...fichas, clave].slice(-60)));
  } catch { /* sin almacenamiento */ }
}
function esFicha(clave: string, esResultados: (ruta: string) => boolean): boolean {
  const ruta = sinIdiomaNiBarra(clave.split("?")[0]);
  if (/^\/negocios\/./.test(ruta)) return true;
  if (/^\/profesionales\/./.test(ruta)) return !esResultados(ruta);
  try { return (JSON.parse(sessionStorage.getItem(CLAVE_FICHAS) || "[]") as string[]).includes(ruta); } catch { return false; }
}

/** `esResultados`: whether a path is a results screen (the caller knows the catalogue). `alternativa`: the home page. */
export function volverDeLosResultados(esResultados: (ruta: string) => boolean, alternativa: () => void): void {
  if (!hayPantallaAnterior()) { subirEnSuLugar(); alternativa(); return; }
  const n = nDeEstaEntrada();
  const rutas = leerRutasPorN();
  const previa = (n !== null ? rutas[n - 1] : undefined) ?? rutaAnterior();
  if (previa && !esFicha(previa, esResultados)) { volverHastaSalir(); return; }
  // Behind the profile there may be older results: leaving means leaving those too.
  let k = (n ?? 0) - 1;
  while (k >= 0 && (!rutas[k] || esFicha(rutas[k], esResultados) || esResultados(rutas[k].split("?")[0]))) k--;
  if (k < 0) alternativa(); else volverAProfundidad(k);
}

/** Back through the history to the depth `k`, across full-page loads too (seguirSaliendo goes on in the next document). */
function volverAProfundidad(k: number, abrirAhi?: string): void {
  if (soltarCapas(() => volverAProfundidad(k, abrirAhi))) return;
  saliendo?.();
  const soltar = () => { window.removeEventListener("popstate", alVolver); window.removeEventListener("pagehide", soltar); saliendo = null; };
  const fin = () => { soltar(); try { sessionStorage.removeItem(CLAVE_SALIENDO); } catch { /* sin almacenamiento */ } };
  let pasos = 0;
  function alVolver() {
    const n = nDeEstaEntrada();
    if (n === null || n <= k || ++pasos > 40) { fin(); if (abrirAhi) window.location.replace(abrirAhi); return; }
    window.history.back();
  }
  try { sessionStorage.setItem(CLAVE_SALIENDO, JSON.stringify({ k, en: Date.now(), ...(abrirAhi ? { abrirAhi } : {}) })); } catch { /* sin almacenamiento */ }
  window.addEventListener("popstate", alVolver);
  window.addEventListener("pagehide", soltar);
  saliendo = fin;
  // In one jump, without painting the screens in between. Each depth is at least one entry, so it never goes too far.
  window.history.go(Math.min(-1, k - (nDeEstaEntrada() ?? k + 1)));
}
/**
 * MENSAJES AND NOTIFICACIONES OPENED FROM «MI NEGOCIO» (owner 2026-12-30: «se sale de Mi negocio y no hay cómo volver»): whether the
 * first screen behind that is not one of those two belongs to that panel. Read from the entry's depth, so it survives a reload.
 */
export function vieneDeMiNegocio(): boolean {
  if (typeof window === "undefined") return false;
  const n = nDeEstaEntrada(), rutas = leerRutasPorN();
  for (let k = (n ?? 0) - 1; k >= 0 && rutas[k]; k--) {
    const ruta = sinIdiomaNiBarra(rutas[k].split("?")[0]);
    if (ruta !== "/mensajes" && ruta !== "/notificaciones") return /^\/dashboard\/pro(\/|$)/.test(ruta);
  }
  return false;
}

/**
 * Leaves a panel that has its own entries («Mi negocio») for the screen above it, `href`, and leaves none of them behind: back
 * to that screen when the panel was opened from it; otherwise it takes the place of the first entry of the panel. So the arrow
 * of the screen above never returns into the panel. `esDentro`: whether a path (without language) belongs to the panel.
 */
export function salirDelPanel(href: string, esDentro: (ruta: string) => boolean): void {
  const ruta = (r: string) => sinIdiomaNiBarra(claveDeRuta(r).split("?")[0]);
  const abrir = () => { window.dispatchEvent(new Event("ccr:navigating")); window.location.replace(href); };
  const n = nDeEstaEntrada(), rutas = leerRutasPorN();
  if (n === null) { abrir(); return; }
  let k = n - 1;
  while (k >= 0 && rutas[k] && esDentro(ruta(rutas[k]))) k--;
  if (k >= 0 && rutas[k] && ruta(rutas[k]) === ruta(href)) volverAProfundidad(k);
  else if (k + 1 < n) volverAProfundidad(k + 1, href);
  else abrir();
}
function seguirSaliendo(): void {
  try {
    const pendiente = JSON.parse(sessionStorage.getItem(CLAVE_SALIENDO) || "null") as { k: number; en: number; abrirAhi?: string } | null;
    if (!pendiente) return;
    sessionStorage.removeItem(CLAVE_SALIENDO);
    const n = nDeEstaEntrada();
    if (Date.now() - pendiente.en >= 8000) return;
    if (n !== null && n > pendiente.k) volverAProfundidad(pendiente.k, pendiente.abrirAhi);
    else if (pendiente.abrirAhi) window.location.replace(pendiente.abrirAhi);
  } catch { /* sin almacenamiento */ }
}

/**
 * Si `href` es la pantalla de la que se vino, vuelve por el historial y
 * devuelve true. Si no (se entró por un enlace directo), devuelve false y quien
 * llama navega como siempre.
 */
export function volverSiEsLaAnterior(href: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const anterior = sessionStorage.getItem(CLAVE_ANTERIOR);
    const destino = claveDeRuta(href.replace(/^\/es(?=\/|$)/, ""));
    if (!anterior || window.history.length < 2) return false;
    const sinIdioma = (r: string) => r.replace(/^\/es(?=\/|$)/, "") || "/";
    // La lista puede llevar filtros en la dirección (?q=…): basta la misma ruta.
    if (sinIdioma(anterior).split("?")[0] !== sinIdioma(destino).split("?")[0]) return false;
    volverHastaSalir();
    return true;
  } catch {
    return false;
  }
}

// The sign-in flow (owner 2026-11-27): login, create account and password recovery are steps of ONE interruption.
// (/registro/empresa is a public directory page, not a step of the flow.)
const RUTA_DEL_FLUJO = /^(?:\/(?:es|en))?\/(?:login|registro(?!\/empresa)|olvide-contrasena)(?:[/?]|$)/;
// Addresses that send a signed-out person to sign-in: when one of them is the `?redirect=`, it may sit in the history
// (a client push that then bounced) and must be skipped too. A public page that asked to sign in for an action (a
// brand, a place, a claim) is where the person WAS: X returns to it.
const RUTA_PROTEGIDA = /^\/(?:dashboard|listas|mis-reservas|mis-mensajes|yo|herramientas|mensajes|notificaciones|continuar-perfil|publicar-solicitud|cotizar|empleos\/publicar|promociones\/publicar)(?:[/?]|$)/;
const sinIdiomaNiBarra = (r: string) => (r.replace(/^\/(?:es|en)(?=\/|\?|$)/, "") || "/").replace(/\/(?=\?|$)/, "") || "/";

/**
 * «X» of the sign-in flow: back to the screen the person was on BEFORE the gated section. Skips every step of the flow
 * and a gated `objetivo` (the `?redirect=`) — going there again would bounce back to login; a public `objetivo` (the
 * page whose action asked to sign in) is kept, it is where the person was. Returns
 * false when no such screen is behind in this tab (opened from outside): the caller goes home instead.
 */
export function salirDelFlujoDeEntrada(objetivo: string | null): boolean {
  if (typeof window === "undefined") return false;
  const objetivoLimpio = objetivo ? sinIdiomaNiBarra(claveDeRuta(objetivo)) : null;
  const destino = objetivoLimpio && RUTA_PROTEGIDA.test(objetivoLimpio) ? objetivoLimpio : null;
  const dentro = (clave: string) => RUTA_DEL_FLUJO.test(clave) || (!!destino && sinIdiomaNiBarra(clave) === destino);
  const pila = leerPila();
  if (pila[pila.length - 1] !== claveDeRuta() || window.history.length < 2) return false;
  if (!pila.slice(0, -1).some((clave) => !dentro(clave))) return false;
  if (soltarCapas(() => { salirDelFlujoDeEntrada(objetivo); })) return true;
  saliendo?.();
  let pasos = 0;
  const fin = () => { window.removeEventListener("popstate", alVolver); window.removeEventListener("pagehide", fin); saliendo = null; };
  function alVolver() {
    if (!dentro(claveDeRuta()) || ++pasos > 20) { fin(); return; }
    window.history.back();
  }
  window.addEventListener("popstate", alVolver);
  window.addEventListener("pagehide", fin);
  saliendo = fin;
  window.history.back();
  return true;
}

/**
 * The header arrow of a form or a detail page is a link to a fixed list («Publicar empleo» → /empleos). Opened from any other
 * screen it must go back THERE (owner 2026-12-22: «revisar todas las flechas»). False when nothing is behind, or when what is
 * behind is a sign-in step: the link then opens its own address.
 */
export function volverPorFlechaDeCabecera(): boolean {
  if (!hayPantallaAnterior()) return false;
  const antes = rutaAnterior();
  if (!antes || /^(?:\/(?:es|en))?\/(?:login|registro|olvide-contrasena|continuar-perfil)(?:[/?]|$)/.test(antes)) return false;
  volverHastaSalir();
  return true;
}

/**
 * Closing a form that is a page of its own (X, «Cancelar», Escape): back to the screen it was opened from, or `reemplazar`
 * (which must REPLACE this entry) when nothing is behind. Never a new entry: «atrás» would open the closed form again.
 */
export function cerrarPaginaDeFormulario(reemplazar: () => void): void {
  if (soltarCapas(() => cerrarPaginaDeFormulario(reemplazar))) return;
  if (volverPorFlechaDeCabecera()) return;
  // The unsaved-changes guard has its own entry on top of the page: replacing that one would leave the form underneath.
  if (!(window.history.state as Record<string, unknown> | null)?.ccrUnsavedGuard) { reemplazar(); return; }
  window.addEventListener("popstate", () => reemplazar(), { once: true });
  window.history.back();
}

// MI PANEL OPENED FROM ANOTHER SCREEN (owner 2026-12-22: «Preparar cotización» in a request, then «←», did not return to
// the request). The panel's arrow only knew its own sections. The entry the panel was opened on is noted by its depth: on
// that entry the arrow is a step back to where the person was. Sections opened later inside the panel sit deeper and keep
// their own way up. Forms that end in the panel and the sign-in steps are never a place to return to.
const RUTA_SIN_REGRESO = /^(?:\/(?:es|en))?\/(?:login|registro|olvide-contrasena|continuar-perfil|verificacion|cotizar|publicar-solicitud|dashboard(?!\/pro(?:[/?]|$)))(?:[/?]|$)|\/(?:publicar|editar)(?:[/?]|$)/;
let llegadaAlPanel: number | null = null;
export function anotarLlegadaAlPanel(): void {
  const n = nDeEstaEntrada();
  let antes = rutaAnterior();
  // An address that only forwards here (/cotizar → «Nueva cotización») is noted in the trail but has no history entry of its
  // own: what is really behind is the screen before it (the trail holds more screens than the history has).
  const pila = leerPila();
  if (n !== null && pila.length - 1 > n && antes && RUTA_SIN_REGRESO.test(antes) && pila[pila.length - 2] === antes) antes = pila[pila.length - 3] ?? null;
  llegadaAlPanel = n !== null && n > 0 && !!antes && !RUTA_SIN_REGRESO.test(antes) ? n : null;
}
/** Goes back to the screen Mi panel was opened from; false when this is not the entry it was opened on. */
export function volverAlOrigenDelPanel(): boolean {
  if (llegadaAlPanel === null || nDeEstaEntrada() !== llegadaAlPanel || !hayPantallaAnterior()) return false;
  volverHastaSalir();
  return true;
}
