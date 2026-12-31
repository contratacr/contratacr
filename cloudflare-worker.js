import handler from "./.open-next/worker.js";
import { conInterruptores } from "./src/lib/cloudflare/interruptores";
import { drainsHere, runScheduledPushDrain } from "./src/lib/push/scheduled";
import { digestDue, runScheduledProDigest } from "./src/lib/pro/scheduled-digest";
import { remindersDue, runScheduledAppointmentReminders } from "./src/lib/pro/scheduled-reminders";
import { withAnonymousPageCache } from "./src/lib/edge-cache/page-cache";
import { MAINTENANCE_BYPASS_COOKIE, MAINTENANCE_BYPASS_MAX_AGE, MAINTENANCE_HEADERS, MAINTENANCE_HTML, decideMaintenance, isMaintenanceExemptPath } from "./src/lib/maintenance";
import { runDirectoryCopySync } from "./src/lib/directory/d1/sync";
import { runProfessionalsCopySync } from "./src/lib/professionals/d1/sync";
import { runAreaCopySync } from "./src/lib/data-d1/sync";
import { runMessageOutbox } from "./src/lib/direct-chat/buzon-minuto";
import { runApplicationTells, runBusinessTasks, runCommunityTells, runProposalTells, runPushDues, runReplyTells, runReviewTells, runVoteTells } from "./src/lib/projects/propuestas-minuto";
import { runSiteNotices } from "./src/lib/notifications/del-sitio-minuto";
import { runContactCopy } from "./src/lib/contact/copy";
import { runDataNotices } from "./src/lib/datos/minuto";
import { runSealedWrites } from "./src/lib/contact/minute";
import { runAccountsMinute } from "./src/lib/cuentas/minuto";
import { runCounterSync, runVisitQueue } from "./src/lib/counters/sync";
import { askMinute, runLateRounds } from "./src/lib/cron/pending";
import { noteWrite } from "./src/lib/cron/written";
import { outageActive, runOutageWatch } from "./src/lib/outage-watch";
import { RUTAS_DEL_SITIO } from "./src/lib/site-routes";
import { brakeRobot } from "./src/lib/robot-brake";
import { anotarVisita } from "./src/lib/en-vivo/anotar";
import { abrirCanal } from "./src/lib/realtime/puerta";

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

// A build file that is not there yet (a deploy in progress) came with the year-long cache of the ones that are: the browser kept the 404.
function missingIsNotKept(pathname, response) {
  if (response.ok || response.status === 304 || !pathname.startsWith("/_pro/_next/static/")) return response;
  const out = new Response(response.body, response);
  out.headers.set("Cache-Control", "no-store");
  return out;
}
// The social images (…/opengraph-image, …/twitter-image) are drawn by the Pro Worker since 2026-12-24: @vercel/og (about
// 0.6 MB gzip) no longer fitted in the aux Worker next to the assistant.
const SOCIAL_IMAGE_PATH = /\/(?:opengraph-image|twitter-image)(?:-[\w-]+)?\/?$/;
// Aux Worker: routes that draw no page. /api/pro, the assistant and the three server PDFs (public CV, application document, own
// CV or letter from the assistant): the Node build of jspdf stays out of the page Workers. Also the private files, the business logos, the insurers list and the
// permission of the realtime channel (2026-12-24): each route handler carries its own copy of the libraries (about 200 KB).
const AUX_PATH = /^\/api\/(?:pro|asistente|ai-assistant|direct-chat\/voz|archivos|aseguradoras|tiempo-real)(?:\/|$)|^\/logos-negocio\/|^\/api\/support\/guest\/[^/]+\/archivo\/?$|^\/api\/cv\/documento\/[^/]+\/?$|^\/(?:(?:es|en)\/)?profesionales\/[^/]+\/cv\/?$|^\/api\/jobs\/applications\/[^/]+\/documento\/?$/;
// The short CV link contratacr.com/<slug>/cv (and /en/…, /@…) is rewritten by the middleware to /profesionales/<slug>/cv,
// which only the aux Worker has: same pattern and the same site-section exclusion as src/middleware.ts (cvCorto).
const SHORT_CV = /^\/(?:(en)\/)?@?([a-z0-9][a-z0-9-]{2,80})\/cv\/?$/;
function isAuxPath(pathname) {
  if (AUX_PATH.test(pathname)) return true;
  const short = SHORT_CV.exec(pathname.toLowerCase());
  return !!short && !RUTAS_DEL_SITIO.has(short[2]);
}
function cookieValue(header, name) {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      const raw = part.slice(i + 1).trim();
      try { return decodeURIComponent(raw); } catch { return raw; }
    }
  }
  return undefined;
}
// null = carry on (bypass cookie, health check or static file); otherwise the 503 page or the bypass redirect.
function maintenanceGate(request, env, flag = env.MAINTENANCE) {
  const url = new URL(request.url);
  const decision = decideMaintenance({
    flag,
    secret: env.MAINTENANCE_BYPASS,
    pathname: url.pathname,
    cookie: cookieValue(request.headers.get("cookie"), MAINTENANCE_BYPASS_COOKIE),
    query: url.searchParams.get(MAINTENANCE_BYPASS_COOKIE),
  });
  if (decision === "pass") return null;
  if (decision === "set-cookie") {
    url.searchParams.delete(MAINTENANCE_BYPASS_COOKIE);
    const headers = new Headers({ Location: url.toString(), "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex" });
    headers.append("Set-Cookie", `${MAINTENANCE_BYPASS_COOKIE}=${encodeURIComponent(env.MAINTENANCE_BYPASS ?? "")}; Path=/; Max-Age=${MAINTENANCE_BYPASS_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
    return new Response(null, { status: 307, headers });
  }
  return new Response(MAINTENANCE_HTML, { status: 503, headers: MAINTENANCE_HEADERS });
}
// Database outage noticed by the every-minute cron (src/lib/outage-watch.ts): same page and bypass as MAINTENANCE=1.
async function outageGate(request, env, ctx, pathname) {
  const health = pathname === "/api/health";
  if (!health && isMaintenanceExemptPath(pathname)) return null;
  if (!(await outageActive(env, ctx))) return null;
  if (!health) return maintenanceGate(request, env, "1");
  // The page asks here every 60 s and reloads only when this turns false.
  const response = await handler.fetch(request, env, ctx);
  const body = await response.json();
  const headers = new Headers(response.headers);
  headers.set("x-ccr-mantenimiento", "1");
  headers.delete("content-length");
  return new Response(JSON.stringify({ ...body, mantenimiento: true, caidaDetectada: true }), { status: response.status, headers });
}
const worker = {
  // Supabase IO budget (2026-11-29): anonymous directory pages come from the edge cache (src/lib/edge-cache/page-cache.ts).
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    // First of all, before anything reads the database: robots that crawl page by page (src/lib/robot-brake.ts).
    const braked = await brakeRobot(request, env?.ROBOT_LIMIT).catch(() => null);
    if (braked) return braked;
    // Maintenance mode (src/lib/maintenance.ts), before the Pro/aux forwarding: those Workers never see this Worker's
    // middleware, so the gate lives here too and one MAINTENANCE secret on this Worker covers every path.
    if (env?.MAINTENANCE === "1") {
      const blocked = maintenanceGate(request, env);
      if (blocked) return blocked;
    } else {
      const closed = await outageGate(request, env, ctx, pathname).catch(() => null);
      if (closed) return closed;
    }
    if (env?.PRO_WORKER && (PRO_PATH.test(pathname) || SOCIAL_IMAGE_PATH.test(pathname))) return missingIsNotKept(pathname, await env.PRO_WORKER.fetch(request));
    // Realtime channel (docs/infra/tiempo-real-do.md): a WebSocket, which a Next route cannot answer. Off: 404. The route that
    // gives the permission is in the aux Worker, so this goes before the forwarding.
    const channel = await abrirCanal(request, env, ctx, env?.AUX_WORKER ? (permission) => env.AUX_WORKER.fetch(permission) : handler.fetch);
    if (channel) return channel;
    if (env?.AUX_WORKER && isAuxPath(pathname)) return env.AUX_WORKER.fetch(request);
    // No stored anonymous page may answer for the 503 page while maintenance is on.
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
    // One question for all of them (docs/infra/tareas-con-una-pregunta.md). null, also when it is off: each one looks for itself, as always.
    // With PRO_NEGOCIO_DO=1 there may be appointments in objects: the database cannot say whether there is a reminder, so the question does not ask it.
    const quiet = await askMinute(env, drainsHere(env), [...(remindersDue(env, event.scheduledTime) && !["1", "todos"].includes(env.PRO_NEGOCIO_DO) ? ["reminders"] : []), ...(digestDue(env, event.scheduledTime) ? ["digest"] : [])]);
    // The other jobs read the database: with it down they would only add load, and they catch up when it is back.
    // A minute that did not ask says nothing of the database: the next one does.
    if (!quiet?.rested && await runOutageWatch(env, undefined, undefined, quiet !== null).catch(() => false)) return;
    // Before the notices and the copies: a message that arrives now gives its notice in this same minute.
    const waiting = await runMessageOutbox(handler.fetch, env, ctx).catch((error) => { console.error("[mensajes-do] outbox", error instanceof Error ? error.message : "failed"); return "failed"; });
    const told = await runProposalTells(handler.fetch, env, ctx).catch((error) => { console.error("[proposals] tells", error instanceof Error ? error.message : "failed"); return "failed"; });
    const applied = await runApplicationTells(handler.fetch, env, ctx).catch((error) => { console.error("[jobs/applications] tells", error instanceof Error ? error.message : "failed"); return "failed"; });
    const reviewed = await runReviewTells(handler.fetch, env, ctx).catch((error) => { console.error("[reviews] tells", error instanceof Error ? error.message : "failed"); return "failed"; });
    const replied = await runReplyTells(handler.fetch, env, ctx).catch((error) => { console.error("[review replies] tells", error instanceof Error ? error.message : "failed"); return "failed"; });
    const voted = await runVoteTells(handler.fetch, env, ctx).catch((error) => { console.error("[review votes] tells", error instanceof Error ? error.message : "failed"); return "failed"; });
    const left = await runCommunityTells(handler.fetch, env, ctx).catch((error) => { console.error("[community] tells", error instanceof Error ? error.message : "failed"); return "failed"; });
    const business = await runBusinessTasks(handler.fetch, env, ctx).catch((error) => { console.error("[negocio] tasks", error instanceof Error ? error.message : "failed"); return "failed"; });
    const sealed = await runSealedWrites(handler.fetch, env, ctx).catch((error) => { console.error("[sealed] minute", error instanceof Error ? error.name : "failed"); return "failed"; });
    const data = await runDataNotices(handler.fetch, env, ctx).catch((error) => { console.error("[datos] notices", error instanceof Error ? error.message : "failed"); return "failed"; });
    const noticed = await runSiteNotices(handler.fetch, env, ctx, quiet?.notices).catch((error) => { console.error("[avisos-del-sitio]", error instanceof Error ? error.message : "failed"); return "failed"; });
    const digest = quiet?.digest ? "skipped" : await runScheduledProDigest(handler.fetch, env, ctx, event.scheduledTime);
    const reminders = quiet?.reminders ? "skipped" : await runScheduledAppointmentReminders(handler.fetch, env, ctx, event.scheduledTime);
    // Last, whatever the other jobs did: the D1 copies of the professionals and of the public directory (off without
    // PROFESSIONALS_D1_SYNC=1 and DIRECTORY_D1_SYNC=1).
    try {
      // The two jobs above may have just written notices: the question was before them.
      if (!quiet?.push || waiting === "done" || told === "done" || applied === "done" || reviewed === "done" || replied === "done" || left === "done" || business === "done" || sealed === "done" || data === "done" || noticed === "done" || digest !== "skipped" || reminders !== "skipped") await runScheduledPushDrain(handler.fetch, env, ctx);
    } finally {
      await runLateRounds(handler.fetch, env, ctx, quiet?.late);
      if (!quiet?.professionals) await runProfessionalsCopySync(env).catch(() => {});
      await runAreaCopySync(env, waiting === "done" || told === "done" || applied === "done" || reviewed === "done" || replied === "done" || left === "done" || business === "done" || sealed === "done" || data === "done" || noticed === "done" ? undefined : quiet?.areas).catch(() => {}); // catalogue, events, e-mail and audit (docs/infra/areas-d1.md)
      // After the copies, which send the notices that waited: the pushes that D1 gave to their objects (docs/infra/push-directo.md). It looks only at D1.
      await runPushDues(handler.fetch, env, ctx).catch((error) => { console.error("[push] dues", error instanceof Error ? error.message : "failed"); });
      if (!quiet?.directory) await runDirectoryCopySync(env).catch(() => {});
      await runContactCopy(env, quiet?.rested === true).catch(() => {}); // contacts of requests, encrypted (docs/infra/datos-de-contacto.md)
      await runAccountsMinute(env).catch((error) => { console.error("[cuentas] minute", error instanceof Error ? error.name : "failed"); }); // accounts in D1 (docs/infra/cuentas-d1.md)
      await runVisitQueue(env).catch(() => {}); // visits that D1 received first (docs/infra/visitas-en-grupo.md)
      await runCounterSync(env).catch(() => {}); // visit counters in Durable Objects (docs/infra/contadores-do.md)
    }
  },
};
// Live counter for /admin (docs/infra/prod-worker-split.md, "Contador en vivo"): after the response, never waits and never
// throws; without the EN_VIVO binding it does nothing.
const workerConContador = {
  ...worker,
  async fetch(request, crudo, ctx) {
    const env = conInterruptores(crudo);
    noteWrite(request, env, ctx);
    const response = await worker.fetch(request, env, ctx);
    anotarVisita(request, response, env, ctx);
    return response;
  },
  scheduled(event, env, ctx) {
    return worker.scheduled(event, conInterruptores(env), ctx);
  },
};
export default workerConContador;
