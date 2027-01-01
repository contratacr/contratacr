// node --test --test-concurrency=1 tests/analytics/campaign-ads.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { PGlite } from "@electric-sql/pglite";

const bundle = async (entry) => {
  const out = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "neutral", tsconfig: "tsconfig.json" });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
};
const migration = readFileSync("supabase/migrations/965_arrival_counts.sql", "utf8");

async function database() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role; alter default privileges in schema public grant all on tables to anon,authenticated,service_role;");
  await db.exec(migration);
  return db;
}
const as = async (db, role, sql) => { await db.exec(`set role ${role}`); try { return await db.query(sql); } finally { await db.exec("reset role"); } };

test("only the server counts and reads arrivals", async () => {
  const db = await database();
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(as(db, role, "select * from arrival_counts"), /permission denied/);
    await assert.rejects(as(db, role, "insert into arrival_counts(day,source) values(current_date,'x')"), /permission denied/);
    await assert.rejects(as(db, role, "select record_arrival('facebook','c','a')"), /permission denied/);
  }
  await assert.rejects(as(db, "service_role", "update arrival_counts set arrivals=999"), /permission denied/);
  await as(db, "service_role", "select record_arrival(' Facebook ','clientes_siempre','video vecinos')");
  await as(db, "service_role", "select record_arrival('facebook','clientes_siempre','video_vecinos')");
  await as(db, "service_role", "select record_arrival('','c','a')");
  const { rows } = await as(db, "service_role", "select source,campaign,content,arrivals from arrival_counts");
  assert.deepEqual(rows, [{ source: "facebook", campaign: "clientes_siempre", content: "video_vecinos", arrivals: 2 }]);
  await db.close();
});

test("a day has at most 200 links and values are bounded", async () => {
  const db = await database();
  await db.exec("select record_arrival('s','c',g::text) from generate_series(1,260) g; select record_arrival('s','c','1'); select record_arrival(repeat('a',500),repeat('b',500),repeat('c',500));");
  const { rows } = await db.query("select count(*)::int n, sum(arrivals)::int total, max(length(source||campaign||content))::int longest from arrival_counts");
  assert.equal(rows[0].n, 201);
  assert.equal(rows[0].total, 262);
  assert.ok(rows[0].longest <= 160);
  assert.equal((await db.query("select arrivals from arrival_counts where source='otros'")).rows[0].arrivals, 61);
  await db.close();
});

test("one row per ad, with what has no ad apart", async () => {
  const { summarizeAds } = await bundle("src/lib/admin/campaign-ads-summary.ts");
  const tag = { source: "fb", campaign: "clientes_siempre", content: "imagen_fuga" };
  const { rows, unknown } = summarizeAds({
    arrivals: [{ source: "facebook", campaign: "clientes_siempre", content: "imagen_fuga", arrivals: 7 }],
    accounts: [
      { id: "a", tag, pro: false, published: false, createdAt: "2027-01-02T15:00:00Z" },
      { id: "b", tag, pro: true, published: true, createdAt: "2027-01-02T15:00:00Z" },
      { id: "c", tag: {}, pro: false, published: false, createdAt: "2027-01-02T15:00:00Z" },
    ],
    contacts: [{ tag }, { tag: {} }],
    visits: [{ campaign: "clientes_siempre", content: "imagen_fuga" }],
    // Same Costa Rica day as the registration is not a return; the next one is.
    activity: [{ account: "a", at: "2027-01-03T02:00:00Z" }, { account: "b", at: "2027-01-03T18:00:00Z" }],
  });
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0], key: 0 }, { key: 0, source: "facebook", campaign: "clientes_siempre", content: "imagen_fuga", arrivals: 7, visits: 1, clients: 1, pros: 1, published: 1, contacts: 1, returned: 1 });
  assert.deepEqual([unknown.clients, unknown.contacts, unknown.arrivals], [1, 1, null]);
});

test("the ad survives accepting statistics on a later page, and nothing is stored before", async () => {
  const { captureAttribution } = await bundle("src/lib/analytics/attribution.ts");
  const store = new Map();
  globalThis.window = { location: { search: "?utm_source=facebook&utm_medium=paid_social&utm_campaign=clientes_siempre&utm_content=imagen_fuga", pathname: "/profesionales/plomeria" },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  globalThis.document = { referrer: "https://l.facebook.com/", cookie: "" };
  globalThis.location = { protocol: "https:" };
  assert.equal(captureAttribution(), null);
  assert.equal(store.size, 0);
  assert.equal(globalThis.document.cookie, "");
  window.location.search = ""; window.location.pathname = "/otra";
  store.set("contratacr:consent:analytics:v1", JSON.stringify({ version: "2026-10-29", choice: "accepted", at: new Date().toISOString() }));
  const saved = captureAttribution();
  assert.deepEqual([saved.campaign, saved.content, saved.landingPath], ["clientes_siempre", "imagen_fuga", "/profesionales/plomeria"]);
  assert.equal(captureAttribution().content, "imagen_fuga");
});
