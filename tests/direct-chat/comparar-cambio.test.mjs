// Run: node --test tests/direct-chat/comparar-cambio.test.mjs
// The comparison of the night of the change (scripts/data-d1/_tabla.mjs; docs/infra/salida-de-supabase.md, section 9): the real reading of the copies and its real tables of D1 on
// SQLite; Supabase is here a list of rows that answers as area_sync_list and area_sync_rows (the real ones: compare.mjs --bench, with --break).
// Contracts: every difference is found, with its table, its id and its columns; nothing that a person wrote is said; it writes nowhere.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { bundler, d1, uid } from "./_d1-primero.mjs";
import { canonical, only, safeId, tableComparer } from "../../scripts/data-d1/_tabla.mjs";

const code = await bundler({})("export * from './src/lib/data-d1/tables';export * from './src/lib/data-d1/areas';"), SECRET = "Persona Inventada 8888-0001";
let db, source, asked; const tool = tableComparer(code, { wait: false });
const row = (n, more = {}) => ({ ...Object.fromEntries(Object.keys(code.TABLES.proposals).map((c) => [c, null])), id: uid(n), project_id: uid(n + 1000), professional_id: uid(900), message: SECRET, start_when: "pronto", status: "pending", needs_visit: n % 2 === 0, price: n * 10.5, ...more });
const put = (r) => { const cols = Object.keys(code.TABLES.proposals); db.sql.prepare(`insert into proposals(_k,_h,_at,_seen,${cols}) values(?,'',0,0,${cols.map(() => "?")})`).run(JSON.stringify([r.id]), ...cols.map((c) => (typeof r[c] === "boolean" ? Number(r[c]) : r[c] && typeof r[c] === "object" ? JSON.stringify(r[c]) : r[c]))); };
const rpc = only.rpc(async (name, a) => { asked.push(name); const all = source.map((r) => ({ k: JSON.stringify([r.id]), r })).sort((x, y) => (x.k < y.k ? -1 : 1));
  if (name === "area_sync_rows") return { rows: all.filter((x) => a.p_keys.includes(x.k)) }; const from = all.filter((x) => a.p_after === null || x.k > a.p_after).slice(0, a.p_limit); return { rows: from.map((x) => [x.k, "h"]), next: from.length === a.p_limit ? from.at(-1).k : null }; });
const query = only.query(async (sql) => { asked.push(sql); return db.sql.prepare(sql).all(); }), compare = () => tool.compareTable(rpc, query, "solicitudes", "proposals");
beforeEach(() => { db = d1(["0001_areas", "0016_requests"]); asked = []; source = Array.from({ length: 450 }, (_, i) => row(i + 1)); source.forEach(put); });

test("equal: every row and the sums, across pages, and nothing to say", async () => {
  const r = await compare(); assert.deepEqual([r.source, r.copy, r.same, r.missing, r.different, r.extra, r.sumsOff], [450, 450, 450, 0, 0, 0, []]); assert.ok(r.sums > 1); assert.deepEqual(tool.lines("solicitudes", r), []);
});

test("each kind of difference is found, with its id and its columns, and without what it says", async () => {
  db.sql.exec(`delete from proposals where id='${uid(3)}';update proposals set message='Otra Persona',price=1 where id='${uid(205)}';update proposals set status='declined' where id='${uid(449)}'`); put(row(777));
  const r = await compare(), said = tool.lines("solicitudes", r); assert.deepEqual([r.missing, r.different, r.extra, r.same], [1, 2, 1, 447]);
  assert.deepEqual(said, ["  only in Supabase, 1:", `    ${uid(3)}`, "  only in D1, 1:", `    ${uid(777)}`, "  different, 2:", `    ${uid(205)} (message, price)`, `    ${uid(449)} (status)`]);
  assert.ok(!/Persona|8888|declined/.test(JSON.stringify(r))); assert.deepEqual(tool.lines("solicitudes", r, 1).slice(-2), [`    ${uid(205)} (message, price)`, "    and 1 more"]);
});

test("a column that is only empty on one side is a difference; the order of the keys of a JSON is not", async () => {
  source[0].start_when = ""; db.sql.exec(`update proposals set start_when=null where id='${uid(1)}'`); const r = await compare(); assert.deepEqual(r.rows, [{ what: "different", id: uid(1), columns: ["start_when"] }]);
  assert.equal(canonical({ b: 1, a: [{ d: 1, c: 2 }] }), canonical({ a: [{ c: 2, d: 1 }], b: 1 }));
});

test("the sums are each database's own: a number that D1 adds differently is said even with every row equal", async () => {
  const other = only.query(async (sql) => (/coalesce\(sum/.test(sql) ? db.sql.prepare(sql).all().map((x) => ({ ...x, price: x.price + 1 })) : db.sql.prepare(sql).all())), r = await tool.compareTable(rpc, other, "solicitudes", "proposals");
  assert.deepEqual([r.same, r.sumsOff], [450, ["price"]]); assert.deepEqual(tool.lines("solicitudes", r), ["  the sum is not the same: price"]);
});

test("an id that is text could be the name of somebody: it is a mark, the same each time", () => {
  assert.equal(safeId("chat", JSON.stringify([uid(1), 7, "2026-12-27"])), `${uid(1)} · 7 · 2026-12-27`); const mark = safeId("enlaces", '["persona-inventada"]'); assert.match(mark, /^#[0-9a-f]{10}$/); assert.equal(mark, safeId("enlaces", '["persona-inventada"]')); assert.notEqual(mark, safeId("enlaces", '["otra"]')); assert.equal(safeId("catalogo", '["plomeria"]'), "plomeria"); assert.match(safeId("x", "88880001x"), /^#/);
});

test("it only reads, whatever it is asked", async () => {
  await compare(); assert.ok(asked.every((x) => /^(area_sync_(list|rows)$|select )/.test(x)));
  for (const bad of ["delete from proposals", "update proposals set message=''", "select 1;delete from proposals", "with x as(select 1) delete from proposals", " insert into proposals(id) values('a')"]) await assert.rejects(query(bad), /only a select/); await assert.rejects(rpc("area_apply", {}), /only the two/);
  assert.equal((await query("select ';' x"))[0].x, ";");
});
