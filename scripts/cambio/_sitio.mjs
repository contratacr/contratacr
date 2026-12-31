// The site of the rehearsal (ensayo.mjs): the real routes and readings of the application, without a server. The database is the one of the rehearsal through its API, with the
// permissions of whoever asks (its own token), and D1 is the local one. What is not real: who is signed in is said by the rehearsal instead of the accounts server, and nothing is
// kept in caches. The files are the ones of the storage of the rehearsal. Nothing leaves this computer: any other address is refused, so no e-mail, push or file goes out.
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { build } from "esbuild";

const ROUTES = ["saved", "listas", "notifications", "client/connections", "quotes", "support", "projects", "projects/recibidas", "projects/proposals", "jobs/posts", "jobs/applications", "contact/follow-up", "contact/whatsapp-link",
  "contact/active", "reviews", "reviews/votos", "review-reactions", "dashboard/activity", "negocio", "negocio/perfil", "negocio/ofertas", "negocio/menu", "negocio/reservas", "negocio/mensajes", "negocio/respuestas", "negocio/lugar", "mis-mensajes",
  "mis-reservas", "direct-chat", "block", "offers", "horario-de-atencion", "anuncios/guardados", "me/professional", "me/profile", "categories/approved", "directorio/search", "directorio/facets", "marketplace/results", "lugar/[slug]/preguntas",
  "lugar/[slug]/resenas", "lugar/[slug]/checkin", "lugar/[slug]/reservas", "lugar/[slug]/precios/reporte", "push/register", "lugar/[slug]/actividad", "anuncios/[code]/vista",
  "archivos/chat", "archivos/soporte", "direct-chat/attachments", "direct-chat/voz", "direct-chat/voz/[id]", "direct-chat/mensaje", "support/adjuntos", "professional-cv", "anuncios/foto/[id]", "lugar/[slug]/reclamo/documentos", "admin/directorio/documento", "/logos-negocio/[...ruta]",
  "pro/team", "pro/team-roles", "pro/company-files", "pro/company-folder-access", "pro/company-file-bulk", "pro/work-files", "pro/work-file-bulk", "pro/work-message-files", "pro/expense-receipts", "pro/lead-files", "pro/catalog-details",
  "pro/daily-log-files", "pro/document-branding", "pro/work-delivery", "pro/team-task-discussion", "pro/bid-portal", "pro/bid-portal/files", "pro/bid-portal-links", "pro/selections", "pro/subcontractors/files", "pro/sub-portal/files"];
/** The ones of the API say only what comes after it. */
const pathOf = (r) => (r.startsWith("/") ? r : `/api/${r}`);
const LIBS = { equipo: "./src/lib/pro/workspace-gate", profesionales: "./src/lib/queries/professionals", ofertas: "./src/lib/queries/publicaciones-del-profesional", horas: "./src/lib/work-hours-server", contacto: "./src/lib/contact/redact", tarjetas: "./src/lib/directory/card-extras", cerca: "./src/lib/directory/near-places",
  buscador: "./src/lib/directory/d1/read", paginas: "./src/lib/directory/d1/pages", secciones: "./src/lib/directory/d1/encode", mantenimiento: "./src/lib/maintenance", visitas: "./src/lib/counters/visit-queue", origen: "./src/lib/directory/d1/sync",
  copiaFicha: "./src/lib/directory/d1/place", copiaNegocio: "./src/lib/directory/d1/business", copiaAnuncios: "./src/lib/directory/d1/listings", copiaPrecios: "./src/lib/directory/d1/prices" };
const STUBS = { "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>globalThis.__sitio.context;",
  "next/headers": "export const cookies=async()=>globalThis.__sitio.jar();export const headers=async()=>new Headers(globalThis.__sitio.headers());",
  "next/cache": "export const unstable_cache=f=>f,revalidateTag=()=>{},revalidatePath=()=>{},updateTag=()=>{},unstable_noStore=()=>{};", "react": "export const cache=f=>f;export default {cache};",
  // The middleware asks by itself who is signed in, for the companies of Pro.
  "@supabase/ssr": "export const createServerClient=()=>globalThis.__sitio.session();",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__sitio.session(),createPublicClient=async()=>globalThis.__sitio.anonymous(),hasSupabaseServerConfig=()=>true;",
  // How often each one may ask is not what is rehearsed: thousands of requests come from one place.
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null,enforceRateLimitKey=async()=>null,rateLimit=async()=>({ok:true}),clientIp=()=>'127.0.0.1',getClientIp=()=>'127.0.0.1';" };

/** `rest` and `storage`: the ports of the API and of the files. `archivos`, `fotos`: the bindings of R2; voice notes are in the second one. */
export async function openSite({ root, rest, storage, port, secret, datos, directorio, archivos, fotos }) {
  const part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url"), token = (claims) => { const head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ exp: Math.floor(Date.now() / 1000) + 7_200, ...claims })}`; return `${head}.${createHmac("sha256", secret).update(head).digest("base64url")}`; };
  const state = { asked: 0, files: 0, cut: false, tables: new Map() }, now = new AsyncLocalStorage(), pending = new Set();
  const door = createServer({ maxHeaderSize: 200_000 }, (q, s) => {
    if (state.cut) { q.resume(); s.writeHead(503); s.end("{}"); return; }
    state.asked++; const what = /rest\/v1\/([\w/]+)/.exec(q.url)?.[1]; state.tables.set(what, (state.tables.get(what) ?? 0) + 1);
    const files = q.url.startsWith("/storage/v1/"); if (files) state.files++;
    if (!files && !q.url.startsWith("/rest/v1/")) { q.resume(); s.writeHead(404); s.end("{}"); return; }
    const p = request({ port: files ? storage : rest, host: "127.0.0.1", method: q.method, path: q.url.replace(files ? "/storage/v1" : "/rest/v1", ""), headers: q.headers }, (r) => { delete r.headers["content-location"]; /* it repeats the whole question, and Node refuses such a long one */ s.writeHead(r.statusCode, r.headers); r.pipe(s); }); p.on("error", () => { s.writeHead(502); s.end(); }); q.pipe(p);
  });
  const url = `http://127.0.0.1:${port}`, real = globalThis.fetch;
  globalThis.fetch = (u, o) => ([url, `http://127.0.0.1:${rest}`].some((x) => String(u?.url ?? u).startsWith(`${x}/`)) ? real(u, o) : Promise.reject(new Error("the rehearsal does not leave this computer")));
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: token({ role: "anon" }), SUPABASE_SERVICE_ROLE_KEY: token({ role: "service_role" }), NEXT_PUBLIC_APP_URL: "https://ensayo.invalid", NODE_ENV: "production",
    DIR_ENABLED: "true", DIR_HEALTH_ENABLED: "true", DIR_INDEX_IMPORTED: "true", DIRECTORY_LISTINGS_ENABLED: "true", DIR_VISITOR_PEPPER: createHash("sha256").update(`visitas ${secret}`).digest("hex"), PRO_ENABLED: "true", PRO_BID_PORTAL_SECRET: createHash("sha256").update(`licitaciones ${secret}`).digest("hex") });

  const names = ROUTES.map((r, i) => `import * as r${i} from ${JSON.stringify(`./src/app${pathOf(r)}/route`)};`), libs = Object.entries(LIBS).map(([k, f]) => `import * as ${k} from ${JSON.stringify(f)};`);
  const out = await build({ stdin: { contents: `${names.join("")}${libs.join("")}import {createClient} from '@supabase/supabase-js';export const routes=[${ROUTES.map((_, i) => `r${i}`)}];export const libs={${Object.keys(LIBS)}};export {createClient};`, resolveDir: root, loader: "ts" },
    bundle: true, write: false, format: "esm", platform: "node", target: "es2022", tsconfig: join(root, "tsconfig.json"), logLevel: "error", external: ["sharp", "firebase-admin", "firebase-admin/*", "next/server", "next/navigation", "cloudflare:*"], loader: { ".css": "empty" },
    banner: { js: `import {createRequire as __ensayoRequire} from 'node:module';const require=__ensayoRequire(${JSON.stringify(join(root, "package.json"))});` },
    plugins: [{ name: "site", setup(b) { b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined)); // The database's own reading stops at 150 places in no special order, and may miss a nearer one; the copy does not (scripts/directory/d1/compare-pages.mjs).
      b.onLoad({ filter: /near-places\.ts$/ }, (a) => { const text = readFileSync(a.path, "utf8"), all = text.replace("BOX_ROWS=150", "BOX_ROWS=1000"); if (all === text) throw new Error("BOX_ROWS"); return { contents: all, loader: "ts" }; });
      b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] })); } }] });
  const folder = mkdtempSync(join(tmpdir(), "cambio-ensayo-")), file = join(folder, "site.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from\s*"((?:next\/|sharp|firebase-admin)[\w/-]*)"/g, (_, m) => `from ${JSON.stringify(import.meta.resolve(m.startsWith("next/") ? `${m}.js` : m))}`).replaceAll('import("sharp")', `import(${JSON.stringify(import.meta.resolve("sharp"))})`));

  const session = (who) => {
    const jwt = who && token({ role: "authenticated", sub: who.id, aal: "aal1", session_id: who.id }), user = who && { id: who.id, email: who.email, aud: "authenticated", role: "authenticated", factors: [], app_metadata: {}, user_metadata: {}, created_at: who.since };
    const db = site.createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, ...(jwt ? { global: { headers: { authorization: `Bearer ${jwt}` } } } : {}) });
    const auth = { getUser: async () => ({ data: { user: user ?? null }, error: user ? null : { message: "no session", status: 401 } }), getSession: async () => ({ data: { session: jwt ? { access_token: jwt, expires_at: Math.floor(Date.now() / 1000) + 3_600, user } : null }, error: null }),
      getClaims: async () => ({ data: jwt ? { claims: { sub: who.id, aal: "aal1", session_id: who.id } } : null, error: null }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }), listFactors: async () => ({ data: { all: [], totp: [] }, error: null }) } };
    return new Proxy(db, { get: (d, k) => (k === "auth" ? auth : typeof d[k] === "function" ? d[k].bind(d) : d[k]) });
  };
  globalThis.__sitio = { context: { env: { DATOS_D1: datos, DIRECTORIO_D1: directorio, ARCHIVOS: archivos, PLACE_PHOTOS: fotos }, ctx: { waitUntil: (p) => { const x = Promise.resolve(p).catch(() => {}).finally(() => pending.delete(x)); pending.add(x); } }, cf: {} },
    jar: () => now.getStore()?.jar ?? { get: () => undefined, getAll: () => [], has: () => false, set() {}, delete() {} }, headers: () => now.getStore()?.headers ?? {}, session: () => session(now.getStore()?.who ?? null), anonymous: () => session(null) };
  globalThis[Symbol.for("__cloudflare-context__")] = globalThis.__sitio.context;
  const site = await import(file), { NextRequest } = await import("next/server.js"), patterns = ROUTES.map((r, i) => [new RegExp(`^${pathOf(r).replace(/\[\.\.\.\w+\]/g, "(.+)").replace(/\[\w+\]/g, "([^/]+)")}$`), [...r.matchAll(/\[((?:\.\.\.)?\w+)\]/g)].map((m) => m[1]), site.routes[i]]);

  await new Promise((ok, no) => { door.once("error", no); door.listen(port, "127.0.0.1", ok); });
  /** What the application answers to `who` (null: nobody is signed in; `works`: the company of somebody else where they are working): {status, body, bytes}. `body`: JSON, or a form with a file. */
  async function call(who, method, path, body) {
    const at = new URL(path, "https://ensayo.invalid"), found = patterns.map(([p, params, r]) => [p.exec(at.pathname), params, r]).find(([m]) => m); if (!found) throw new Error(`no route: ${at.pathname}`);
    const [m, params, route] = found, headers = { origin: at.origin, host: at.host, ...(body instanceof FormData ? {} : { "content-type": "application/json" }), "user-agent": "ensayo", "sec-fetch-site": "same-origin" }, cookies = new Map([...(who?.works ? [["ccr_pro_ws", who.works]] : []), ...(who?.cookie ?? "").split("; ").filter(Boolean).map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)])]); const kept = [who?.works && `ccr_pro_ws=${who.works}`, who?.cookie].filter(Boolean).join("; "); if (kept) headers.cookie = kept;
    const jar = { get: (k) => (cookies.has(k) ? { name: k, value: cookies.get(k) } : undefined), getAll: () => [...cookies].map(([name, value]) => ({ name, value })), has: (k) => cookies.has(k), set: (k, v) => cookies.set(k, v), delete: (k) => cookies.delete(k) };
    const req = new NextRequest(at, { method, headers, ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }) });
    // What the middleware does before every route of Pro: whoever works in the company of somebody else is let in, or not, with the role they have there.
    const seen = { who, jar, headers }, gate = at.pathname.startsWith("/api/pro/") ? await now.run(seen, () => site.libs.equipo.proWorkspaceGate(req)) : null; seen.headers = Object.fromEntries(req.headers);
    const r = gate ?? await now.run(seen, () => route[method](req, { params: Promise.resolve(Object.fromEntries(params.map((k, i) => (k.startsWith("...") ? [k.slice(3), m[i + 1].split("/")] : [k, m[i + 1]])))) })), bytes = Buffer.from(await r.arrayBuffer()), text = bytes.toString("utf8");
    let json; try { json = JSON.parse(text); } catch { json = text; } return { status: r.status, body: json, bytes, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  }
  const settle = async () => { while (pending.size) await Promise.all(pending); };
  return { call, settle, state, libs: site.libs, as: (who, f) => now.run({ who, jar: undefined, headers: {} }, f), close: () => { door.closeAllConnections?.(); door.close(); globalThis.fetch = real; rmSync(folder, { recursive: true, force: true }); } };
}
