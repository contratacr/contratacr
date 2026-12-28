// Run: node --test tests/direct-chat/directorio-carga-sin-pausa.test.mjs
// Businesses that keep arriving while the copy of the directory runs (docs/infra/directorio-d1.md, section 11): the real sync over the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { loadCode } from "../../scripts/directory/d1/load.mjs";

const DIR = "cloudflare/d1/directorio/migrations/", code = await loadCode(), HOST = "base.test";
function d1() {
  const sql = new DatabaseSync(":memory:"); for (const f of readdirSync(DIR).filter((x) => x.endsWith(".sql")).sort()) sql.exec(readFileSync(DIR + f, "utf8"));
  const prepare = (text, v = []) => { const now = () => { const s = sql.prepare(text); return /^\s*select|\breturning\b/i.test(text) ? { results: s.all(...v), meta: { changes: 0 } } : { results: [], meta: { changes: Number(s.run(...v).changes) } }; };
    return { now, bind: (...x) => prepare(text, x), run: async () => now(), all: async () => now(), first: async (k) => { const r = now().results[0] ?? null; return k && r ? r[k] : r; } }; };
  return { sql, prepare: (t) => prepare(t), batch: async (l) => { sql.exec("begin"); try { const r = l.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
}
const place = (slug, ms) => ({ slug, name: `Negocio ${slug}`, vertical: { id: "restaurant", nameEs: "Restaurantes", nameEn: "Restaurants", pathEs: "restaurantes", pathEn: "restaurants" }, address: { adminArea1: "San José", adminArea2: "Central", adminArea3: null, locality: null, line: null },
  phone: null, lat: 9.9, lng: -84.1, precision: "exact", ratingAvg: null, ratingCount: 0, level: "imported", attributes: {}, createdAt: "2026-12-01T00:00:00Z", updatedAt: new Date(ms).toISOString(), hasWebsite: false, hasPhoto: false, hasContactLink: false,
  ownerManaged: false, teamAdded: false, reservations: false, offers: [], hours: [], menuPrice: null, menuInfo: null });
/** The source: `arrive` new businesses each time it is asked for changes, so the log is never empty. */
function source(now, arrive) {
  const s = { log: [], all: new Map(), n: 0, asked: [], fail: false };
  s.rpc = async (name, a) => {
    s.asked.push(name);
    if (name === "dir_sync_changes") {
      s.log = s.log.filter(([id]) => !a.p_done.includes(id)); if (s.fail) throw new Error("does not answer");
      const rows = [...s.log.slice(0, a.p_limit)]; for (let i = 0; i < arrive(s); i++) { const slug = `n${++s.n}`; s.all.set(slug, now()); s.log.push([s.n, slug, false]); } return { gap: false, rows };
    }
    if (name === "dir_sync_slugs") return { rows: [...s.all].slice(0, a.p_limit), next: null };
    if (name === "dir_sync_places") return { places: a.p_slugs.map((x) => place(x, s.all.get(x))), sectionNames: ["restaurantes"] };
    return { places: a.p_slugs.map((slug) => ({ slug, listed: true, owned: false, card: {}, page: { place: { slug, hours: [] }, offers: [], events: [] } })) };
  };
  return s;
}
test("a load that does not stop: the copy stays up to date, the pages are copied and nothing is lost", async () => {
  let now = Date.parse("2026-12-27T18:00:00Z"); const db = d1(), clock = () => (now += 20), s = source(clock, (x) => (x.stop ? 0 : 7)), state = (k) => Number(db.sql.prepare("select v from state where k=?").get(k).v), count = (t) => Number(db.sql.prepare(`select count(*) n from ${t}`).get().n);
  for (let i = 0; i < 40; i++) { const at = now, r = await code.syncDirectoryCopy(db, s.rpc, HOST, clock); assert.equal(r.reason ?? r.pagesReason, undefined); assert.ok(state("fresh_at") >= at, "up to date in every run"); assert.equal(count("page_todo"), 0); now = at + 60_000; }
  assert.ok(count("place") >= 7 * 38); s.stop = true;
  for (let i = 0; i < 2; i++) { await code.syncDirectoryCopy(db, s.rpc, HOST, clock); now += 60_000; }
  assert.equal(count("place"), s.n); assert.equal(count("page"), s.n); assert.deepEqual(s.log, []);
});
test("a whole answer means that there may be more: it goes on until the last one, in the same run", async () => {
  let now = Date.parse("2026-12-27T18:00:00Z"); const db = d1(), clock = () => (now += 20), s = source(clock, () => 0); await code.syncDirectoryCopy(db, s.rpc, HOST, clock); now += 60_000;
  for (let i = 0; i < 1_100; i++) { s.all.set(`n${++s.n}`, now); s.log.push([s.n, `n${s.n}`, false]); } const r = await code.syncDirectoryCopy(db, s.rpc, HOST, clock);
  assert.equal(r.changes, 1_100); assert.equal(r.written, 1_100); assert.deepEqual(s.log, []); assert.equal(Number(db.sql.prepare("select count(*) n from place").get().n), 1_100);
});
test("when the confirmation fails nothing is lost: the same ones are copied again later", async () => {
  let now = Date.parse("2026-12-27T18:00:00Z"); const db = d1(), clock = () => (now += 20), s = source(clock, (x) => (x.n < 5 ? 5 : 0)); await code.syncDirectoryCopy(db, s.rpc, HOST, clock); now += 60_000; const { error } = console; console.error = () => {};
  const rpc = async (n, a) => { if (n === "dir_sync_changes" && a.p_done.length) throw new Error("does not answer"); return s.rpc(n, a); }; const r = await code.syncDirectoryCopy(db, rpc, HOST, clock); console.error = error; assert.match(r.reason, /does not answer/); assert.equal(s.log.length, 5);
  now += 6 * 60_000; await code.syncDirectoryCopy(db, s.rpc, HOST, clock); now += 60_000; await code.syncDirectoryCopy(db, s.rpc, HOST, clock); assert.deepEqual(s.log, []); assert.equal(Number(db.sql.prepare("select count(*) n from place").get().n), 5);
});
test("the bench refuses what it does not know", () => {
  assert.throws(() => execFileSync("node", ["scripts/directory/d1/load-size.mjs", "--project=x"], { stdio: "pipe" }), /I do not know/);
});
