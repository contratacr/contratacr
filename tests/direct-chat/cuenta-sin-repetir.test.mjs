// Run: node --test tests/direct-chat/cuenta-sin-repetir.test.mjs
// What the browser asks of its own account on every load (docs/infra/cuenta-sin-repetir.md): the real modules, with an invented server and page.
// Contracts: the same thing is not asked twice, a reading that began before a change never answers one that comes after it, and nothing of one
// account is given to another.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { build } from "esbuild";

const load = async () => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export * from "./src/lib/session/my-account"; export * from "./src/lib/dashboard-bootstrap-cache"; export * from "./src/lib/account-capability"; export * from "./src/lib/dashboard-prefetch-cache";` },
    bundle: true, write: false, format: "cjs", platform: "browser", logLevel: "error", alias: { "@": "./src" },
    plugins: [{ name: "app", setup(b) { b.onResolve({ filter: /supabase\/client$/ }, () => ({ path: "client", namespace: "fake" })); b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: "export const createClient = () => ({ auth: { getSession: async () => ({ data: { session: globalThis.who ? { user: { id: globalThis.who } } : null } }) } });" })); } }],
  });
  const box = { exports: {} }; new Function("module", "exports", outputFiles[0].text)(box, box.exports); return box.exports;
};
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const ANA = "ana", BETO = "beto", realNow = Date.now;
let app, asked, server, hold, rows;
console.warn = () => {};
beforeEach(async () => {
  Date.now = realNow; asked = []; hold = null; server = { down: false, old: false, bothFail: false }; globalThis.who = ANA;
  rows = { ana: { profile: { id: ANA, full_name: "Ana", role: "client" }, professional: null }, beto: { profile: { id: BETO, full_name: "Beto", role: "professional" }, professional: { id: "p1", business_name: "Taller Beto", profile_id: BETO } } };
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  globalThis.window = Object.assign(new EventTarget(), { sessionStorage: store(), localStorage: store() }); globalThis.sessionStorage = window.sessionStorage; globalThis.localStorage = window.localStorage;
  globalThis.fetch = async (path, init = {}) => {
    asked.push(`${init.method ?? "GET"} ${path}`); const mine = structuredClone(rows[globalThis.who]); await hold;
    const answer = (body, status = 200) => new Response(JSON.stringify(body), { status });
    if (server.down) return answer({ error: "x" }, 503);
    if (init.method === "PATCH") { Object.assign(rows[globalThis.who].profile, JSON.parse(init.body).values); return answer({ ok: true }); }
    if (server.rev) {
      const at = new URL(path, "https://site.test"), rev = server.rev[globalThis.who]; if (rev && at.searchParams.get("rev") === rev) return answer({ igual: true });
      const { profile, professional } = mine, extra = rev ? { rev } : {}; return answer(at.searchParams.get("campos") === "cuenta" ? { professional, profile, ...extra } : path.includes("professional") ? { professional, ...extra } : { profile, ...extra });
    }
    if (path.endsWith("campos=cuenta")) return server.bothFail ? answer({ error: "x" }, 503) : answer(server.old ? { professional: mine.professional } : mine);
    if (path.endsWith("campos=barra")) return answer({ role: mine.profile.role, professional: mine.professional });
    return answer(path.includes("professional") ? { professional: mine.professional } : { profile: mine.profile });
  };
  app = await load();
});
const pair = (id) => Promise.all([app.readMyProfessional(id), app.readMyProfile(id)]);

test("the two rows asked for at the same instant are one request with the same answer; alone, each is as before", async () => {
  globalThis.who = BETO; const [pro, own] = await pair(BETO); assert.deepEqual([pro, own], [{ data: rows.beto.professional, error: null }, { data: rows.beto.profile, error: null }]); assert.deepEqual(asked, ["GET /api/me/professional?campos=cuenta"]);
  asked = []; assert.equal((await app.readMyProfile(BETO)).data.full_name, "Beto"); assert.equal((await app.readMyProfessional(BETO)).data.id, "p1"); assert.deepEqual(asked, ["GET /api/me/profile", "GET /api/me/professional"]);
  asked = []; globalThis.who = ANA; assert.deepEqual((await pair(ANA)).map((r) => r.data?.id ?? null), [null, ANA], "an account without a professional row"); assert.equal(asked.length, 1);
});
test("if the two together fail, or the server is of the version before, each asks by itself", async () => {
  for (const k of ["bothFail", "old"]) { asked = []; server[k] = true; const r = await pair(ANA); server[k] = false; assert.equal(r[1].data.id, ANA, k); assert.equal(r[0].error, null, k); assert.equal(asked.length, 3, k); }
  server.down = true; const r = await pair(ANA); assert.ok(r[0].error && r[1].error); assert.equal(r[0].data, null);
});
test("a reading that began before a change does not answer the one that comes after", async () => {
  let go; hold = new Promise((ok) => { go = ok; }); const before = pair(ANA); await new Promise((ok) => setTimeout(ok, 5)); rows.ana.profile.full_name = "Ana dos"; const after = pair(ANA); await new Promise((ok) => setTimeout(ok, 5)); go();
  assert.equal((await before)[1].data.full_name, "Ana"); assert.equal((await after)[1].data.full_name, "Ana dos"); assert.equal(asked.length, 2);
});
test("two accounts at the same instant are never mixed, and the screen of one does not read the other", async () => {
  const [a, b] = await Promise.all([app.readMyProfile(ANA), app.readMyProfessional(BETO)]); assert.equal(a.data.id, ANA); assert.ok(b.error); assert.deepEqual(asked, ["GET /api/me/profile"]);
  globalThis.who = BETO; assert.ok((await pair(ANA)).every((r) => r.error && r.data === null)); assert.ok((await app.readMyBar(ANA)).error);
});
test("the bar asks for the role and the summary, nothing else", async () => {
  globalThis.who = BETO; const { data } = await app.readMyBar(BETO); assert.equal(data.role, "professional"); assert.deepEqual(asked, ["GET /api/me/professional?campos=barra"]);
  const bar = readFileSync("src/components/landing/landing-navbar.tsx", "utf8"); assert.doesNotMatch(bar, /readMyProfile\b|readMyProfessional/); assert.match(bar, /capacidadReciente\(user\.id\)/);
});
test("what the server painted is worth five minutes, per account; a failure is never remembered", async () => {
  const beto = { userId: BETO, role: "admin", hasProfessionalProfile: true, capabilityKnown: true, businessName: "Taller Beto" }; assert.equal(app.capacidadVigente(BETO), null);
  app.sembrarCapacidad(beto); assert.deepEqual(app.capacidadVigente(BETO), beto); assert.equal(app.capacidadVigente(ANA), null); assert.deepEqual(app.leerCapacidadGuardada(BETO), beto);
  Date.now = () => realNow() + 5 * 60_000 + 1; assert.equal(app.capacidadVigente(BETO), null); Date.now = realNow;
  app.recordarCapacidad({ ...beto, userId: ANA, capabilityKnown: false }); assert.equal(app.capacidadVigente(ANA), null); assert.equal(app.leerCapacidadGuardada(ANA), null);
  app.clearDashboardCache(); assert.equal(app.capacidadVigente(BETO), null, "signing out");
  // The page only says it when it read both rows without a failure, and the browser only believes the first page of the document.
  const page = readFileSync("src/app/[locale]/layout.tsx", "utf8"), auth = readFileSync("src/hooks/use-auth.ts", "utf8"); assert.match(page, /initialAccountRead = !fotoError && !fichaError && !!data;/); assert.match(auth, /!documentoNuevo \|\| !initialUser \|\| !initialAccountRead\) return null;/); assert.equal(auth.split("fotoDelServidor : null").length, 2, "only the first check");
});
test("the panel that opens right after the warm-up does not ask again: on its way, just arrived, once and only for that account", async () => {
  let go; hold = new Promise((ok) => { go = ok; }); app.prefetchDashboardBootstrap(ANA); app.prefetchDashboardBootstrap(ANA); await new Promise((ok) => setTimeout(ok, 5)); const onItsWay = app.takeWarmBootstrap(ANA); assert.ok(onItsWay); go(); assert.equal((await onItsWay).profile.id, ANA); assert.equal(asked.length, 1);
  assert.equal(app.takeWarmBootstrap(ANA), null, "once"); app.prefetchDashboardBootstrap(ANA); assert.equal(asked.length, 1, "already kept"); assert.equal(app.takeWarmBootstrap(ANA), null);
  const warm = async () => { app.clearDashboardCache(); app.prefetchDashboardBootstrap(ANA); await new Promise((ok) => setTimeout(ok, 10)); };
  await warm(); assert.ok(app.takeWarmBootstrap(ANA)); await warm(); assert.equal(app.takeWarmBootstrap(BETO), null, "another account"); await warm(); Date.now = () => realNow() + 6_000; assert.equal(app.takeWarmBootstrap(ANA), null, "a while ago"); Date.now = realNow;
  server.down = true; await warm(); assert.equal(await app.takeWarmBootstrap(ANA), null, "failed: the panel asks as always");
});
test("a tab opened in the background asks when it is looked at", async () => {
  document.visibilityState = "hidden"; app.prefetchDashboardBootstrap(ANA); app.prefetchDashboardBootstrap(ANA); await new Promise((ok) => setTimeout(ok, 5)); assert.equal(asked.length, 0);
  document.visibilityState = "visible"; document.dispatchEvent(new Event("visibilitychange")); document.dispatchEvent(new Event("visibilitychange")); await new Promise((ok) => setTimeout(ok, 5)); assert.equal(asked.length, 1); assert.ok(app.getDashboardCache(app.dashboardBootstrapKey(ANA)));
});
test("with a mark from the server the rows are asked for again only when they changed, and never across accounts (docs/infra/ficha-propia-d1.md)", async () => {
  const both = "GET /api/me/professional?campos=cuenta"; globalThis.who = BETO; server.rev = { beto: "r1", ana: "r1" };
  const first = await pair(BETO); assert.deepEqual(asked, [both]); asked = []; const again = await pair(BETO); assert.deepEqual(asked, [`${both}&rev=r1`]); assert.deepEqual(again, first); assert.deepEqual(Object.keys(again[1].data), Object.keys(first[1].data));
  // What a screen does with its answer does not reach the next one; and one row alone uses them too.
  again[1].data.full_name = "otra"; asked = []; assert.deepEqual(await app.readMyProfile(BETO), first[1]); assert.deepEqual(await app.readMyProfessional(BETO), first[0]); assert.deepEqual(asked, ["GET /api/me/profile?rev=r1", "GET /api/me/professional?rev=r1"]);
  // Changed on another device: the new ones, and from there on their mark.
  rows.beto.profile.full_name = "Beto dos"; server.rev.beto = "r2"; assert.equal((await pair(BETO))[1].data.full_name, "Beto dos"); asked = []; await pair(BETO); assert.deepEqual(asked, [`${both}&rev=r2`]);
  // Saved here: read again, also if the server still gave the old mark.
  await app.saveMyProfile({ full_name: "Beto tres" }, BETO); asked = []; assert.equal((await pair(BETO))[1].data.full_name, "Beto tres"); assert.deepEqual(asked, [both]);
  // Another account with the same mark, and a screen that does not say whose it is, do not use them.
  globalThis.who = ANA; asked = []; assert.deepEqual((await pair(ANA)).map((r) => r.data?.id ?? null), [null, ANA]); assert.deepEqual(asked, [both]); asked = []; await app.readMyProfile(); assert.deepEqual(asked, ["GET /api/me/profile"]);
  // One row alone does not make up the other one.
  await app.readMyProfile(ANA); asked = []; assert.equal((await pair(ANA))[0].error, null); assert.deepEqual(asked, [both]);
  // Without a connection they stay; signed out, or with the switch off, they go.
  server.down = true; assert.ok((await pair(ANA))[0].error); server.down = false; asked = []; await pair(ANA); assert.deepEqual(asked, [`${both}&rev=r1`]);
  globalThis.who = null; assert.ok((await pair(ANA))[1].error); globalThis.who = ANA; asked = []; await pair(ANA); assert.deepEqual(asked, [both]); app.forgetMyRows(); asked = []; await pair(ANA); assert.deepEqual(asked, [both], "signing out"); server.rev = {}; await pair(ANA); asked = []; await pair(ANA); assert.deepEqual(asked, [both]);
});
test("signing out forgets the rows in every place that clears the panel", () => { const auth = readFileSync("src/hooks/use-auth.ts", "utf8"); assert.equal(auth.split("clearDashboardCache();").length, auth.split("forgetMyRows();").length); });
