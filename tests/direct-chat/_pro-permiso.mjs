// What the tests of the Pro permission in one question share (docs/infra/pro-permiso-una-pregunta.md); not a test.
// The real gates, middleware and routes of /api/pro in one bundle, an accounts server and keys made here, and a database behind `rest`:
// an in-memory Postgres for the unit test, or a local Postgres with every migration for scripts/pro/verify-pro-permission-routes-local.mjs.
// Never a hosted database.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { build } from "esbuild";

export const HOST = "proyecto.supabase.co", BASE = `https://${HOST}`, ISS = `${BASE}/auth/v1`, SITE = "https://sitio.test";
export const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const require = createRequire(import.meta.url), { NextRequest } = require("next/server");
const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`].find((p) => existsSync(p) && statSync(p).isFile());

/** Every route of /api/pro, as `team-roles/custom`. */
export function proRoutes() {
  const found = [];
  (function walk(dir) { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name === "route.ts") found.push(p); } })("src/app/api/pro");
  return found.sort().map((p) => p.slice("src/app/api/pro/".length, -"/route.ts".length));
}

const FAKE = {
  "next/headers": `export const cookies = async () => globalThis.__jar; export const headers = async () => globalThis.__headers ?? new Headers();`,
  "next-intl/middleware": `import { NextResponse } from "next/server"; export default () => () => NextResponse.next();`,
  "server-only": "", catalog: "export const ensureServerCategoryCatalog = async () => {};", routing: "export const routing = {};",
  "@/lib/rate-limit": "export const enforceRateLimit = async () => null, enforceRateLimitKey = async () => null, rateLimitFailsOpen = () => false, rateLimitFallsBackToSql = () => false;",
};
/** The code of the gates (and of `routes`, by name) as one text. PRO_ACCESS is read when a module loads: `load` it once per mode. */
/** `change`: [end of a file, from, to], a mistake on purpose. */
export async function proBundle(routes = [], change = null) {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: "ts", contents: `
      export { proApiAccess } from "@/lib/pro/api-access"; export { proModuleAccess } from "@/lib/pro/api-access-module"; export { proActor } from "@/lib/pro/route-common";
      export * as permission from "@/lib/pro/permission"; export { getApiAdmin } from "@/lib/auth/admin"; export { getApiAdminKnown } from "@/lib/auth/admin-known"; export { middleware } from "@/middleware";
      export { proWorkspaceSignature, PRO_WS_HEADERS, PRO_WS_COOKIE } from "@/lib/pro/workspace-gate"; export { createAdminClient } from "@/lib/supabase/admin";
      export { resetSupabaseBreaker } from "@/lib/supabase/bounded-fetch"; export { resetSessionKeys } from "@/lib/session/local-verify";
      ${routes.map((r, i) => `import * as r${i} from "@/app/api/pro/${r}/route";`).join("\n")}
      export const routes = { ${routes.map((r, i) => `${JSON.stringify(r)}: r${i}`).join(",")} };` },
    bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error", external: ["next/server"], jsx: "automatic",
    plugins: [{ name: "app", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => Object.hasOwn(FAKE, path) ? { path, namespace: "fake" } : /server-category-catalog$/.test(path) ? { path: "catalog", namespace: "fake" } : /i18n\/routing$/.test(path) ? { path: "routing", namespace: "fake" } : path.startsWith("@/") ? { path: join(process.cwd(), file(join("src", path.slice(2)))) } : undefined);
      if (change) b.onLoad({ filter: /\.tsx?$/ }, ({ path }) => { if (!path.endsWith(change[0])) return; const text = readFileSync(path, "utf8"); if (!text.includes(change[1])) throw new Error(`${change[0]}: "${change[1]}" is not there`); return { contents: text.replace(change[1], change[2]), loader: path.endsWith("x") ? "tsx" : "ts" }; });
      b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({ resolveDir: process.cwd(), contents: FAKE[path] }));
    } }],
  });
  const text = outputFiles[0].text;
  return { load(env) { Object.assign(process.env, env); const box = { exports: {} }; new Function("module", "exports", "require", text)(box, box.exports, require); return box.exports; } };
}

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
export const claimsOf = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * The network of a test: the invented accounts server (ES256 keys of its own) and `rest`, the database.
 * `people`: id → { factors, closed }. `rest(path, url, init)` answers a Response. `calls` keeps every question that was asked.
 */
export async function network({ rest, keys, serviceKey = "service", roleOf }) {
  keys ??= await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  const people = new Map(), calls = [], net = { down: null };
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: BASE, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: serviceKey, PRO_ENABLED: "true" });
  /** A token of `sub`. `mfa`: the second step was passed in this session. */
  async function token(sub, { mfa = false, claims = {} } = {}) {
    const now = Math.floor(Date.now() / 1000), body = `${b64({ alg: "ES256", typ: "JWT", kid: "k1" })}.${b64({ iss: ISS, aud: "authenticated", role: "authenticated", sub, aal: mfa ? "aal2" : "aal1", amr: mfa ? [{ method: "password", timestamp: now - 60 }, { method: "totp", timestamp: now - 30 }] : [{ method: "password", timestamp: now - 60 }], iat: now, exp: now + 3600, session_id: uid(900000 + people.size), ...claims })}`;
    return `${body}.${Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, new TextEncoder().encode(body))).toString("base64url")}`;
  }
  async function accepted(bearer) {
    try {
      const [h, p, s] = bearer.split("."), c = claimsOf(bearer);
      const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, keys.publicKey, Buffer.from(s, "base64url"), new TextEncoder().encode(`${h}.${p}`));
      return ok && c.iss === ISS && c.exp * 1000 > Date.now() && people.has(c.sub) && !people.get(c.sub).closed ? c : null;
    } catch { return null; }
  }
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url ?? input.href), path = url.pathname.replace("/auth/v1/", "auth:").replace("/rest/v1/", "rest:"), method = init?.method ?? "GET";
    if (url.origin !== BASE) throw new TypeError(`unexpected address ${url.origin}`);
    if (path === "auth:.well-known/jwks.json") return json({ keys: [jwk] });
    calls.push(`${method} ${path}`);
    const bearer = new Headers(init?.headers).get("authorization")?.slice(7) ?? "";
    if (net.down?.(path)) throw new TypeError("network");
    if (path === "auth:user") { const c = await accepted(bearer); return c ? json({ id: c.sub, email: "persona@example.test", factors: people.get(c.sub).factors ?? [] }) : json({ error_code: "bad_jwt", msg: "rejected" }, 403); }
    // As the function of the site: the second step is missing only for who has a verified factor, or is of the team, and did not pass it.
    if (path === "rest:rpc/session_mfa_satisfied") { const c = await accepted(bearer); if (!c) return json({ message: "JWT" }, 401); return json(c.aal === "aal2" || (!(people.get(c.sub).factors ?? []).some((f) => f.status === "verified") && await roleOf(c.sub) !== "admin")); }
    if (path.startsWith("rest:")) return rest(path.slice(5), url, { ...init, method });
    return json([]);
  };
  const session = (access) => ({ access_token: access, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: claimsOf(access).exp, user: { id: claimsOf(access).sub, email: "persona@example.test" } });
  /** The cookies of a browser: the session of `access` (or none) and, with `workspace`, the business the person chose to work in. */
  const cookies = (access, workspace) => {
    const all = [];
    if (access) { const value = `base64-${b64(session(access))}`, half = Math.ceil(value.length / 2); all.push({ name: "sb-proyecto-auth-token.0", value: value.slice(0, half) }, { name: "sb-proyecto-auth-token.1", value: value.slice(half) }); }
    if (workspace) all.push({ name: "ccr_pro_ws", value: workspace });
    return all;
  };
  return { people, calls, net, token, cookies, jwk };
}

/**
 * One request as the site serves it: the middleware first and, if it lets it through, `handler` with the headers the middleware left.
 * Returns { status, body, by } where `by` says who answered. `handler(request)` may return a Response or anything else (kept in `value`).
 */
export async function serve(app, { path, method = "GET", cookies = [], headers = {}, body }, handler, { middleware = true } = {}) {
  const jar = { getAll: () => cookies, get: (n) => cookies.find((c) => c.name === n), set() {}, delete() {}, has: (n) => cookies.some((c) => c.name === n) };
  const sent = { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "), ...(method === "GET" ? {} : { origin: SITE, "content-type": "application/json" }), ...headers };
  const init = { method, headers: sent, ...(method === "GET" || body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) };
  let forwarded = new Headers(sent);
  globalThis.__jar = jar; globalThis.__headers = new Headers(); app.resetSupabaseBreaker();
  if (middleware) {
    const first = await app.middleware(new NextRequest(`${SITE}${path}`, init));
    if (first.headers.get("x-middleware-next") !== "1" && !first.headers.get("x-middleware-rewrite")) return { by: "middleware", status: first.status, body: await first.text() };
    if (first.headers.get("x-middleware-rewrite")) return { by: "middleware", status: 404, body: first.headers.get("x-middleware-rewrite") };
    // What a route receives: the headers of the request as the middleware left them.
    const names = first.headers.get("x-middleware-override-headers");
    if (names !== null) { forwarded = new Headers(); for (const name of names.split(",").filter(Boolean)) forwarded.set(name, first.headers.get(`x-middleware-request-${name}`) ?? ""); }
  }
  globalThis.__headers = forwarded; app.resetSupabaseBreaker();
  const value = await handler(new Request(`${SITE}${path}`, { ...init, headers: forwarded }));
  if (value instanceof Response) return { by: "route", status: value.status, body: await value.text() };
  return { by: "route", value };
}

/** The part of PostgREST that the gates use, over an in-memory Postgres: tables by `select`, `eq` and `limit`, and functions. */
export const pgliteRest = (pg) => async (path, url, init) => {
  try {
    if (path.startsWith("rpc/")) {
      const args = JSON.parse(init.body ?? "{}"), k = Object.keys(args);
      if (!/^[a-z_0-9]+$/.test(path.slice(4)) || k.some((c) => !/^[a-z_0-9]+$/.test(c))) return json({ code: "PGRST100", message: "bad request" }, 400);
      const known = (await pg.query("select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1", [path.slice(4)])).rows.length;
      if (!known) return json({ code: "PGRST202", message: "Could not find the function in the schema cache" }, 404);
      return json((await pg.query(`select public.${path.slice(4)}(${k.map((c, i) => `${c}=>$${i + 1}`)}) j`, k.map((c) => args[c]))).rows[0].j);
    }
    if (!/^[a-z_0-9]+$/.test(path) || init.method !== "GET") return json({ code: "PGRST100", message: "not here" }, 400);
    const cols = (url.searchParams.get("select") ?? "*").split(","), where = [], values = [];
    if (cols.some((c) => !/^[a-z_0-9*]+$/.test(c))) return json({ code: "PGRST100", message: "bad select" }, 400);
    for (const [key, value] of url.searchParams) if (!["select", "limit"].includes(key)) { if (!/^[a-z_0-9]+$/.test(key) || !value.startsWith("eq.")) return json({ code: "PGRST100", message: "bad filter" }, 400); values.push(value.slice(3)); where.push(`${key}::text=$${values.length}`); }
    const limit = Number(url.searchParams.get("limit")) || 0;
    return json((await pg.query(`select ${cols.join(",")} from public.${path}${where.length ? ` where ${where.join(" and ")}` : ""}${limit ? ` limit ${limit}` : ""}`, values)).rows);
  } catch (error) { return json({ code: error.code ?? "XX000", message: String(error.message) }, 400); }
};
