/**
 * What a signed-in person has half written (a request, a proposal), so that reloading the page does not lose it. Only in this tab, only for the
 * account that wrote it, and never an identification or a phone. Without an account there is another one, that survives signing in
 * (borrador-sin-sesion.ts).
 */
const VIGENCIA_MS = 48 * 60 * 60 * 1000;
const llave = (que: string) => `ccr:a-medias:${que}`;

export function guardarAMedias(que: string, cuenta: string | null | undefined, datos: unknown): void {
  if (!cuenta) return;
  try { window.sessionStorage.setItem(llave(que), JSON.stringify({ cuenta, ts: Date.now(), datos })); } catch { /* without storage it stays in memory */ }
}

export function leerAMedias<T>(que: string, cuenta: string | null | undefined): T | null {
  if (!cuenta || typeof window === "undefined") return null;
  try {
    const { cuenta: de, ts, datos } = JSON.parse(window.sessionStorage.getItem(llave(que)) ?? "{}") as { cuenta?: string; ts?: number; datos?: T };
    return de === cuenta && ts && Date.now() - ts < VIGENCIA_MS && datos ? datos : null;
  } catch { return null; }
}

export function olvidarAMedias(que: string): void {
  try { window.sessionStorage.removeItem(llave(que)); } catch { /* nothing was kept */ }
}
