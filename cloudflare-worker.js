import handler from "./.open-next/worker.js";
import { runScheduledPushDrain } from "./src/lib/push/scheduled";
import { runScheduledProDigest } from "./src/lib/pro/scheduled-digest";
import { runScheduledAppointmentReminders } from "./src/lib/pro/scheduled-reminders";
import { withAnonymousPageCache } from "./src/lib/edge-cache/page-cache";

// Test-only timing (see fetch below): module-level counters, never a pending promise.
const isolateBootedAt = Date.now();
let isolateRequests = 0;
// Preserve OpenNext's fetch context and every generated Durable Object export.
export * from "./.open-next/worker.js";
// Split Workers on test (docs/infra/pro-worker-split.md): these paths belong to the Pro Worker. The test deploy adds the
// PRO_WORKER service binding; without it (production, local) nothing is forwarded. Keep in sync with
// scripts/cloudflare/select-worker-routes.mjs.
const PRO_PATH = /^\/(?:(?:es|en)\/)?(?:dashboard\/pro|pro-preview)(?:\/|$)|^\/api\/pro(?:\/|$)|^\/_pro\//;
const worker = {
  // Supabase IO budget (2026-11-29): anonymous directory pages come from the edge cache (src/lib/edge-cache/page-cache.ts).
  fetch(request, env, ctx) {
    if (env?.PRO_WORKER && PRO_PATH.test(new URL(request.url).pathname)) return env.PRO_WORKER.fetch(request);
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
