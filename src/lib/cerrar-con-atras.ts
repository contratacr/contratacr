import { onPopstateFirst } from "@/lib/popstate-first";

/**
 * ONE OWNER FOR THE HISTORY ENTRIES THAT DO NOT CHANGE THE ADDRESS: an open photo, a window, a form step by step.
 *
 * Whoever opens something declares its PATH (`camino`): [0] for a photo or a one-screen window, [0, 1, 2] for a form on
 * its third step, [0 … 6, 3] for step 3 opened with «Editar» from the review. This file makes the history match it, one
 * entry per element, so the browser's back, the phone's gesture and the form's own arrow are the same single step:
 *  - the component only changes its step; it never touches the history;
 *  - back tells it which step to show, or `null` when there is nothing left (close);
 *  - when it closes, all its entries leave in one jump, and what was going to open waits for that jump (`trasHistorial`).
 * A form that IS the page (`pagina`) uses the page's own entry for its first step: back from it leaves the page.
 *
 * Every entry carries `ccrCapa` = how many of these entries it sits above the page's own one. That number, kept by the
 * browser, is what recognises leftovers: after a reload, or coming back from another page, nobody owns them and they are
 * skipped, so no back ever «does nothing».
 *
 * THE IPHONE TAKES TWO STEPS from an entry the page added on its own. WebKit's back (its swipe, Safari's arrow) skips an
 * entry added more than 10 s after the person's last tap or key, AND the one under it (measured on iOS 26.5, 2026-12-24;
 * scrolling and the swipe itself do not count as a tap). So there an entry is only added with a recent tap: after a reload
 * the entries still ahead in the history are walked again, and otherwise ours waits for the next tap.
 */
export const MARCA_CAPA = "ccrCapa";
/** Marks that belong to one entry of someone else: never copied to ours. */
const MARCAS_AJENAS = ["ccrUnsavedGuard", "ccrPasoInterno", "ccrPantallaDelPanel", "ccrDesdePasos", "ccrGuia", "ccrDesdeGuia", "__ccrNativeBackRoot"];

type Capa = {
  /** Depth of the entry of its first step. */
  desde: number;
  pagina: boolean;
  sigueDireccion: boolean;
  /** The page behind is not locked: the browser keeps restoring its height itself. */
  fondoSuelto: boolean;
  /** The next page takes this entry (see `entregar`). */
  entregada: boolean;
  /** Steps that have an entry (forward ones included) and the one on screen; -1: back already closed it. */
  entradas: number[];
  i: number;
  camino: number[];
  /** Address underneath when it opened. */
  direccion: string;
  alVolver: (paso: number | null) => void;
  viva: boolean;
  /** Asked to close: wait for the answer (it may ask «¿salir sin guardar?» and stay). */
  cerrando: boolean;
};
type Viaje = { destino: number; direccion: string; reloj: number; empujada?: { estado: unknown; url: string } };

let capas: Capa[] = [];
let viaje: Viaje | null = null;
let programado = false;
let ultima = 0;
let propia = false;
const esperan: (() => void)[] = [];
/** Waiting for the page to be left with nothing open (cuandoNoHayaCapas). */
const sinCapas: (() => void)[] = [];
/** Lowest entry of a layer that closed on top of another one that stays open. */
let sobra: number | null = null;
let restauracion: ScrollRestoration | null = null;
/** Our entries still ahead in the history after leaving them behind (a reload, a return from another page). */
let adelante: { hasta: number; direccion: string } | null = null;
const TOQUE_VALE_MS = 8_000;
const pideToque = typeof window !== "undefined" && "GestureEvent" in window;
let ultimoToque = -Infinity;
let esperaToque = false;
if (pideToque) {
  const anotar = (evento: Event) => {
    if (!evento.isTrusted || (evento.type === "touchend" && !(navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive)) return;
    ultimoToque = performance.now();
    // After this tap's own handlers: it may be closing the window or leaving the page.
    if (esperaToque) window.setTimeout(() => { if (esperaToque) { esperaToque = false; programar(); } }, 0);
  };
  for (const tipo of ["click", "keydown", "touchend"]) window.addEventListener(tipo, anotar, { capture: true, passive: true });
}
/**
 * A layer whose controls rewrite the address while it is open (the «Filtros» sheet): the page's own entry, underneath,
 * still has the address it opened with. On the way out it receives the last one, in the same task and before Next hears
 * the traversal, so nothing is asked again and no filter is lost. `base`: that entry's address (null: any, after a reload).
 */
let seguida: { base: string | null; ultima: { estado: unknown; url: string } | null } | null = null;

const objeto = (estado: unknown): Record<string, unknown> => (estado && typeof estado === "object" ? (estado as Record<string, unknown>) : {});
const profundidadDe = (estado: unknown): number => {
  const n = objeto(estado)[MARCA_CAPA];
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0;
};
const profundidad = () => profundidadDe(window.history.state);
const sinHash = (href: string) => href.split("#")[0];

/** The page behind a dialog may be locked (position: fixed): the browser must not «restore» its height as 0. */
function sinRestaurarAltura() {
  if (restauracion !== null || !("scrollRestoration" in window.history)) return;
  restauracion = window.history.scrollRestoration;
  window.history.scrollRestoration = "manual";
}
function restaurarModo() {
  if (restauracion === null) return;
  window.setTimeout(() => {
    if (restauracion === null || capas.length > 0 || viaje) return;
    window.history.scrollRestoration = restauracion;
    restauracion = null;
  }, 300);
}

/** Our own silent move to depth `destino`. history.go() is asynchronous: nothing else moves until it lands. */
function viajar(destino: number, desde = profundidad()) {
  const reloj = window.setTimeout(() => { viaje = null; ultima = profundidad(); terminar(); }, 1500);
  viaje = { destino, direccion: (destino === 0 && seguida?.base) || sinHash(window.location.href), reloj };
  window.history.go(destino - desde);
}
function terminar() {
  if (viaje || programado) return;
  restaurarModo();
  // One at a time: each may place its own entries, and the next one goes on top of them.
  while (esperan.length > 0 && !viaje && !programado) esperan.shift()!();
  if (capas.length === 0 && !viaje && !programado && profundidad() === 0) for (const avisar of sinCapas.splice(0)) avisar();
}
function programar() {
  if (programado) return;
  programado = true;
  queueMicrotask(() => { programado = false; ajustar(); terminar(); });
}

/** The state on screen without the marks that belong to its entry. */
function estadoSinMarcas(): Record<string, unknown> {
  const estado = { ...objeto(window.history.state) };
  for (const clave of MARCAS_AJENAS) delete estado[clave];
  delete estado[MARCA_CAPA];
  return estado;
}

/** Back on the page's own entry: it gets the address its layer left. True when it changed. */
function ponerSeguida(): boolean {
  const pendiente = seguida;
  if (!pendiente || profundidad() > 0) return false;
  seguida = null;
  const aqui = sinHash(window.location.href);
  if (!pendiente.ultima || (pendiente.base !== null && pendiente.base !== aqui) || sinHash(pendiente.ultima.url) === aqui) return false;
  window.history.replaceState(pendiente.ultima.estado, "", pendiente.ultima.url);
  return true;
}

function empujar() {
  const estado = estadoSinMarcas();
  estado[MARCA_CAPA] = profundidad() + 1;
  propia = true;
  try { window.history.pushState(estado, ""); } finally { propia = false; }
  adelante = null;
  ultima = profundidad();
}

/** Makes the history match what is open. Runs again after every silent move until there is nothing to change. */
function ajustar() {
  if (viaje || saleElDocumento) return;
  const capa = capas[capas.length - 1];
  const d = profundidad();
  const quitar = sobra;
  if (!capa) { sobra = null; if (d > 0) { adelante = { hasta: d, direccion: sinHash(window.location.href) }; viajar(0); } return; }
  if (capa.cerrando) return;
  sobra = null;
  if (quitar !== null && capa.i >= 0 && quitar > capa.desde && d >= quitar) { viajar(capa.desde + capa.i); return; }
  let comun = 0;
  while (comun <= capa.i && comun < capa.camino.length && capa.entradas[comun] === capa.camino[comun]) comun += 1;
  if (comun <= capa.i) {
    const fin = capa.desde + capa.i;
    dejar(capa, comun - 1);
    if (d !== capa.desde + capa.i && fin >= capa.desde) viajar(capa.desde + capa.i);
    if (viaje) return;
  }
  // An entry of a layer that already closed is still under the first step of this one.
  if (capa.i < 0 && d >= capa.desde) { viajar(capa.desde - 1); return; }
  if (comun === capa.camino.length) return;
  const faltan = capa.camino.slice(comun);
  const sinToque = pideToque && performance.now() - ultimoToque > TOQUE_VALE_MS;
  if (sinToque && !(adelante && d + faltan.length <= adelante.hasta && adelante.direccion === sinHash(window.location.href))) { esperaToque = true; return; }
  if (!capa.fondoSuelto) sinRestaurarAltura();
  capa.entradas.length = capa.i + 1;
  if (capa.sigueDireccion && d === 0) seguida = { base: capa.direccion, ultima: null };
  if (sinToque) { capa.entradas.push(...faltan); capa.i += faltan.length; viajar(d + faltan.length); return; }
  for (const paso of faltan) { empujar(); capa.entradas.push(paso); capa.i += 1; }
}

/** The layer is now on its entry `i`. An edited step (out of sequence) that was left behind stops existing for «adelante». */
function dejar(capa: Capa, i: number) {
  capa.i = i;
  const fuera = capa.entradas.findIndex((paso, k) => k > i && paso !== k);
  if (fuera >= 0) capa.entradas.length = fuera;
}

onPopstateFirst((evento) => {
  const d = profundidad();
  const antes = ultima;
  ultima = d;
  const aqui = sinHash(window.location.href);
  const repuesta = ponerSeguida();
  if (viaje) {
    const { destino, direccion, reloj, empujada } = viaje;
    window.clearTimeout(reloj);
    viaje = null;
    if (empujada) {
      // Another page opened while we were tidying up: the jump undid it. It goes back on top, where it belongs.
      evento.stopImmediatePropagation();
      window.history.pushState(empujada.estado, "", empujada.url);
      capas = [];
      programar();
      return;
    }
    programar();
    if (d === destino && (repuesta || aqui === direccion)) { evento.stopImmediatePropagation(); return; }
  }
  if (d === 0) adelante = null;
  if (capas.length === 0) { if (d > 0) programar(); return; }
  if (new URL(capas[0].direccion).pathname !== window.location.pathname) {
    // Another page: it is going away with everything on it, and everyone else must hear it.
    const abiertas = capas;
    capas = [];
    // A form that IS the page is not told to close: its «close» is leaving the page, and that would be a second step back.
    for (const capa of abiertas.reverse()) { capa.viva = false; if (!capa.pagina) capa.alVolver(null); }
    if (d > 0) programar();
    restaurarModo();
    return;
  }
  for (const capa of [...capas].reverse()) {
    const i = d - capa.desde;
    if (i === capa.i) return;
    if (aqui === capa.direccion) evento.stopImmediatePropagation();
    if (i >= capa.entradas.length) {
      // Forward onto an entry that no longer means anything. (Not forward: someone else's entry above ours was consumed.)
      if (d > antes) viajar(capa.desde + capa.i);
      return;
    }
    if (i >= 0) {
      dejar(capa, i);
      capa.camino = capa.entradas.slice(0, i + 1);
      capa.alVolver(capa.entradas[i]);
      return;
    }
    capa.i = -1;
    capa.entradas = [];
    capa.cerrando = true;
    capa.alVolver(null);
    // Still open (it asked before losing changes): it gets its entries again.
    window.setTimeout(() => { capa.cerrando = false; if (capa.viva) programar(); }, 200);
  }
});

export type CapaAbierta = {
  /** The path changed (another step). */
  poner: (camino: number[]) => void;
  /** Closed, for any reason. Safe to call twice. */
  cerrar: () => void;
  /**
   * The next page opens from inside this layer (a link of the phone menu) and takes its entry instead of being added
   * after it. The iPhone keeps a picture of the screen at the moment an entry is added and shows it during the back swipe:
   * stepping back first and then adding the page took that picture with the menu still on screen (owner 2026-12-31).
   * Until that page arrives the layer is as before; `cerrar` still takes its entry out.
   */
  entregar: () => void;
};

/**
 * Called by the history wrapper before a push to another address. True: that write replaces the entry on screen, which was
 * handed over by its layer (`entregar`); the layer is closed.
 */
export function tomaEntradaEntregada(): boolean {
  const capa = capas[0];
  if (capas.length !== 1 || !capa.entregada || capa.i !== 0 || viaje || profundidad() !== capa.desde || capa.desde !== 1) return false;
  // The layer rewrote the address while open (the menu's language button): only a step back puts it on the page's entry.
  if (seguida?.ultima && sinHash(seguida.ultima.url) !== capa.direccion) return false;
  seguida = null;
  adelante = null;
  capa.viva = false;
  capas = [];
  programar();
  return true;
}

/** `alVolver` receives the step to show, or `null` when back closed it. */
export function abrirCapa({ camino, pagina = false, sigueDireccion = false, fondoSuelto = false, alVolver }: { camino: number[]; pagina?: boolean; sigueDireccion?: boolean; fondoSuelto?: boolean; alVolver: (paso: number | null) => void }): CapaAbierta {
  const capa: Capa = { desde: 0, pagina, sigueDireccion, fondoSuelto, entregada: false, entradas: [], i: -1, camino, direccion: "", alVolver, viva: true, cerrando: false };
  // Deferred: the effect React runs twice in development never leaves an extra entry, and the entries of a window that
  // has just closed (or of the document before a reload) are gone before ours are placed.
  const colocar = () => {
    if (!capa.viva) return;
    capa.direccion = sinHash(window.location.href);
    const debajo = capas[capas.length - 1];
    // On top of an open layer, above its entry; otherwise above the page itself.
    const base = debajo ? profundidad() : 0;
    capa.desde = pagina ? base : base + 1;
    if (pagina) { capa.entradas = [capa.camino[0]]; capa.i = 0; }
    capas.push(capa);
    programar();
  };
  queueMicrotask(() => {
    if (!capa.viva) return;
    if (capas.length === 0 && !viaje && profundidad() > 0) viajar(0);
    trasHistorial(colocar);
  });
  return {
    poner(nuevo) { capa.camino = nuevo; if (capas.includes(capa)) programar(); },
    cerrar() {
      if (!capa.viva) return;
      capa.viva = false;
      if (!capas.includes(capa)) return;
      capas = capas.filter((c) => c !== capa);
      if (capa.i >= 0) sobra = Math.min(sobra ?? capa.desde, capa.desde);
      programar();
    },
    entregar() { if (capa.viva) capa.entregada = true; },
  };
}

/** Runs `luego` once the history is settled (at once when nothing is moving). */
export function trasHistorial(luego: () => void) {
  if (!viaje && !programado) luego(); else esperan.push(luego);
}

/** Whether something here owns the entry on screen (the unsaved-changes guard then leaves «atrás» to it). */
export function hayCapaAbierta(): boolean {
  return capas.length > 0 && capas[capas.length - 1].i >= 0 && !capas[capas.length - 1].pagina;
}

/**
 * Runs `luego` once, when nothing here owns an entry any more and the page is back on its own one. For the unsaved-changes
 * guard: changes made INSIDE an open window could not place its sentinel (the window's entry was on top); it goes in when
 * the window closes, or back would leave the page without asking. Returns how to stop waiting.
 */
export function cuandoNoHayaCapas(luego: () => void): () => void {
  sinCapas.push(luego);
  return () => { const i = sinCapas.indexOf(luego); if (i >= 0) sinCapas.splice(i, 1); };
}

/** An arrow is about to leave the page: every entry of the page leaves first. False when there was none. */
export function soltarCapas(luego: () => void): boolean {
  if (typeof window === "undefined") return false;
  // The page is being left on purpose. Nothing may be put back on top: neither the entry of a form that had just asked
  // «¿Salir sin guardar?» (it returns 200 ms later), nor the sentinel of the unsaved guard. Either one, added while this
  // exit was on its way, left the person on the form («Publicar empleo», 2026-12-24).
  for (const capa of capas) capa.viva = false;
  capas = [];
  sinCapas.length = 0;
  if (profundidad() === 0 && !viaje) return false;
  esperan.push(luego);
  programar();
  return true;
}

/**
 * Called by the history wrapper (volver-por-historial.ts) on every write. A replace keeps the depth of its entry (Next
 * rewrites the current one with only its own fields); a push to another address starts at 0; one to the same address
 * (another guard's sentinel) sits one above.
 */
export function marcarEntrada(tipo: "push" | "replace", estado: unknown, mismaDireccion: boolean, url: string): unknown {
  if (propia) return estado;
  const d = profundidad();
  if (tipo === "push" && viaje && !mismaDireccion) viaje.empujada = { estado, url };
  const n = tipo === "replace" ? d : mismaDireccion && d > 0 ? d + 1 : 0;
  if (tipo === "push") { ultima = n; adelante = null; }
  // Noted once written: it is what the page's own entry must say when the layer goes.
  if (tipo === "replace" && seguida && d > 0) {
    const de = seguida;
    queueMicrotask(() => { if (seguida === de && profundidad() > 0) de.ultima = { estado: estadoSinMarcas(), url: window.location.href }; });
  }
  if (!estado || typeof estado !== "object" || (n === 0 && !(MARCA_CAPA in estado))) return estado;
  const copia: Record<string, unknown> = { ...(estado as Record<string, unknown>) };
  if (n > 0) copia[MARCA_CAPA] = n; else delete copia[MARCA_CAPA];
  return copia;
}

// A NEW DOCUMENT IS ON ITS WAY (a window that closes and, in the same tap, sends the person to another page with
// location.assign: «bloquear» → the list, a confirmation → sign-in). A step back in the history cancels a navigation that
// has not arrived yet, so taking our entry out at that moment left the person where they were. While the document is
// leaving nothing is moved: the entry stays behind and is skipped like any other leftover when the person comes back. If
// the page is still here (the «navigation» was a download, or opened another app such as WhatsApp), the history is tidied
// when the person comes back to it, or after a wait no real navigation lasts.
// Only where the browser tells (Navigation API); elsewhere such callers release the entry first (`soltar`).
const ESPERA_DEL_DOCUMENTO = 20_000;
let saleElDocumento = 0;
if (typeof window !== "undefined") {
  const seQuedo = () => { window.clearTimeout(saleElDocumento); saleElDocumento = 0; programar(); };
  const navegacion = (window as unknown as { navigation?: EventTarget }).navigation;
  navegacion?.addEventListener?.("navigate", (evento) => {
    const e = evento as Event & { hashChange?: boolean; navigationType?: string; downloadRequest?: string | null; destination?: { sameDocument?: boolean; url?: string } };
    if (e.hashChange || e.downloadRequest != null || e.destination?.sameDocument !== false) return;
    if ((e.navigationType !== "push" && e.navigationType !== "replace") || !/^https?:/i.test(e.destination.url ?? "")) return;
    window.clearTimeout(saleElDocumento);
    saleElDocumento = window.setTimeout(seQuedo, ESPERA_DEL_DOCUMENTO);
  });
  // Back from the page cache: that navigation is over, and no popstate tells about the entry it left on top.
  window.addEventListener("pageshow", (evento) => { if (saleElDocumento || (evento as PageTransitionEvent).persisted) seQuedo(); });
  // Back from the other app the link opened: the page never left.
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (saleElDocumento && document.visibilityState === "visible") seQuedo(); });
}

// Reloaded with something open: nobody owns those entries any more. They leave before the page draws its own.
// The browser forgets history.state when the reloaded page answers with another opener policy (a profile opened by its long
// address and reloaded by its short one), so the depth is also noted for this tab when the page goes away.
const CLAVE_RECARGA = "ccr:capas-al-salir";
function profundidadAlCargar(): number {
  const d = profundidad();
  try {
    const nota = JSON.parse(sessionStorage.getItem(CLAVE_RECARGA) ?? "null") as { url?: string; d?: number } | null;
    sessionStorage.removeItem(CLAVE_RECARGA);
    const carga = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (d === 0 && window.history.state === null && carga?.type === "reload" && nota?.url === sinHash(window.location.href)) return nota.d ?? 0;
  } catch { /* no storage: the mark of the entry decides */ }
  return d;
}
if (typeof window !== "undefined" && window.history) {
  ultima = profundidadAlCargar();
  if (ultima > 0) {
    adelante = { hasta: ultima, direccion: sinHash(window.location.href) };
    seguida = { base: null, ultima: { estado: estadoSinMarcas(), url: sinHash(window.location.href) } };
    viajar(0, ultima);
  }
  window.addEventListener("pagehide", () => {
    try { if (profundidad() > 0) sessionStorage.setItem(CLAVE_RECARGA, JSON.stringify({ url: sinHash(window.location.href), d: profundidad() })); } catch { /* no storage */ }
  });
}
