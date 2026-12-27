// Run: node --test tests/direct-chat/directorio-cambia-dos-veces.test.mjs
// A business that changes again while its page still waits to be copied (docs/infra/directorio-d1.md, section 10): the real sync over the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { loadCode } from "../../scripts/directory/d1/load.mjs";

const DIR = "cloudflare/d1/directorio/migrations/", code = await loadCode(), files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
function base(last) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) if (f.slice(0, 4) <= last) sql.exec(readFileSync(DIR + f, "utf8"));
  const prepare = (text, v = []) => { const now = () => { const s = sql.prepare(text), r = /^\s*select|\breturning\b/i.test(text); return r ? { results: s.all(...v), meta: { changes: 0 } } : { results: [], meta: { changes: Number(s.run(...v).changes) } }; }; return { bind: (...x) => prepare(text, x), now, all: async () => now(), run: async () => now(), first: async (c) => { const r = now().results[0] ?? null; return c ? r?.[c] ?? null : r; } }; };
  return { sql, prepare: (t) => prepare(t), batch: async (l) => { sql.exec("begin"); try { const r = l.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
}
/** Stores the place as the sync does: `insert ... on conflict do update`. */
const store = (db, slug, ms) => { const cols = db.sql.prepare("select name,type,\"notnull\" n,dflt_value d from pragma_table_info('place')").all().filter((c) => c.name === "slug" || c.name === "src_ms" || (c.n && c.d === null)); db.sql.prepare(`insert into place(${cols.map((c) => c.name)}) values(${cols.map(() => "?")}) on conflict(slug) do update set src_ms=excluded.src_ms`).run(...cols.map((c) => (c.name === "slug" ? slug : c.name === "src_ms" ? ms : /int|real/i.test(c.type) ? 0 : ""))); };
const todo = (db) => db.sql.prepare("select slug from page_todo").all().map((r) => r.slug);

test("with 0002 alone the second change fails; with 0004 it is noted once", () => {
  const before = base("0003"); store(before, "uno", 1); assert.throws(() => store(before, "uno", 2), /UNIQUE constraint failed: page_todo/);
  const db = base("9999"); store(db, "uno", 1); store(db, "uno", 2); store(db, "uno", 3); assert.deepEqual(todo(db), ["uno"]); db.sql.exec("delete from page_todo"); store(db, "uno", 3); store(db, "uno", 4); assert.deepEqual(todo(db), ["uno"]);
});
test("what the business edited a moment ago and the change that arrives after it: both, in the real order", async () => {
  const db = base("9999"); store(db, "uno", 1); db.sql.exec("delete from page_todo"); await db.batch(code.renewStatements(db, "uno", Date.now())); assert.deepEqual(todo(db), ["uno"]); store(db, "uno", 2); assert.deepEqual(todo(db), ["uno"]);
});
test("applying it does not touch what waits, and it can be undone", () => {
  const db = base("0003"); store(db, "uno", 1); db.sql.exec(readFileSync(DIR + "0004_page_todo.sql", "utf8")); assert.deepEqual(todo(db), ["uno"]); store(db, "uno", 2);
  db.sql.exec(readFileSync("docs/infra/rollback/d1_dir_0004_page_todo.sql", "utf8")); assert.throws(() => store(db, "uno", 3), /page_todo/);
});
