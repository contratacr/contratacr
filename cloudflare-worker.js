import handler from "./.open-next/worker.js";
import { runScheduledPushDrain } from "./src/lib/push/scheduled";
import { runScheduledProDigest } from "./src/lib/pro/scheduled-digest";
import { withAnonymousPageCache } from "./src/lib/edge-cache/page-cache";

// Preserve OpenNext's fetch context and every generated Durable Object export.
export * from "./.open-next/worker.js";
const worker = {
  // Supabase IO budget (2026-11-29): anonymous directory pages come from the edge cache (src/lib/edge-cache/page-cache.ts).
  fetch(request, env, ctx) {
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
    return withAnonymousPageCache(request, env, ctx, timedHandle).then((response) => {
      const out = new Response(response.body, response);
      out.headers.append("Server-Timing", `worker;dur=${Date.now() - started}, next;dur=${nextMs}`);
      return out;
    });
  },
  async scheduled(event, env, ctx) {
    await runScheduledProDigest(handler.fetch, env, ctx, event.scheduledTime);
    await runScheduledPushDrain(handler.fetch, env, ctx);
  },
};
export default worker;
