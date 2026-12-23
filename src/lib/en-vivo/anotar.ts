// Lado del Worker principal del contador en vivo (cloudflare-worker.js). Decide qué petición es una persona abriendo una
// página, la guarda unos segundos en la memoria del isolate y manda el grupo al Durable Object por detrás (waitUntil).
// Nunca espera ni lanza: sin el binding EN_VIVO, o si el contador falla, el sitio responde igual y esa visita no se cuenta.
import { COOKIE_ADMIN_EXCLUDED, COOKIE_SIN_ANALITICA, esPeticionAutomatizada } from "../analytics/trafico-automatizado";
import { webDeviceCategory } from "../analytics/platform";
import type { ResumenEnVivo, Visita } from "./contador";

type ContadorRemoto = { anotar(visitas: Visita[]): Promise<void>; resumen(): Promise<ResumenEnVivo> };
export type EnlaceEnVivo = { idFromName(nombre: string): unknown; get(id: unknown, opciones?: { locationHint?: string }): ContadorRemoto };
type Contexto = { waitUntil(p: Promise<unknown>): void };

const ESPERA_MS = 5_000;
/** Si la petición que iba a enviar el grupo se cortó, otra lo toma después de este tiempo. */
const ENVIO_VENCIDO_MS = 20_000;
const MAX_GRUPO = 1_000;
const SIN_PAGINA = /^\/(?:api|auth|_next|_pro|_vercel|cdn-cgi|\.well-known)(?:\/|$)|\/(?:opengraph|twitter)-image(?:-[\w-]+)?\/?$|\.[a-z0-9]{2,11}$/i;

let grupo = new Map<string, Visita>();
let envioDesde = 0;

/** Un solo objeto para todos los centros de datos; cerca de Costa Rica (este de Norteamérica). */
export function contadorEnVivo(enlace: EnlaceEnVivo): ContadorRemoto {
  return enlace.get(enlace.idFromName("sitio"), { locationHint: "enam" });
}

function tieneCookie(cookies: string | null, nombre: string): boolean {
  return (cookies ?? "").split(";").some((parte) => parte.trim() === `${nombre}=1`);
}

/** Una página abierta de verdad: documento del navegador o navegación dentro de la app (RSC), nunca una precarga ni un bot. */
export function esVisitaDePagina(request: Request): boolean {
  const h = request.headers;
  if (request.method !== "GET" || SIN_PAGINA.test(new URL(request.url).pathname)) return false;
  if (h.has("next-router-prefetch") || h.has("next-router-segment-prefetch")) return false;
  if (/prefetch|prerender|preview/i.test(`${h.get("sec-purpose") ?? ""} ${h.get("purpose") ?? ""} ${h.get("x-purpose") ?? ""} ${h.get("x-moz") ?? ""}`)) return false;
  if (h.get("rsc") !== "1") {
    const destino = h.get("sec-fetch-dest");
    if (destino ? destino !== "document" : !(h.get("accept") ?? "").includes("text/html")) return false;
  }
  const agente = h.get("user-agent");
  const cookies = h.get("cookie");
  // Las mismas exclusiones de las estadísticas: robots, pruebas automáticas y navegadores de administradores.
  return !!agente && !tieneCookie(cookies, COOKIE_ADMIN_EXCLUDED)
    && !esPeticionAutomatizada(tieneCookie(cookies, COOKIE_SIN_ANALITICA) ? "1" : null, agente);
}

/** IPv6: el teléfono cambia la segunda mitad de su dirección cada cierto tiempo; la red es la primera. */
function redDe(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [inicio, fin] = ip.split("::");
  const a = inicio ? inicio.split(":") : [];
  const b = fin ? fin.split(":") : [];
  const completa = ip.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return completa.slice(0, 4).join(":");
}

export function visitaDe(request: Request): Visita | null {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip || !esVisitaDePagina(request)) return null;
  const agente = (request.headers.get("user-agent") ?? "").slice(0, 400);
  return { clave: `${redDe(ip)}|${agente}`, telefono: webDeviceCategory(agente) === "mobile" };
}

async function enviar(enlace: EnlaceEnVivo, esperaMs: number) {
  await new Promise((resolve) => setTimeout(resolve, esperaMs));
  const visitas = [...grupo.values()];
  grupo = new Map();
  envioDesde = 0;
  if (visitas.length) await contadorEnVivo(enlace).anotar(visitas);
}

/** Se llama con la respuesta ya lista. Un error del sitio (4xx, 5xx, mantenimiento) no es alguien usando la app. */
export function anotarVisita(request: Request, response: Response, env: { EN_VIVO?: EnlaceEnVivo } | undefined, ctx: Contexto | undefined, esperaMs = ESPERA_MS): void {
  try {
    const enlace = env?.EN_VIVO;
    if (!enlace || !ctx || response.status >= 400) return;
    const visita = visitaDe(request);
    if (!visita) return;
    if (grupo.size < MAX_GRUPO) grupo.set(visita.clave, visita);
    const ahora = Date.now();
    if (envioDesde && ahora - envioDesde < ENVIO_VENCIDO_MS) return;
    envioDesde = ahora;
    ctx.waitUntil(enviar(enlace, esperaMs).catch(() => {}));
  } catch { /* el contador nunca afecta la página */ }
}
