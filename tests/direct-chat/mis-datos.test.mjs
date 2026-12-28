// Own data through our routes (account, professional profile, photos of notices, notifications, saved, CV documents, application draft): the real routes, session door, second
// factor gate and Supabase client, against an invented database WITHOUT row security. If a route forgot its owner filter, the
// row of the other person would be read, changed or deleted here.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { build } from "esbuild";

const ROOT = new URL("../..", import.meta.url).pathname, SITE = "https://sitio.test";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://proyecto.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "s".repeat(40) });
const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p));
async function load(contents, fakes) {
  const { outputFiles } = await build({
    stdin: { resolveDir: ROOT, loader: "ts", contents }, bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error",
    external: ["next/server", "sharp", "pdfjs-dist", "jspdf"], jsx: "automatic",
    plugins: [{ name: "app", setup(b) {
      for (const [name, code] of Object.entries(fakes)) {
        b.onResolve({ filter: new RegExp(name) }, () => ({ path: name, namespace: "fake" }));
      }
      b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({ resolveDir: ROOT, contents: fakes[path] }));
      b.onResolve({ filter: /^@\// }, ({ path }) => ({ path: file(join(ROOT, "src", path.slice(2))) }));
    } }],
  });
  const box = { exports: {} };
  new Function("module", "exports", "require", outputFiles[0].text)(box, box.exports, createRequire(import.meta.url));
  return box.exports;
}
const nothing = "module.exports = new Proxy({}, { get: () => () => null });";
const app = await load(`
  export * as cuenta from "@/app/api/me/profile/route";
  export * as ficha from "@/app/api/me/professional/route";
  export * as fotos from "@/app/api/me/actor-photos/route";
  export * as avisos from "@/app/api/notifications/route";
  export * as favoritos from "@/app/api/saved/route";
  export * as documentos from "@/app/api/cv/documento/route";
  export * as documento from "@/app/api/cv/documento/[id]/route";
  export * as postulacion from "@/app/api/jobs/applications/route";
  export { enforceApiMfa } from "@/lib/auth/api-mfa";
  export { resetSupabaseBreaker } from "@/lib/supabase/bounded-fetch";
`, {
  "^react$": "export const cache = (fn) => fn;",
  "^server-only$": "",
  "^next/headers$": "export const cookies = async () => globalThis.jar; export const headers = async () => new Headers();",
  "server-category-catalog$": "export const ensureServerCategoryCatalog = async () => {};",
  "^@/lib/(moderation/files|push/worker|after-response|jobs/empleador-server|cv/pdf-documento|cv/jspdf-node)$": nothing,
});
// The browser modules, with a browser whose account can be changed.
const browser = await load(`
  export * from "@/lib/session/own-fetch";
  export * from "@/lib/session/my-account";
  export * from "@/lib/saved/mis-guardados";
  export * from "@/lib/cv/nube";
  export * from "@/lib/notifications/mis-avisos";
`, { "^@/lib/supabase/client$": "export const createClient = () => ({ auth: { getSession: async () => ({ data: { session: globalThis.browserPerson ? { user: { id: globalThis.browserPerson } } : null } }) } });" });
const { NextRequest } = createRequire(import.meta.url)("next/server");

const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const ANA = id(1), BETO = id(2);
let db, person, fail, writes, limited, enrolled, closed;
const json = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const token = (sub) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, aal: "aal1", exp: Math.floor(Date.now() / 1000) + 3600 })}.x`;
function signIn(sub) {
  person = sub;
  globalThis.browserPerson = sub;
  const value = sub && `base64-${b64({ access_token: token(sub), refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: sub } })}`;
  const all = sub ? [{ name: "sb-proyecto-auth-token", value }] : [];
  globalThis.jar = { getAll: () => all, get: (n) => all.find((c) => c.name === n), set() {} };
}
const KEYS = { saved_items: ["user_id", "item_type", "item_id"], saved_professionals: ["client_id", "professional_id"], job_application_drafts: ["user_id", "job_id"], cv_documents: ["id"], notifications: ["id"] };

/** A small PostgREST: filters, order, limit, count and upsert. No row security on purpose. */
function table(name, url, init) {
  const rows = db[name], method = init.method ?? "GET", q = url.searchParams, headers = new Headers(init.headers);
  const filters = [...q].filter(([k]) => !["select", "order", "limit", "on_conflict", "columns"].includes(k)).map(([column, rule]) => {
    const [, op, value] = /^(\w+)\.(.*)$/s.exec(rule);
    if (op === "in") { const set = value.slice(1, -1).split(",").map((v) => v.replaceAll('"', "")); return (r) => set.includes(String(r[column])); }
    if (op === "cs") { const part = Object.entries(JSON.parse(value)); return (r) => part.every(([k, v]) => r[column]?.[k] === v); }
    const test = { eq: (a) => String(a) === value, neq: (a) => String(a) !== value, gt: (a) => String(a) > value }[op];
    assert.ok(test, rule);
    return (r) => test(r[column]);
  });
  let found = rows.filter((r) => filters.every((f) => f(r)));
  const pick = (r) => { const columns = q.get("select")?.split(","); return columns ? Object.fromEntries(columns.map((c) => [c, r[c]])) : r; };
  const prefer = headers.get("prefer") ?? "";
  if (method === "HEAD") return json(null, 200, { "content-range": `*/${found.length}` });
  if (method === "GET") {
    if (q.has("order")) { const [column] = q.get("order").split("."); found = [...found].sort((a, b) => (a[column] < b[column] ? 1 : -1)); }
    found = found.slice(0, Number(q.get("limit") ?? 1000)).map(pick);
    return headers.get("accept")?.includes("object") ? (found.length === 1 ? json(found[0]) : json({ code: "PGRST116", message: "none", details: "0 rows" }, 406)) : json(found);
  }
  const body = init.body ? JSON.parse(init.body) : null;
  writes.push({ name, method, body });
  if (method === "DELETE") { db[name] = rows.filter((r) => !found.includes(r)); return json(null, 204); }
  if (method === "PATCH") { for (const r of found) Object.assign(r, body); return prefer.includes("representation") ? json(found.map(pick)) : json(null, 204); }
  for (const row of [body].flat()) {
    const old = rows.find((r) => KEYS[name].every((k) => r[k] === row[k]));
    if (old && !prefer.includes("resolution")) return json({ code: "23505", message: "duplicate" }, 409);
    if (old && prefer.includes("merge")) Object.assign(old, row);
    if (!old) rows.push({ ...row });
  }
  return json(null, 201);
}
async function database(input, init = {}) {
  const url = new URL(typeof input === "string" ? input : input.url ?? input.href), path = url.pathname;
  if (path === "/auth/v1/user") return person ? json({ id: person, factors: [] }) : json({ error_code: "bad_jwt", msg: "no" }, 403);
  if (path.endsWith("/rpc/app_rate_limit_take")) return json({ allowed: !limited, retryAfter: 1 });
  if (path.endsWith("/rpc/session_mfa_satisfied")) return json(!enrolled);
  if (path.endsWith("/rest/v1/profiles") && url.searchParams.get("select") === "is_disabled") return json([{ is_disabled: closed }]);
  if (fail) return json(fail, fail.status ?? 500);
  if (path.endsWith("/rpc/set_public_cv_document")) { const { p_id } = JSON.parse(init.body); return json(p_id === null || db.cv_documents.some((d) => d.id === p_id && d.user_id === person && d.tipo === "cv")); }
  // The two functions of the database that answer with the row of the session.
  if (path.endsWith("/rpc/get_my_profile")) return json(db.profiles.find((r) => r.id === person) ?? null);
  if (path.endsWith("/rpc/get_my_professional")) {
    const mine = db.professionals.filter((r) => r.profile_id === person);
    return new Headers(init.headers).get("accept")?.includes("object") ? (mine.length ? json(mine[0]) : json({ code: "PGRST116", message: "none", details: "0 rows" }, 406)) : json(mine);
  }
  return table(path.replace("/rest/v1/", ""), url, init);
}
globalThis.fetch = database;
beforeEach(() => {
  fail = null; limited = false; enrolled = false; closed = false; writes = [];
  app.resetSupabaseBreaker();
  globalThis.fetch = database;
  const aviso = (n, user_id, type = "new_project", extra = {}) => ({ id: id(n), user_id, type, title: "t", message: "m", data: {}, read: false, created_at: `2026-12-2${n % 10}T00:00:00.000Z`, ...extra });
  db = {
    notifications: [aviso(10, ANA), aviso(11, ANA, "direct_message"), aviso(12, ANA, "support_reply", { data: { ticketId: id(90) } }), aviso(13, ANA, "resena_google", { read: true }), aviso(20, BETO), aviso(21, BETO, "support_reply", { data: { ticketId: id(90) } })],
    saved_items: [{ id: id(30), user_id: ANA, item_type: "job", item_id: id(70), snapshot: { title: "a" }, created_at: "1" }, { id: id(31), user_id: BETO, item_type: "job", item_id: id(71), snapshot: { title: "b" }, created_at: "2" }],
    saved_professionals: [{ client_id: ANA, professional_id: id(80), snapshot: { id: id(80) }, created_at: "1" }, { client_id: BETO, professional_id: id(81), snapshot: { id: id(81) }, created_at: "2" }],
    cv_documents: [{ id: id(40), user_id: ANA, tipo: "cv", titulo: "Ana", datos: { cv: 1 }, updated_at: "1", publico: false }, { id: id(41), user_id: BETO, tipo: "cv", titulo: "Beto", datos: { cv: 2 }, updated_at: "2", publico: false }],
    job_application_drafts: [{ user_id: BETO, job_id: id(70), datos: { nota: "Beto" } }],
    profiles: [{ id: ANA, full_name: "Ana", cedula: "101110111", phone: "88880000", avatar_url: "https://fotos.test/ana", role: "professional" }, { id: BETO, full_name: "Beto", cedula: "202220222", phone: "77770000", avatar_url: "https://fotos.test/beto", role: "professional" }],
    professionals: [{ id: id(80), profile_id: ANA, business_name: "Taller Ana", verification_status: "verified", bio: "a", whatsapp: "88880000" }, { id: id(81), profile_id: BETO, business_name: "Taller Beto", verification_status: "pending", bio: "b", whatsapp: "77770000" }],
    proposals: [{ id: id(60), professional_id: id(81) }],
  };
  signIn(ANA);
});
const request = (path, method = "GET", body, headers = {}) => new Request(`${SITE}${path}`, { method, headers: { origin: SITE, "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const ROUTES = { "/api/notifications": "avisos", "/api/saved": "favoritos", "/api/cv/documento": "documentos", "/api/jobs/applications": "postulacion" };
const call = async (path, method, body, headers) => {
  const own = /^\/api\/cv\/documento\/([^?]+)/.exec(path);
  const answer = own ? await app.documento.GET(request(path), { params: Promise.resolve({ id: own[1] }) }) : await app[ROUTES[path.split("?")[0]]][method ?? "GET"](request(path, method, body, headers));
  return { status: answer.status, body: await answer.json(), cache: answer.headers.get("cache-control") };
};
const READS = ["/api/notifications?vista=lista", "/api/notifications?vista=sin-leer", "/api/notifications?vista=total", "/api/notifications?vista=ultima", "/api/notifications?vista=resena", "/api/notifications?vista=desde&fecha=2026-12-01", "/api/saved?tipo=items", "/api/saved?tipo=profesionales", `/api/saved?claves=job:${id(70)}`, "/api/cv/documento", `/api/cv/documento/${id(40)}?datos=1`];
const WRITES = [
  ["/api/notifications", "PATCH", { todas: true }], ["/api/notifications", "PATCH", { ids: [id(10)] }], ["/api/notifications", "PATCH", { ticketId: id(90) }],
  ["/api/notifications", "DELETE", { todas: true }], ["/api/notifications", "DELETE", { ids: [id(10)] }],
  ["/api/saved", "POST", { item: { tipo: "offer", id: id(72), snapshot: {} } }], ["/api/saved", "POST", { profesionales: [{ id: id(82), snapshot: {} }] }],
  ["/api/saved", "DELETE", { item: { tipo: "job", id: id(70) } }], ["/api/saved", "DELETE", { profesional: id(80) }],
  ["/api/cv/documento", "PUT", { documentos: [{ id: id(40), tipo: "cv", titulo: "x", datos: {} }] }], ["/api/cv/documento", "PATCH", { publico: id(40) }], ["/api/cv/documento", "DELETE", { id: id(40) }],
  ["/api/jobs/applications", "PUT", { jobId: id(70), datos: { nota: "x" } }],
];
const rowsOf = (user) => JSON.stringify(Object.values(db).flat().filter((r) => (r.user_id ?? r.client_id) === user));

test("signed out: nothing is read or written", async () => {
  signIn(null);
  for (const path of READS) assert.equal((await call(path)).status, 401, path);
  for (const w of WRITES) assert.equal((await call(...w)).status, 401, w.join(" "));
  assert.deepEqual(writes, []);
});
test("every answer is private and is never stored", async () => {
  for (const path of READS) { const r = await call(path); assert.equal(r.status, 200, path); assert.match(r.cache, /private/); assert.match(r.cache, /no-store/); }
  for (const w of WRITES) { const r = await call(...w); assert.equal(r.status, 200, JSON.stringify(w)); assert.match(r.cache, /no-store/); }
});
test("reading brings only the own rows", async () => {
  for (const path of READS) assert.doesNotMatch(JSON.stringify((await call(path)).body), new RegExp([id(20), id(21), id(31), id(71), id(81), id(41), "Beto", BETO].join("|")), path);
  assert.deepEqual((await call("/api/notifications?vista=lista")).body.items.map((a) => a.id), [id(13), id(12), id(11), id(10)]);
  assert.equal((await call("/api/notifications?vista=total")).body.count, 3);
  assert.equal((await call("/api/notifications?vista=desde&fecha=2026-12-20T12:00:00Z")).body.count, 2);
  assert.deepEqual((await call("/api/notifications?vista=ultima")).body.items.map((a) => a.id), [id(12)]);
  assert.deepEqual((await call(`/api/saved?claves=job:${id(70)},job:${id(71)},offer:${id(70)}`)).body, { claves: [`job:${id(70)}`] });
  assert.equal((await call(`/api/cv/documento/${id(41)}?datos=1`)).status, 404);
  assert.deepEqual((await call(`/api/cv/documento/${id(40)}?datos=1`)).body, { datos: { cv: 1 } });
});
test("no write reaches the rows of another person", async () => {
  const before = rowsOf(BETO);
  for (const w of [...WRITES,
    ["/api/notifications", "PATCH", { ids: [id(20), id(21)] }], ["/api/notifications", "DELETE", { ids: [id(20), id(21)] }],
    ["/api/saved", "DELETE", { item: { tipo: "job", id: id(71) } }], ["/api/saved", "DELETE", { profesional: id(81) }], ["/api/cv/documento", "DELETE", { id: id(41) }],
  ]) { await call(...w); assert.equal(rowsOf(BETO), before, JSON.stringify(w)); }
  assert.equal((await call("/api/cv/documento", "PUT", { documentos: [{ id: id(41), tipo: "cv", titulo: "mío", datos: {} }] })).status, 409);
  assert.equal((await call("/api/cv/documento", "PATCH", { publico: id(41) })).status, 404);
  assert.equal(rowsOf(BETO), before);
});
test("a person or a column sent by the browser is ignored", async () => {
  const extra = { user_id: BETO, client_id: BETO, userId: BETO };
  const before = rowsOf(BETO);
  await call("/api/notifications", "PATCH", { ids: [id(10)], read: false, title: "cambiado", type: "admin_attention", ...extra });
  assert.deepEqual(writes.pop().body, { read: true });
  await call("/api/saved", "POST", { ...extra, item: { tipo: "offer", id: id(72), snapshot: { title: "x" }, created_at: "0", ...extra } });
  assert.deepEqual(writes.pop().body, { user_id: ANA, item_type: "offer", item_id: id(72), snapshot: { title: "x" } });
  await call("/api/saved", "POST", { profesionales: [{ id: id(82), snapshot: {}, created_at: "0", ...extra }] });
  assert.deepEqual(writes.pop().body, [{ client_id: ANA, professional_id: id(82), snapshot: {} }]);
  await call("/api/cv/documento", "PUT", { documentos: [{ id: id(42), tipo: "carta", titulo: "t", datos: {}, publico: true, updated_at: "9", ...extra }] });
  assert.deepEqual(writes.pop().body, { id: id(42), user_id: ANA, tipo: "carta", titulo: "t", datos: {} });
  await call("/api/jobs/applications", "PUT", { jobId: id(70), datos: { nota: "Ana" }, status: "submitted", ...extra });
  assert.deepEqual(Object.keys(writes.pop().body).sort(), ["datos", "job_id", "updated_at", "user_id"]);
  assert.equal(rowsOf(BETO), before);
});
test("own rows change as before", async () => {
  await call("/api/notifications", "PATCH", { ticketId: id(90) });
  assert.deepEqual(db.notifications.filter((a) => a.read).map((a) => a.id), [id(12), id(13)]);
  await call("/api/notifications", "PATCH", { todas: true });
  assert.ok(db.notifications.filter((a) => a.user_id === ANA).every((a) => a.read));
  await call("/api/notifications", "DELETE", { todas: true });
  assert.deepEqual(db.notifications.filter((a) => a.user_id === ANA), []);
  // A saved professional is added or left as it is (the database never let a person change that row).
  await call("/api/saved", "POST", { profesionales: [{ id: id(80), snapshot: { id: "otro" } }] });
  assert.deepEqual(db.saved_professionals[0].snapshot, { id: id(80) });
  assert.equal((await call("/api/cv/documento", "PUT", { documentos: [{ id: id(40), tipo: "cv", titulo: "Nuevo", datos: { cv: 3 } }, { id: id(43), tipo: "cv", titulo: "Otro", datos: {} }] })).status, 200);
  assert.deepEqual(db.cv_documents.filter((d) => d.user_id === ANA).map((d) => d.titulo), ["Nuevo", "Otro"]);
});
test("requests that are not valid, not from the site, too big or too many", async () => {
  for (const w of [["/api/notifications", "PATCH", {}], ["/api/notifications", "DELETE", { ids: [] }], ["/api/notifications", "DELETE", { ids: ["1"] }], ["/api/saved", "POST", { item: { tipo: "place", id: id(1), snapshot: {} } }], ["/api/saved", "DELETE", {}],
    ["/api/cv/documento", "PUT", { documentos: [{ id: id(40), tipo: "otro", titulo: "", datos: {} }] }], ["/api/cv/documento", "PATCH", {}], ["/api/cv/documento", "DELETE", {}], ["/api/jobs/applications", "PUT", { jobId: id(70), datos: [] }]]) assert.equal((await call(...w)).status, 400, JSON.stringify(w));
  for (const path of ["/api/notifications?vista=todo", "/api/notifications?vista=desde", "/api/saved", "/api/saved?claves=job:1"]) assert.equal((await call(path)).status, 400, path);
  for (const [path, method, body] of WRITES) assert.equal((await call(path, method, body, { origin: "https://otro.test" })).status, 403);
  assert.equal((await call("/api/notifications", "PATCH", { ids: [id(10)], x: "x".repeat(20_000) })).status, 413);
  limited = true;
  for (const w of WRITES) assert.equal((await call(...w)).status, 429);
  assert.deepEqual(writes, []);
});
test("a pending second factor stops every route, at the door and in the database", async () => {
  enrolled = true;
  for (const path of [...READS, "/api/jobs/applications"]) {
    const answer = await app.enforceApiMfa(new NextRequest(`${SITE}${path}`, { headers: { cookie: globalThis.jar.getAll().map((c) => `${c.name}=${c.value}`).join("; ") } }));
    assert.equal(answer?.status, 403, path);
    assert.equal((await answer.json()).code, "MFA_REQUIRED");
  }
  fail = { status: 403, code: "42501", message: "MFA_REQUIRED" };
  for (const w of [...READS.slice(0, 10).map((p) => [p]), ...WRITES]) { const r = await call(...w); assert.equal(r.status, 403, w.join(" ")); assert.equal(r.body.code, "MFA_REQUIRED"); }
  assert.deepEqual(writes, []);
});
test("a database error is never a 200 nor shows its text", async () => {
  fail = { status: 500, code: "XX000", message: "relation secreta" };
  for (const w of [...READS.map((p) => [p]), ...WRITES]) { app.resetSupabaseBreaker(); const r = await call(...w); assert.equal(r.status, 503, w.join(" ")); assert.doesNotMatch(JSON.stringify(r.body), /secreta/); }
});

// ── The browser side ────────────────────────────────────────────────────────
const wire = () => { const seen = []; globalThis.fetch = async (path, init = {}) => {
  if (!String(path).startsWith("/api/")) return database(path, init);
  seen.push([init.method, path]);
  const { status, body } = await call(path, init.method, init.body && JSON.parse(init.body));
  return json(body, status);
}; return seen; };
test("browser: one request for all the buttons of a list, and «could not ask» is not «not saved»", async () => {
  const seen = wire();
  const keys = Array.from({ length: 60 }, (_, i) => `job:${id(100 + i)}`);
  assert.deepEqual(await Promise.all([`job:${id(70)}`, `job:${id(71)}`, `job:${id(70)}`].map((k) => browser.estaGuardado(ANA, k))), [true, false, true]);
  assert.equal(seen.length, 1);
  await Promise.all(keys.map((k) => browser.estaGuardado(ANA, k)));
  assert.equal(seen.length, 3);
  fail = { status: 500, code: "XX000", message: "x" };
  assert.equal(await browser.estaGuardado(ANA, `job:${id(70)}`), null);
  assert.equal(await browser.quitarItem(ANA, "job", id(70)), false);
  assert.equal(await browser.leerGuardados(ANA), null);
});
test("browser: with another account in the session nothing is asked for this screen", async () => {
  const seen = wire();
  signIn(BETO);
  assert.equal(await browser.leerAvisos(ANA, "vista=lista"), null);
  assert.equal(await browser.marcarLeidos(ANA, { todas: true }), false);
  signIn(null);
  assert.equal(await browser.leerDeLaNube(), null);
  assert.deepEqual(seen, []);
});
test("browser: no connection answers null or false and never throws", async () => {
  globalThis.fetch = async () => { throw new TypeError("network"); };
  assert.equal(await browser.leerAvisos(ANA, "vista=lista"), null);
  assert.equal(await browser.contarAvisos(ANA, "vista=total"), null);
  assert.equal(await browser.borrarAvisos(ANA, { todas: true }), false);
  assert.equal(await browser.leerDeLaNube(), null);
  assert.equal(await browser.guardarEnLaNube([{ id: id(40), tipo: "cv", titulo: "", datos: {} }]), false);
  assert.equal(await browser.elegirCvPublico(null), false);
});
test("browser: big documents are sent in several requests", async () => {
  const seen = wire(), datos = { foto: "x".repeat(290_000) };
  assert.equal(await browser.guardarEnLaNube(Array.from({ length: 8 }, (_, i) => ({ id: id(50 + i), tipo: "cv", titulo: `d${i}`, datos }))), true);
  assert.equal(seen.length, 3);
  assert.equal((await browser.leerDeLaNube()).length, 9);
  assert.equal(await browser.guardarEnLaNube([]), true);
});

const ask = async (handler, path, method = "GET", body, headers) => {
  const answer = await handler[method](request(path, method, body, headers));
  return { status: answer.status, body: await answer.json(), cache: answer.headers.get("cache-control") };
};
const accountOf = (user) => JSON.stringify([db.profiles.filter((r) => r.id === user), db.professionals.filter((r) => r.profile_id === user)]);
const MINE = [["cuenta", "/api/me/profile"], ["cuenta", "/api/me/profile?campos=avatar"], ["ficha", "/api/me/professional"], ["ficha", "/api/me/professional?campos=resumen"]];

test("account and professional profile: signed out, nothing is read or written", async () => {
  signIn(null);
  for (const [name, path] of MINE) assert.equal((await ask(app[name], path)).status, 401, path);
  assert.equal((await ask(app.cuenta, "/api/me/profile", "PATCH", { values: { full_name: "x" } })).status, 401);
  assert.equal((await ask(app.ficha, "/api/me/professional", "PATCH", { id: id(80), values: { bio: "x" } })).status, 401);
  assert.equal((await ask(app.fotos, "/api/me/actor-photos", "POST", { profiles: [BETO] })).status, 401);
  assert.deepEqual(writes, []);
});
test("account and professional profile: only the own row is read, whoever the address names", async () => {
  for (const [name, path] of MINE) {
    const r = await ask(app[name], `${path}${path.includes("?") ? "&" : "?"}id=${BETO}&userId=${BETO}&profile_id=${BETO}`);
    assert.equal(r.status, 200, path); assert.match(r.cache, /private, no-store/);
    assert.doesNotMatch(JSON.stringify(r.body), /Beto|202220222|77770000|fotos\.test\/beto/, path);
  }
  assert.deepEqual((await ask(app.cuenta, "/api/me/profile?campos=avatar")).body, { profile: { avatar_url: "https://fotos.test/ana" } });
  assert.deepEqual((await ask(app.ficha, "/api/me/professional?campos=resumen")).body, { professional: { id: id(80), business_name: "Taller Ana", verification_status: "verified" } });
  db.professionals = db.professionals.filter((r) => r.profile_id !== ANA);
  assert.deepEqual((await ask(app.ficha, "/api/me/professional?campos=resumen")).body, { professional: null });
  assert.deepEqual((await ask(app.ficha, "/api/me/professional")).body, { professional: null });
});
test("another account cannot be written, and no column outside the list reaches the database", async () => {
  const before = accountOf(BETO);
  // Another person's profile id changes no row.
  assert.deepEqual((await ask(app.ficha, "/api/me/professional", "PATCH", { id: id(81), values: { bio: "x" }, profile_id: BETO })).body, { rows: [] });
  await ask(app.cuenta, "/api/me/profile", "PATCH", { values: { full_name: "Ana dos" }, id: BETO, userId: BETO });
  assert.equal(accountOf(BETO), before);
  writes = [];
  for (const column of ["role", "email", "id", "is_disabled", "client_identity_status", "onboarding_completed"]) {
    const r = await ask(app.cuenta, "/api/me/profile", "PATCH", { values: { full_name: "x", [column]: "admin" } });
    assert.equal(r.status, 403, column); assert.equal(r.body.code, "42501");
  }
  for (const column of ["profile_id", "id", "slug", "verification_status", "rating", "review_count", "is_banned", "hourly_rate"]) {
    assert.equal((await ask(app.ficha, "/api/me/professional", "PATCH", { id: id(80), values: { bio: "x", [column]: BETO } })).status, 403, column);
  }
  for (const body of [{}, { values: {} }, { values: [] }]) assert.equal((await ask(app.cuenta, "/api/me/profile", "PATCH", body)).status, 400);
  assert.equal((await ask(app.ficha, "/api/me/professional", "PATCH", { values: { bio: "x" } })).status, 400);
  assert.equal((await ask(app.cuenta, "/api/me/profile", "PATCH", { values: { full_name: "x" } }, { origin: "https://otro.test" })).status, 403);
  assert.deepEqual(writes, []);
});
const wireAccount = () => { globalThis.fetch = async (path, init = {}) => {
  if (!String(path).startsWith("/api/")) return database(path, init);
  const [name] = [["cuenta", "/api/me/profile"], ["ficha", "/api/me/professional"]].find(([, prefix]) => String(path).startsWith(prefix));
  const { status, body } = await ask(app[name], path, init.method, init.body && JSON.parse(init.body));
  return json(body, status);
}; };
test("own account and profile are saved as before, and the screen learns why when they are not", async () => {
  wireAccount();
  assert.deepEqual(await browser.saveMyProfile({ full_name: "Ana dos", phone: null }, ANA), { error: null });
  assert.equal(db.profiles[0].full_name, "Ana dos"); assert.equal(db.profiles[0].phone, null);
  assert.deepEqual(await browser.saveMyProfessional(id(80), { bio: "nueva", workplaces: [] }, ANA), { data: [{ id: id(80) }], error: null });
  assert.equal(db.professionals[0].bio, "nueva");
  fail = { code: "23505", message: "duplicate key value violates unique constraint", status: 409 };
  const repeated = await browser.saveMyProfile({ cedula: "202220222" }, ANA);
  assert.equal(repeated.error.code, "23505");
  assert.doesNotMatch(JSON.stringify(repeated), /unique constraint/);
  fail = { code: "PGRST204", message: "Could not find the 'x' column", status: 400 };
  assert.match((await browser.saveMyProfessional(id(80), { bio: "x" }, ANA)).error.message, /PGRST204/);
});
test("the screen of one account neither reads nor changes another one that signed in meanwhile", async () => {
  wireAccount();
  signIn(BETO);
  const before = accountOf(BETO);
  assert.equal((await browser.readMyProfile(ANA)).data, null);
  assert.ok((await browser.saveMyProfile({ full_name: "Ana" }, ANA)).error);
  assert.deepEqual((await browser.saveMyProfessional(id(80), { bio: "de Ana" })).data, []);
  assert.equal(accountOf(BETO), before);
});
test("photos beside notices: only photos, only the three public columns", async () => {
  const r = await ask(app.fotos, "/api/me/actor-photos", "POST", { proposals: [id(60)], profiles: [ANA] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { photos: { [ANA]: "https://fotos.test/ana", [BETO]: "https://fotos.test/beto", [id(81)]: "https://fotos.test/beto", [id(60)]: "https://fotos.test/beto" } });
  assert.equal((await ask(app.fotos, "/api/me/actor-photos", "POST", { profiles: ["x"] })).status, 400);
  assert.deepEqual(writes, []);
});
