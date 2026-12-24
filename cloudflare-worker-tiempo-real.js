import { DurableObject } from "cloudflare:workers";
import { AREAS, CIERRE, senalLimpia } from "./src/lib/realtime/senales";

// Realtime Worker (docs/infra/tiempo-real-do.md): one Durable Object per person, holding the WebSockets of that person's open
// tabs. It is its own Worker so that main, Pro and aux tell the same objects and never carry a Durable Object migration (their
// versions can always be rolled back). No public URL: only the TIEMPO_REAL binding reaches it, and only src/lib/realtime/puerta.ts
// opens a channel, after the session was checked. It keeps nothing: no message, no notice, only the open connections.
const MAX_CANALES = 10;
const MAX_APERTURAS = 30;
const VENTANA_MS = 60_000;
/** The browser says "ping" every 50 s: without one for this long the phone went away without closing. */
const ABANDONADA_MS = 150_000;
const ABIERTO = 1;

export class CanalDePersona extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.aperturas = [];
    // Answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  abiertos(tema) { return this.ctx.getWebSockets(tema).filter((ws) => ws.readyState === ABIERTO); }
  /** Said also in a message: a browser can take many seconds to report a close it has already received. */
  cortar(ws, codigo, motivo) {
    try { ws.send(JSON.stringify({ tema: "canal", que: "fin", codigo })); ws.close(codigo, motivo); } catch { /* already gone */ }
  }

  async fetch(request) {
    if (request.headers.get("upgrade") !== "websocket") return new Response(null, { status: 426 });
    const q = new URL(request.url).searchParams, ahora = Date.now(), vence = Number(q.get("vence"));
    const temas = AREAS.filter((area) => (q.get("temas") ?? "").split(",").includes(area));
    if (!temas.length || !(vence > ahora)) return new Response(null, { status: 403 });
    // Somebody opening in a loop keeps the object awake, so memory is enough to count.
    this.aperturas = this.aperturas.filter((t) => ahora - t < VENTANA_MS);
    if (this.aperturas.length >= MAX_APERTURAS) return new Response(null, { status: 429 });
    this.aperturas.push(ahora);
    let abiertos = this.abiertos();
    if (abiertos.length >= MAX_CANALES) {
      for (const ws of abiertos) {
        const ultimo = Math.max(ws.deserializeAttachment()?.desde ?? 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
        if (ahora - ultimo > ABANDONADA_MS) this.cortar(ws, CIERRE.abandonada, "abandonada");
      }
      abiertos = this.abiertos();
      // The new one is refused, never an old one: two tabs would push each other out for ever.
      if (abiertos.length >= MAX_CANALES) return new Response(null, { status: 429 });
    }
    const [navegador, propio] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(propio, temas);
    propio.serializeAttachment({ vence, desde: ahora });
    propio.send(JSON.stringify({ tema: "canal", que: "listo", persona: q.get("persona") }));
    const alarma = await this.ctx.storage.getAlarm();
    if (alarma === null || alarma > vence) await this.ctx.storage.setAlarm(vence);
    return new Response(null, { status: 101, webSocket: navegador });
  }

  /** Called by the site after it wrote. Nothing is delivered to a channel whose permission ended, even before the alarm. */
  avisar(senales) {
    const ahora = Date.now();
    let entregadas = 0;
    for (const senal of (Array.isArray(senales) ? senales : []).map(senalLimpia)) {
      if (!senal) continue;
      for (const ws of this.abiertos(senal.tema)) {
        if (!(ws.deserializeAttachment()?.vence > ahora)) { this.cortar(ws, CIERRE.renovar, "renovar"); continue; }
        try { ws.send(JSON.stringify(senal)); entregadas += 1; } catch { /* closing */ }
      }
    }
    return entregadas;
  }

  /** The account was closed or disabled. */
  cerrar() { for (const ws of this.abiertos()) this.cortar(ws, CIERRE.cuenta, "cuenta"); }

  async alarm() {
    const ahora = Date.now();
    let siguiente = Infinity;
    for (const ws of this.abiertos()) {
      const vence = ws.deserializeAttachment()?.vence ?? 0;
      if (vence <= ahora) this.cortar(ws, CIERRE.renovar, "renovar");
      else siguiente = Math.min(siguiente, vence);
    }
    if (siguiente !== Infinity) await this.ctx.storage.setAlarm(siguiente);
  }

  /** A browser only listens: whatever it sends (besides "ping") ends its channel and reaches nobody. */
  webSocketMessage(ws) { this.cortar(ws, 1008, "solo lectura"); }
  webSocketClose() {}
  webSocketError() {}
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
