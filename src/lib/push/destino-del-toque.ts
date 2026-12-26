/**
 * EL TOQUE EN UN AVISO DEL TELÉFONO (push-token-manager.tsx). Abre el destino una sola vez, también si la app arrancó
 * con ese toque o si primero hay que iniciar sesión.
 */
const PENDIENTE = "ccr:pending-push-url";
const ATENDIDOS = "ccr:push-opened";
/** Pasado este tiempo la persona ya está en otra cosa: iniciar sesión no la lleva a un aviso viejo. */
const VIGENCIA_MS = 10 * 60 * 1000;

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type DestinoPendiente = { href: string; en: number; abierto: boolean };

/** Ruta de la app, sin idioma (el enrutador pone el de la app). Nada de otros sitios. */
export function normalizePushUrl(rawUrl: unknown) {
  if (typeof rawUrl !== "string" || !/^\/(?![/\\])/.test(rawUrl)) return null;
  const ruta = rawUrl.replace(/^\/(es|en)(?=[/?#]|$)/, "");
  return ruta.startsWith("/") ? ruta : `/${ruta}`;
}

/** Cada envío tiene su número. Android vuelve a entregar el mismo toque cuando recrea la pantalla. */
export function numeroDelEnvio(aviso: { id?: unknown; data?: unknown } | null | undefined, plataforma: string): string | null {
  const data = (aviso?.data ?? {}) as Record<string, unknown>;
  const id = data["google.message_id"] ?? data["gcm.message_id"] ?? (plataforma === "android" ? aviso?.id : null);
  return typeof id === "string" && id ? id : null;
}

/** True la primera vez que se toca ese envío. */
export function atenderToque(almacen: Almacen, envio: string | null): boolean {
  if (!envio) return true;
  try {
    const guardados = JSON.parse(almacen.getItem(ATENDIDOS) ?? "[]") as unknown;
    const lista = Array.isArray(guardados) ? guardados.filter((x): x is string => typeof x === "string") : [];
    if (lista.includes(envio)) return false;
    almacen.setItem(ATENDIDOS, JSON.stringify([...lista, envio].slice(-20)));
  } catch { /* sin almacenamiento se abre igual */ }
  return true;
}

export function guardarDestino(almacen: Almacen, href: string, abierto = false, ahora = Date.now()) {
  try { almacen.setItem(PENDIENTE, JSON.stringify({ href, en: ahora, abierto })); } catch { /* idem */ }
}
export function olvidarDestino(almacen: Almacen) {
  try { almacen.removeItem(PENDIENTE); } catch { /* idem */ }
}
export function destinoPendiente(almacen: Almacen, ahora = Date.now()): DestinoPendiente | null {
  try {
    const guardado = JSON.parse(almacen.getItem(PENDIENTE) ?? "null") as Partial<DestinoPendiente> | null;
    const href = normalizePushUrl(guardado?.href);
    if (href && typeof guardado?.en === "number" && ahora - guardado.en < VIGENCIA_MS) return { href, en: guardado.en, abierto: guardado.abierto === true };
  } catch { /* lo que guardaba la versión anterior no era JSON */ }
  olvidarDestino(almacen);
  return null;
}

/** La pantalla ya es ese destino (con lo que le agregue el inicio de sesión o la barra). */
export function yaEstaEn(href: string, actual: { pathname: string; search: string }): boolean {
  const destino = new URL(href, "https://contratacr.com");
  const sinIdioma = (ruta: string) => ruta.replace(/^\/(es|en)(?=\/|$)/, "") || "/";
  if (sinIdioma(actual.pathname) !== destino.pathname) return false;
  const params = new URLSearchParams(actual.search);
  return [...destino.searchParams].every(([clave, valor]) => params.get(clave) === valor);
}

/**
 * Qué hacer con el destino guardado: abrirlo, esperar a que inicie sesión, u olvidarlo porque ya está abierto. Sin
 * sesión se abre una vez (la pantalla pide entrar y vuelve ahí); al entrar solo se abre de nuevo si quedó en otra parte.
 */
export function pasoDelDestino(pendiente: DestinoPendiente, conSesion: boolean, actual: { pathname: string; search: string }): "abrir" | "esperar" | "olvidar" {
  if (yaEstaEn(pendiente.href, actual)) return "olvidar";
  return conSesion || !pendiente.abierto ? "abrir" : "esperar";
}
