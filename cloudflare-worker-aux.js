import handler from "./.open-next/worker.js";
import { conInterruptores } from "./src/lib/cloudflare/interruptores";

// Aux Worker (docs/infra/prod-worker-split.md): routes that draw no page. /api/pro, the assistant
// and the three server PDFs (public CV, application document, own CV or letter). The main Worker forwards those paths here through the
// AUX_WORKER service binding (cloudflare-worker.js AUX_PATH). No crons, no anonymous page cache, no build files of its own.
const isolateBootedAt = Date.now();
let isolateRequests = 0;
export * from "./.open-next/worker.js";

const worker = {
  async fetch(request, crudo, ctx) {
    const env = conInterruptores(crudo);
    if (env?.CCR_SERVER_TIMING !== "1") return handler.fetch(request, env, ctx);
    // Same test-only timing as the main and Pro Workers, named "aux" (the test smoke step reads it).
    const started = Date.now();
    isolateRequests += 1;
    const g = globalThis;
    g.__ccrRequests = (g.__ccrRequests ?? 0) + 1;
    g.__ccrFirstSeen ??= started;
    const response = await handler.fetch(request, env, ctx);
    await new Promise((resolve) => setTimeout(resolve, 1));
    const out = new Response(response.body, response);
    out.headers.append("Server-Timing", `worker;dur=${Date.now() - started}, isolate;desc="aux n=${isolateRequests} g=${g.__ccrRequests} alive=${started - g.__ccrFirstSeen}ms boot=${isolateBootedAt}"`);
    return out;
  },
};
export default worker;
