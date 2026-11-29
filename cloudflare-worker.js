import handler from "./.open-next/worker.js";
import { runScheduledPushDrain } from "./src/lib/push/scheduled";
import { runScheduledProDigest } from "./src/lib/pro/scheduled-digest";
import { withAnonymousPageCache } from "./src/lib/edge-cache/page-cache";

// Preserve OpenNext's fetch context and every generated Durable Object export.
export * from "./.open-next/worker.js";
const worker = {
  // Supabase IO budget (2026-11-29): anonymous directory pages come from the edge cache (src/lib/edge-cache/page-cache.ts).
  fetch(request, env, ctx) {
    return withAnonymousPageCache(request, env, ctx, handler.fetch);
  },
  async scheduled(event, env, ctx) {
    await runScheduledProDigest(handler.fetch, env, ctx, event.scheduledTime);
    await runScheduledPushDrain(handler.fetch, env, ctx);
  },
};
export default worker;
