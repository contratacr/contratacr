import handler from "./.open-next/worker.js";
import { runScheduledPushDrain } from "./src/lib/push/scheduled";
import { runScheduledProDigest } from "./src/lib/pro/scheduled-digest";
import { runScheduledAppointmentReminders } from "./src/lib/pro/scheduled-reminders";
import { withAnonymousPageCache } from "./src/lib/edge-cache/page-cache";
import { RUTAS_DEL_SITIO } from "./src/lib/site-routes";

// Test-only timing (see fetch below): module-level counters, never a pending promise.
const isolateBootedAt = Date.now();
let isolateRequests = 0;
// Preserve OpenNext's fetch context and every generated Durable Object export.
export * from "./.open-next/worker.js";
// Split Workers (docs/infra/pro-worker-split.md, production: docs/infra/prod-worker-split.md). The split deploys (test, and
// production from the main branch) add the PRO_WORKER and AUX_WORKER service bindings; without them (unsplit builds,
// local) nothing is forwarded. Keep both patterns in sync with scripts/cloudflare/select-worker-routes.mjs.
// Pro Worker: the Pro space pages and their build files under /_pro.
const PRO_PATH = /^\/(?:(?:es|en)\/)?(?:dashboard\/pro|pro-preview)(?:\/|$)|^\/_pro\//;
// Aux Worker: routes that draw no page. /api/pro, the social images (…/opengraph-image, …/twitter-image) and the two server
// PDFs (public CV, application document): @vercel/og and the Node build of jspdf stay out of the page Workers.
const AUX_PATH = /^\/api\/(?:pro|asistente|ai-assistant|direct-chat\/voz)(?:\/|$)|\/(?:opengraph-image|twitter-image)(?:-[\w-]+)?\/?$|^\/(?:(?:es|en)\/)?profesionales\/[^/]+\/cv\/?$|^\/api\/jobs\/applications\/[^/]+\/documento\/?$/;
// The short CV link contratacr.com/<slug>/cv (and /en/…, /@…) is rewritten by the middleware to /profesionales/<slug>/cv,
// which only the aux Worker has: same pattern and the same site-section exclusion as src/middleware.ts (cvCorto).
const SHORT_CV = /^\/(?:(en)\/)?@?([a-z0-9][a-z0-9-]{2,80})\/cv\/?$/;
function isAuxPath(pathname) {
  if (AUX_PATH.test(pathname)) return true;
  const short = SHORT_CV.exec(pathname.toLowerCase());
  return !!short && !RUTAS_DEL_SITIO.has(short[2]);
}
const worker = {
  // Supabase IO budget (2026-11-29): anonymous directory pages come from the edge cache (src/lib/edge-cache/page-cache.ts).
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (env?.PRO_WORKER && PRO_PATH.test(pathname)) return env.PRO_WORKER.fetch(request);
    if (env?.AUX_WORKER && isAuxPath(pathname)) return env.AUX_WORKER.fetch(request);
    // Maintenance mode (src/lib/maintenance.ts): no stored anonymous page may answer for the middleware's 503 page.
    if (env?.MAINTENANCE === "1") return handler.fetch(request, env, ctx);
    // Test Worker only (CCR_SERVER_TIMING, set by the test deploy; docs/qa/carga-inmediata-2026-11-29.md): how long the
    // Worker itself takes until the response headers, so a slow first byte can be split into "inside the Worker" and
    // "before it". Production never sets the variable and gets no header.
    if (env?.CCR_SERVER_TIMING !== "1") return withAnonymousPageCache(request, env, ctx, handler.fetch);
    const started = Date.now();
    let nextMs = 0;
    const timedHandle = async (req, e, c) => {
      const t = Date.now();
      try { return await handler.fetch(req, e, c); } finally { nextMs = Date.now() - t; }
    };
    // Date.now() only moves after I/O in Workers, so a 1 ms timer before reading the end makes CPU time visible too.
    // `isolate` = how many requests this isolate has served and its age: 1 on every request means cold starts.
    isolateRequests += 1;
    // Same counter on globalThis plus the clock of this isolate's first request: tells a module evaluated per request
    // apart from a fresh isolate per request (both would show n=1 above).
    const g = globalThis;
    g.__ccrRequests = (g.__ccrRequests ?? 0) + 1;
    g.__ccrFirstSeen ??= started;
    return withAnonymousPageCache(request, env, ctx, timedHandle).then(async (response) => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      const out = new Response(response.body, response);
      out.headers.append("Server-Timing", `worker;dur=${Date.now() - started}, next;dur=${nextMs}, isolate;desc="main n=${isolateRequests} g=${g.__ccrRequests} alive=${started - g.__ccrFirstSeen}ms"`);
      return out;
    });
  },
  async scheduled(event, env, ctx) {
    await runScheduledProDigest(handler.fetch, env, ctx, event.scheduledTime);
    await runScheduledAppointmentReminders(handler.fetch, env, ctx, event.scheduledTime);
    await runScheduledPushDrain(handler.fetch, env, ctx);
  },
};
export default worker;
