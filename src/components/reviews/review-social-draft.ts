/**
 * Reseña sin sesión que sale a entrar con Google o Apple (dueño 2026-12-10,
 * como Yelp): se escribe primero, se guarda aquí justo antes de irse y al
 * volver con sesión se publica sola, una vez.
 *
 * Aparte de `borrador-sin-sesion` a propósito: aquel nunca publica solo y dura
 * 48 horas; este dura 30 minutos y vale para una sola ficha. Como aquel, va en
 * localStorage: el ida y vuelta de Google o Apple puede abrir otra pestaña.
 */
const CLAVE = "contratacr:review-social-draft";
const VIGENCIA_MS = 30 * 60 * 1000;

export type BorradorDeResena = {
  kind: "pro" | "place";
  /** El mismo `professionalId` de la caja (en un negocio, «lugar:<slug>»). */
  id: string;
  rating: number;
  comment: string;
  actionId: string;
  ts: number;
};

export function guardarResenaParaVolver(datos: Omit<BorradorDeResena, "actionId" | "ts">) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify({ ...datos, actionId: crypto.randomUUID(), ts: Date.now() }));
  } catch { /* sin almacenamiento: al volver la escribe otra vez */ }
}

/** El borrador de ESTA ficha. Uno de otra ficha, vencido o dañado se descarta. */
export function leerResenaParaVolver(id: string): BorradorDeResena | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE);
    if (!crudo) return null;
    const borrador = JSON.parse(crudo) as BorradorDeResena;
    if (borrador.id !== id || !(Date.now() - borrador.ts <= VIGENCIA_MS) || typeof borrador.comment !== "string") {
      borrarResenaParaVolver();
      return null;
    }
    return borrador;
  } catch {
    borrarResenaParaVolver();
    return null;
  }
}

export function borrarResenaParaVolver() {
  try { window.localStorage.removeItem(CLAVE); } catch { /* nada */ }
}

/** La misma página, en las reseñas. */
export function rutaDeRegresoALaResena(kind: BorradorDeResena["kind"]) {
  const url = new URL(window.location.href);
  url.searchParams.delete("pendingReview");
  if (kind === "pro") url.searchParams.set("tab", "resenas");
  return `${url.pathname}${url.search}#resenas`;
}
