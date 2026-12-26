import { areasEncendidas, type EnlaceTiempoReal } from "./areas-server";
import { RUTA_TIEMPO_REAL } from "./senales";

// The only way to a channel (cloudflare-worker.js). A Next route cannot answer a WebSocket, so the permission is asked first to
// GET /api/tiempo-real, with this same request's cookies and through the middleware and its second factor; only its 200 opens the
// person's own object. Whatever the browser writes in the address, the headers or the messages chooses nothing.
type Entorno = Record<string, unknown> & { TIEMPO_REAL?: EnlaceTiempoReal };
type Manejador = (request: Request, env: unknown, ctx: unknown) => Promise<Response>;

const cerrada = (status: number, de?: Response) => {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  for (const cookie of de?.headers.getSetCookie?.() ?? []) headers.append("Set-Cookie", cookie);
  return new Response(null, { status, headers });
};

/** Null: it is not a channel being opened, carry on. */
export async function abrirCanal(request: Request, env: Entorno | undefined, ctx: unknown, next: Manejador): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== RUTA_TIEMPO_REAL || request.headers.get("upgrade")?.toLowerCase() !== "websocket") return null;
  if (!env?.TIEMPO_REAL || !areasEncendidas(env).length) return cerrada(404);
  // Browsers always say where a WebSocket comes from, and send the cookies from any page: this stops the other pages.
  if (request.headers.get("origin") !== url.origin) return cerrada(403);
  try {
    const headers = new Headers(request.headers);
    for (const name of [...headers.keys()]) if (name === "upgrade" || name === "connection" || name.startsWith("sec-websocket-")) headers.delete(name);
    const permiso = await next(new Request(`${url.origin}${RUTA_TIEMPO_REAL}`, { headers }), env, ctx);
    if (permiso.status !== 200) return cerrada(permiso.status >= 400 ? permiso.status : 403, permiso);
    const { persona, vence, temas } = await permiso.json() as { persona?: unknown; vence?: unknown; temas?: unknown };
    if (typeof persona !== "string" || !persona || typeof vence !== "number" || !Array.isArray(temas) || !temas.length) return cerrada(403, permiso);
    const consulta = new URLSearchParams({ persona, vence: String(vence), temas: temas.join(",") });
    const canal = await env.TIEMPO_REAL.get(env.TIEMPO_REAL.idFromName(persona)).fetch(`https://canal/?${consulta}`, { headers: { Upgrade: "websocket" } });
    const webSocket = (canal as Response & { webSocket?: unknown }).webSocket;
    if (canal.status !== 101 || !webSocket) return cerrada(canal.status === 429 ? 429 : 503, permiso);
    const abierta = new Headers();
    for (const cookie of permiso.headers.getSetCookie?.() ?? []) abierta.append("Set-Cookie", cookie);
    return new Response(null, { status: 101, headers: abierta, webSocket } as ResponseInit);
  } catch (error) {
    console.error("[tiempo-real] channel not opened:", error instanceof Error ? error.message : "unknown");
    return cerrada(503);
  }
}
