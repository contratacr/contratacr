// The transfer of a whole business, tried with whatever is on the two sides (docs/infra/negocio-en-objetos.md, section 8). Not a test: pase.test.mjs and, with PASE=1,
// the comparator when a file of scenes ends. Nothing leaves this machine.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

export async function transfer(changes = []) {
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export * from "./src/lib/pro/core/transfer"; export { MIGRATIONS } from "./src/lib/pro/core/migrations";` }, bundle: true, write: false, format: "esm", plugins: [{ name: "changes", setup(b) {
    b.onLoad({ filter: /src\/lib\/pro\/core\/.*\.ts$/ }, async ({ path }) => { let contents = await readFile(path, "utf8"); for (const [file, from, to] of changes) if (path.endsWith(`/${file}`)) { assert.ok(contents.includes(from), `${file}: "${from}" is not there`); contents = contents.replace(from, () => to); } return { contents, loader: "ts" }; });
  } }] });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
}
/** The rows of one owner as the site reads them: JSON, by its table or by the one that says whose they are. */
export async function rowsOf(q, t, owner) {
  const rows = {};
  for (const { name, owner: column, through } of t.TABLES.values()) {
    const [text, values] = column ? [`select to_jsonb(whole) r from ${name} whole where ${column} = $1`, [owner]] : [`select to_jsonb(whole) r from ${name} whole where ${through[0]} = any($1::uuid[])`, [rows[through[1]].map((r) => r.id)]];
    rows[name] = (await q(text, values)).map((r) => r.r);
  }
  return rows;
}
/** What the object says that the database makes in its own way, or does not say: left out of the comparison of the rows. */
const NOT = ["planned", "jobCatalogHistory", "notices"];
/** The comparator gives another id to one of two changes made by one key (_comercial.mjs), and the code of a link says also the business only in the object. Who did what in a team is told in two ways on purpose (_equipo.mjs); hours without a name are hours without a name. The types of the start are made up by each side until one is used. */
const plain = (k, { ...r }) => { if (k === "history" && "entity" in r) { delete r.person; delete r.name; } if ("person_name" in r) r.person_name ??= ""; if (k === "jobTypes" && r.name === null) delete r.id; if ("shared" in r && !r.client) { r.shared = 0; r.service = null; } if (r.code) r.code = r.code.slice(-20); return r; };
// No revision is revision zero.
const steady = (rows) => rows.map((r) => JSON.stringify(sort(r)).replaceAll("11111111-0000-4000", "00000000-0000-4000")).filter((r) => r !== '{"revision":0}').sort();
const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : typeof v === "string" && /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(v) ? new Date(v).toISOString() : typeof v === "string" && /^-?\d+\.\d+$/.test(v) ? String(Number(v)) : v);
export function equal(ours, theirs, where) { for (const k of Object.keys(theirs)) if (!NOT.includes(k)) assert.deepEqual(steady(ours[k].map((r) => plain(k, r))), steady(theirs[k].map((r) => plain(k, r))), `${where}: other rows in ${k}`); }

/**
 * There: the rows of the database in a new object say the same as they did, and there is nothing to bring back.
 * Back: with nothing in the database, what the object of the comparator has, made by itself, is written there and says the same.
 */
export async function roundTrip({ t, q, db, states, owner, fresh, native }) {
  const rows = await rowsOf(q, t, owner), { tables, left } = t.toObject(rows, owner, Date.now()), there = fresh.of(owner), before = await states.postgres(q, owner), where = `business ${owner}`;
  const got = await there.receive({ owner, tables, version: t.MIGRATIONS.length }); assert.deepEqual(got.ok, true, `${where}: ${got.message}`);
  const now = await states.object((queries) => there.tables(queries), owner);
  if (!left.length) equal(now, before, `${where}, there`);
  const all = await there.everything({ owner }); assert.equal(all.used, false);
  assert.deepEqual(t.compare(rows, all.tables, owner, Date.now()).differences.slice(0, 3), [], `${where}: something to bring back without a change`);

  const own = await native.of(owner).everything({ owner }); if (!own) return { left, back: 0 };
  await db.exec("begin");
  try {
    await db.exec("set local session_replication_role = replica");
    for (const { name, owner: column, through } of [...t.TABLES.values()].reverse()) if (column) await q(`delete from ${name} where ${column} = $1`, [owner]); else await q(`delete from ${name} where ${through[0]} = any($1::uuid[])`, [rows[through[1]].map((r) => r.id)]);
    // Answers of changes and other things of the same business that are not of the transfer, which would stand on nothing.
    for (const { child } of await q("with recursive down(t) as (select conrelid from pg_constraint where contype='f' and confrelid=any($1::regclass[]) union select c.conrelid from pg_constraint c join down on c.confrelid=down.t where contype='f') select t::regclass::text child from down where t<>all($1::regclass[])", [[...t.TABLES.keys()]])) await db.exec(`delete from ${child}`);
    await db.exec("set local session_replication_role = origin");
    const { differences } = t.compare({}, own.tables, owner, Date.now()), sql = t.backSql(differences, own.tables, owner);
    await db.exec(sql.replace(/^begin;\n/, "").replace(/\ncommit;\n$/, "\n"));
    const mine = await states.object((queries) => native.of(owner).tables(queries), owner), theirs = await states.postgres(q, owner);
    equal(mine, theirs, `${where}, back`);
    assert.deepEqual(t.compare(await rowsOf(q, t, owner), own.tables, owner, Date.now()).differences.slice(0, 3), [], `${where}: something is missing after coming back`);
    return { left, back: differences.length };
  } finally { await db.exec("rollback"); }
}
