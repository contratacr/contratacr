import handler from "./.open-next/worker.js";
import { conInterruptores } from "./src/lib/cloudflare/interruptores";

// Pro Worker on test (docs/infra/pro-worker-split.md): serves the Pro space (/dashboard/pro, /pro-preview), /api/pro and
// its own build files under /_pro (next.config.ts assetPrefix). No crons here (they stay in the main Worker) and no
// anonymous page cache (every Pro page needs a session).
const PREFIX = "/_pro/";
const isolateBootedAt = Date.now();
let isolateRequests = 0;
export * from "./.open-next/worker.js";

async function serve(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname.startsWith(PREFIX)) {
    // /_pro/_next/static/... is this build's /_next/static/... in the assets directory.
    const asset = new URL(url);
    asset.pathname = url.pathname.slice(PREFIX.length - 1);
    return env.ASSETS.fetch(new Request(asset, request));
  }
  return handler.fetch(request, env, ctx);
}

const worker = {
  async fetch(request, crudo, ctx) {
    const env = conInterruptores(crudo);
    if (env?.CCR_SERVER_TIMING !== "1") return serve(request, env, ctx);
    // Same test-only timing as the main Worker (cloudflare-worker.js), named "pro".
    const started = Date.now();
    isolateRequests += 1;
    const g = globalThis;
    g.__ccrRequests = (g.__ccrRequests ?? 0) + 1;
    g.__ccrFirstSeen ??= started;
    const response = await serve(request, env, ctx);
    await new Promise((resolve) => setTimeout(resolve, 1));
    const out = new Response(response.body, response);
    out.headers.append("Server-Timing", `worker;dur=${Date.now() - started}, isolate;desc="pro n=${isolateRequests} g=${g.__ccrRequests} alive=${started - g.__ccrFirstSeen}ms boot=${isolateBootedAt}"`);
    return out;
  },
};
export default worker;
