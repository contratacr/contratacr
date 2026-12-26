import { createClient } from "@/lib/supabase/client";
import { watchTabInUse } from "@/lib/tab-in-use";
import { CIERRE, RUTA_TIEMPO_REAL, type Area, type Senal } from "./senales";

// The browser side of realtime in Durable Objects (docs/infra/tiempo-real-do.md): ONE WebSocket per person and tab for every
// area. It only says "this changed"; whoever listens reads again from the usual routes, so a signal that comes twice or late
// can neither repeat nor lose a message. When it does not open, `respaldo` hands over to the Supabase channel until it does.

/** Remounting the header on every screen does not close it. */
const SOLTAR_MS = 5_000;
/** A tab hidden for a moment (another app, a photo) keeps it; an open and silent channel costs nothing. */
const OCULTA_MS = 2 * 60_000;
const LATIDO_MS = 50_000;
const RESPUESTA_MS = 10_000;
const ABRIR_MS = 12_000;
/** Only a channel that lasted this long proves that opening works: before, a close counts as a failure and the wait keeps growing. */
const ESTABLE_MS = 30_000;
const ESPERAS_MS = [1_000, 4_000, 15_000, 60_000, 300_000, 600_000];
const FALLOS_PARA_RESPALDO = 2;
/** Away longer than this, what is on screen is read again even if the channel never closed: a sleeping phone may miss signals. */
const AUSENTE_MS = 30_000;

/** `respaldo`: use the Supabase channel meanwhile. */
export type EstadoDelCanal = "espera" | "abierto" | "respaldo";
type Oyente = {
  senal: (senal: Senal) => void;
  /** Read again: something may have been missed. `primera`: it is the first time the channel opens in this page. */
  alDia: (primera: boolean) => void;
  estado: (estado: EstadoDelCanal) => void;
};
type Canal = { oyentes: Set<Oyente>; estado: () => EstadoDelCanal; cerrar: () => void; soltar: ReturnType<typeof setTimeout> | null };

const canales = new Map<string, Canal>();

/** The server writes the areas in the page only when they are on ([locale]/layout.tsx). Off: false, and nothing here runs. */
export function areaEnCanal(area: Area): boolean {
  if (typeof document === "undefined" || typeof WebSocket === "undefined") return false;
  const areas = document.querySelector?.('meta[name="ccr-tiempo-real"]')?.getAttribute("content") ?? "";
  return areas.split(" ").includes(area);
}

function abrirCanalDe(userId: string): Canal {
  const oyentes = new Set<Oyente>();
  let estado: EstadoDelCanal = "espera";
  let ws: WebSocket | null = null;
  let turno = 0, fallos = 0, ultimoIntento = 0, ausenteDesde = 0;
  let abriendo = false, cerrado = false, abiertoAntes = false;
  const relojes = new Map<string, ReturnType<typeof setTimeout>>();
  const parar = (...cuales: string[]) => { for (const cual of cuales) { clearTimeout(relojes.get(cual)); relojes.delete(cual); } };
  const en = (cual: string, ms: number, hacer: () => void) => { parar(cual); relojes.set(cual, setTimeout(() => { relojes.delete(cual); hacer(); }, ms)); };
  const cambiar = (nuevo: EstadoDelCanal) => { if (nuevo === estado) return; estado = nuevo; for (const o of [...oyentes]) o.estado(nuevo); };
  const ponerAlDia = (primera = false) => { for (const o of [...oyentes]) o.alDia(primera); };

  /** Lets go of the socket, whatever its state; nothing it still says is heard. */
  const soltarSocket = (codigo = 1000) => {
    const viejo = ws;
    ws = null; abriendo = false; turno += 1;
    parar("abrir", "latido", "respuesta", "estable");
    if (viejo) try { viejo.close(codigo); } catch { /* already closed */ }
  };
  const reintentar = (ms: number) => en("reintento", ms, () => { if (activo()) abrir(); });
  const fallo = () => {
    soltarSocket();
    fallos += 1;
    if (fallos >= FALLOS_PARA_RESPALDO) cambiar("respaldo"); else if (estado === "abierto") cambiar("espera");
    reintentar(ESPERAS_MS[Math.min(fallos, ESPERAS_MS.length) - 1] * (0.75 + Math.random() / 2));
  };
  const probar = () => {
    if (!ws || ws.readyState === WebSocket.CONNECTING || relojes.has("respuesta")) return;
    try { ws.send("ping"); } catch { fallo(); return; }
    en("respuesta", RESPUESTA_MS, fallo);
  };
  const latir = () => en("latido", LATIDO_MS, () => { probar(); if (ws) latir(); });

  const abrir = () => {
    if (ws || abriendo || cerrado) return;
    parar("reintento");
    abriendo = true;
    ultimoIntento = Date.now();
    const mio = ++turno;
    // Also renews an expired token before the request leaves, and never opens the channel of another account that signed in meanwhile.
    void createClient().auth.getSession().then(({ data }) => data.session?.user.id === userId, () => false).then((esMia) => {
      if (mio !== turno) return;
      abriendo = false;
      if (!esMia) { fallo(); return; }
      let socket: WebSocket;
      try { socket = new WebSocket(`${location.protocol === "http:" ? "ws" : "wss"}://${location.host}${RUTA_TIEMPO_REAL}`); } catch { fallo(); return; }
      ws = socket;
      let desde = 0;
      en("abrir", ABRIR_MS, fallo);
      const terminado = (codigo: number) => {
        if (ws !== socket) return;
        const duro = desde > 0 && Date.now() - desde >= ESTABLE_MS;
        // The permission ended as planned: ask for another one, a little apart from the other tabs.
        if (duro && codigo === CIERRE.renovar) { soltarSocket(); cambiar("espera"); reintentar(Math.random() * 2_000); }
        else { if (duro) fallos = 0; fallo(); }
      };
      socket.onmessage = ({ data }) => {
        if (ws !== socket) return;
        if (data === "pong") { parar("respuesta"); return; }
        let mensaje: Senal | { tema: "canal"; que: string; persona?: string; codigo?: number };
        try { mensaje = JSON.parse(String(data)); } catch { return; }
        if (mensaje.tema !== "canal") { if (desde) for (const o of [...oyentes]) o.senal(mensaje); return; }
        if (mensaje.que === "fin") { terminado(mensaje.codigo ?? 0); return; }
        if (mensaje.persona !== userId) { fallo(); return; }
        desde = Date.now();
        parar("abrir");
        en("estable", ESTABLE_MS, () => { fallos = 0; });
        latir();
        cambiar("abierto");
        const primera = !abiertoAntes;
        abiertoAntes = true;
        ponerAlDia(primera);
      };
      socket.onclose = ({ code }) => terminado(code);
    });
  };

  const alUsarla = (enUso: boolean) => {
    if (!enUso) {
      ausenteDesde = Date.now();
      en("dormir", OCULTA_MS, () => { soltarSocket(); parar("reintento"); if (estado === "abierto") cambiar("espera"); });
      return;
    }
    parar("dormir");
    const ausente = ausenteDesde ? Date.now() - ausenteDesde : 0;
    ausenteDesde = 0;
    if (ws) { probar(); if (ausente > AUSENTE_MS) ponerAlDia(); return; }
    alVolver(); // opening again, or handing over to Supabase, is what tells to read
  };
  /** Something says it may work now: do not wait for the next turn, but never more often than this. */
  const alVolver = () => {
    if (ws || abriendo || !activo()) return;
    const espera = ultimoIntento + (fallos >= FALLOS_PARA_RESPALDO ? 60_000 : 5_000) - Date.now();
    if (espera <= 0) abrir(); else if (!relojes.has("reintento")) reintentar(espera);
  };
  const pestana = watchTabInUse(alUsarla);
  const activo = () => !cerrado && (pestana.inUse() || relojes.has("dormir"));
  window.addEventListener("online", alVolver);
  if (pestana.inUse()) abrir();

  return {
    oyentes, soltar: null, estado: () => estado,
    cerrar: () => {
      cerrado = true;
      pestana.stop();
      window.removeEventListener("online", alVolver);
      soltarSocket();
      parar(...relojes.keys());
    },
  };
}

/** Listens to this person's channel, opening it if it is the first. The state is told at once. Answers how to stop. */
export function escucharCanal(userId: string, oyente: Oyente): () => void {
  const canal = canales.get(userId) ?? abrirCanalDe(userId);
  canales.set(userId, canal);
  if (canal.soltar) { clearTimeout(canal.soltar); canal.soltar = null; }
  canal.oyentes.add(oyente);
  oyente.estado(canal.estado());
  return () => {
    canal.oyentes.delete(oyente);
    if (canal.oyentes.size || canal.soltar || canales.get(userId) !== canal) return;
    canal.soltar = setTimeout(() => { canales.delete(userId); canal.cerrar(); }, SOLTAR_MS);
  };
}
