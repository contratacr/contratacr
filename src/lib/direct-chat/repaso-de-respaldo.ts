// Mensajes open with no realtime at all (docs/infra/mensajes-repaso-de-respaldo.md). When the site's own channel is off or failing AND the
// Supabase channel has not joined, an open inbox had no clock: a new message appeared only on coming back to the tab or when a channel joined.
// This is a clock for that case alone: while both are down and the tab is visible it reads again every 30 s, and it stops the moment one joins
// (joining reads on its own). It reads through the usual quiet reads, so a tick can neither repeat nor lose a message. Off unless
// CHAT_FALLBACK_POLL=1: the server then writes the mark in the page ([locale]/layout.tsx).

export const REPASO_DE_RESPALDO_MS = 30_000;
export const MARCA_DE_REPASO = "ccr-chat-repaso";

/** Server: the switch, off unless it is exactly "1". */
export const repasoDeRespaldoEnServidor = (env: Record<string, unknown> = process.env) => env.CHAT_FALLBACK_POLL === "1";
/** Browser: whether the server wrote the mark in this page. */
export function repasoDeRespaldoEncendido(): boolean {
  if (typeof document === "undefined") return false;
  return document.querySelector?.(`meta[name="${MARCA_DE_REPASO}"]`)?.getAttribute("content") === "1";
}

/** The Supabase channel, by the state the inbox keeps of it (`ccr:chat-realtime`, in lower case): joined or not. */
export const sinCanales = (canalDeSupabaseACargo: boolean, estado: string) => canalDeSupabaseACargo && estado !== "subscribed";

type Partes = {
  ms?: number;
  visible?: () => boolean;
  poner?: (hacer: () => void, ms: number) => unknown;
  quitar?: (reloj: unknown) => void;
  /** Tells when the tab is shown or hidden; returns how to stop listening. */
  alCambiarLaVista?: (hacer: () => void) => () => void;
};

/**
 * The clock. `caido(true)` while neither channel is up, `caido(false)` when one is; `parar()` when the inbox goes.
 * It runs only while both are down and the tab is visible. Hidden, it stops; shown again, it starts from zero, because coming back
 * already reads at once (APP_RESUME_EVENT) and a tick right after would read the same thing twice.
 */
export function repasoDeRespaldo(leer: () => void, partes: Partes = {}) {
  const ms = partes.ms ?? REPASO_DE_RESPALDO_MS;
  const visible = partes.visible ?? (() => document.visibilityState === "visible");
  const poner = partes.poner ?? ((hacer, cada) => window.setInterval(hacer, cada));
  const quitar = partes.quitar ?? ((reloj) => window.clearInterval(reloj as number));
  const escuchar = partes.alCambiarLaVista ?? ((hacer) => { document.addEventListener("visibilitychange", hacer); return () => document.removeEventListener("visibilitychange", hacer); });
  let abajo = false, parado = false, reloj: unknown = null;
  const corre = () => abajo && !parado && visible();
  const ajustar = () => {
    if (corre() && reloj === null) reloj = poner(() => { if (corre()) leer(); }, ms);
    else if (!corre() && reloj !== null) { quitar(reloj); reloj = null; }
  };
  const soltar = escuchar(ajustar);
  return {
    caido(valor: boolean) { abajo = valor; ajustar(); },
    parar() { parado = true; ajustar(); soltar(); },
  };
}
