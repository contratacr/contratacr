// Run: node --test tests/direct-chat/datos-personales-d1.test.mjs
// No contact, no name of somebody and no link with a code of a person in D1 (docs/infra/datos-personales-en-d1.md). The document is the list of what is allowed: a table or a
// column that is not in it fails here. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";
import { listas, revisar } from "./_datos.mjs";
import { LEFT, SQL0071, SQL926 } from "./_fuente.mjs";

const read = (f) => readFileSync(f, "utf8"), DIR = "cloudflare/d1/datos/migrations", DOC = read("docs/infra/datos-personales-en-d1.md");
const out = await build({ stdin: { contents: "export * from './src/lib/data-d1/tables';export * from './src/lib/data-d1/sync';export {REGISTRO} from './src/lib/datos/registro';export {resenasPro} from './src/lib/datos/resenas_pro';", resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", external: ["server-only"] });
const app = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text.replace(/import "server-only";/g, "")).toString("base64")}`);
const OF_AREAS = listas(DOC, "3.", true), OTHERS = listas(DOC, "4.", false);
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort(), data = (upTo = files.length) => { const sql = new DatabaseSync(":memory:"); for (const f of files.slice(0, upTo)) sql.exec(read(`${DIR}/${f}`)); return sql; };
const columns = (sql, t) => sql.prepare("select name,type from pragma_table_info(?)").all(t);

test("every column of a copy that may say something of a person is in the list, and nothing else is in it", () => {
  for (const [t, spec] of Object.entries(app.TABLES)) assert.deepEqual(revisar(t, Object.fromEntries(Object.entries(spec).map(([c, k]) => [c, k === "text" || k === "json"])), OF_AREAS), []);
  assert.deepEqual(Object.keys(OF_AREAS).filter((t) => !app.TABLES[t]), []);
});

test("the same of every other table of that D1, as its migrations leave it", () => {
  const sql = data(), internal = /^_|(^|_)id$/, engine = new Map([...app.REGISTRO, /* not registered yet: its migration is already there */ app.resenasPro].flatMap((a) => a.tablas.map((t) => [t.en, t])));
  for (const { name: t } of sql.prepare("select name from sqlite_master where type='table'").all()) {
    const real = columns(sql, t);
    if (app.TABLES[t]) assert.deepEqual(real.map((c) => c.name).filter((c) => !c.startsWith("_")).sort(), Object.keys(app.TABLES[t]).sort(), t);
    else assert.deepEqual(revisar(t, Object.fromEntries(real.filter((c) => !internal.test(c.name)).map((c) => [c.name, /text/i.test(c.type) && !["hora", "dia", "uuid"].includes(engine.get(t)?.columnas[c.name]?.tipo)])), OTHERS, engine.get(t)?.selladas?.flatMap((c) => [c, `${c}_h`])), []);
  }
  const there = new Set(sql.prepare("select name from sqlite_master where type='table'").all().map((r) => r.name)); assert.deepEqual(Object.keys(OTHERS).filter((t) => !there.has(t)), []);
});

test("a new column of that kind fails until somebody writes it down, and contact fails also written as anything but public", () => {
  const people = Object.fromEntries(Object.entries(app.TABLES.chat_people).map(([c, k]) => [c, k === "text"]));
  for (const c of ["phone", "whatsapp", "client_email", "full_name", "share_token", "cedula", "correo"]) assert.equal(revisar("chat_people", { ...people, [c]: true }, OF_AREAS).length, 1, c);
  assert.equal(revisar("chat_people", { ...people, note: true }, OF_AREAS).length, 1); assert.equal(revisar("nueva", { body: true }, OF_AREAS).length, 1); assert.deepEqual(revisar("nueva", { status: true, at: false }, OF_AREAS), []);
  const written = { nueva: { publico: [], decidir: ["phone"], sin: [] } }; assert.equal(revisar("nueva", { phone: true }, written).length, 1); assert.deepEqual(revisar("nueva", { phone: true }, { nueva: { publico: ["phone"], decidir: [], sin: [] } }), []);
  assert.equal(revisar("chat_people", { avatar_url: true, business_name: true, slug: true }, { chat_people: { publico: ["business_name"], decidir: ["avatar_url", "gone"], sin: [] } }).length, 1, "nor one that is no longer there");
});

test("926 leaves in each copy the same columns as the application, and 0071 deletes the rest from D1", () => {
  const kept = Object.fromEntries([...SQL926.matchAll(/^ \('(\w+)','\{([\w,]+)\}'/gm)].map(([, t, c]) => [t, c.split(",").sort()]));
  assert.deepEqual(Object.keys(kept).sort(), Object.keys(app.WITHDRAWN_COLUMNS).sort());
  for (const [t, c] of Object.entries(kept)) assert.deepEqual(c, Object.keys(app.TABLES[t]).sort(), t);
  // What was copied, with the tables and columns of before; after, not a trace.
  const sql = data(files.indexOf("0071_copies_with_less.sql")), SECRET = "88887777-secreto", gone = ["quote_rows", "support_case_rows", "support_message_rows", ...Object.keys(LEFT)];
  const put = (t, secret) => { const c = columns(sql, t).map((x) => x.name); sql.prepare(`insert into ${t}(${c}) values(${c.map(() => "?")})`).run(...c.map((x) => (secret.includes(x) ? SECRET : /^_(at|seen)$/.test(x) ? 0 : "x"))); };
  for (const [t, c] of Object.entries(app.WITHDRAWN_COLUMNS)) put(t, c); for (const t of gone) put(t, columns(sql, t).map((c) => c.name).filter((c) => !c.startsWith("_")));
  const dump = () => sql.prepare("select name from sqlite_master where type='table'").all().map(({ name }) => JSON.stringify(sql.prepare(`select * from ${name}`).all())).join(); assert.ok(dump().includes(SECRET));
  sql.exec(SQL0071); assert.ok(!dump().includes(SECRET)); for (const t of Object.keys(app.WITHDRAWN_COLUMNS)) assert.equal(sql.prepare(`select count(*) n from ${t}`).get().n, 1, `${t} keeps its rows`);
  assert.equal(sql.prepare("select count(*) n from copy_state where area in('cotizaciones','soporte','correo','auditoria')").get().n, 0); assert.equal(sql.prepare("select v from copy_state where area='guardados' and k='complete'").get().v, "0");
  // Undone, the columns are back and empty; done again, the same.
  sql.exec(read("docs/infra/rollback/d1_0071_copies_with_less.sql")); for (const t of gone) assert.equal(sql.prepare(`select count(*) n from ${t}`).get().n, 0); assert.ok(!dump().includes(SECRET)); sql.exec(SQL0071);
});

test("what the source still gives is thrown away as it arrives, before 926 too", async () => {
  // With 0071 and before it: the columns that are still there stay empty (`shared` arrives with 0071, and its list waits for it).
  for (const upTo of [files.length, files.indexOf("0071_copies_with_less.sql")]) {
  const sql = data(upTo), written = [], db = { prepare: (text) => ({ bind: (...v) => ({ text, v, run: async () => { written.push(JSON.stringify(v)); return { meta: { changes: Number(sql.prepare(text).run(...v).changes) } }; } }) }), batch: async (l) => { for (const { text, v } of l) { written.push(JSON.stringify(v)); sql.prepare(text).run(...v); } return l.map(() => ({ meta: { changes: 1 }, results: [] })); } };
  for (const [t, gone] of Object.entries(app.WITHDRAWN_COLUMNS)) {
    const r = Object.fromEntries([...Object.keys(app.TABLES[t]).filter((c) => c !== "shared").map((c) => [c, app.TABLES[t][c] === "num" ? 1 : app.TABLES[t][c] === "bool" ? true : app.TABLES[t][c] === "json" ? {} : "a"]), ...gone.map((c) => [c, "88887777-secreto"])]);
    await app.applyRows(db, t, { at: 5, rows: [{ k: '["a"]', h: "h", r }], gone: [] }, 1); assert.equal(sql.prepare(`select count(*) n from ${t}`).get().n, 1, t);
  }
  assert.ok(!written.join().includes("secreto"));
  }
});

test("no route reads the areas that left, and their switches do not stop a deploy that still has them", () => {
  const all = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, read(`src/${f}`)]);
  assert.deepEqual(all.filter(([, t]) => /(?:Area|Areas)\([^)]*["'](?:cotizaciones|soporte|correo|auditoria)["']/.test(t)).map(([f]) => f), []); for (const a of ["cotizaciones", "soporte", "correo", "auditoria"]) assert.ok(!app.AREA_NAMES.includes(a));
  const names = /const switches = \[([^\]]*)\]/.exec(read("scripts/cloudflare/data-d1-binding.mjs"))[1]; for (const n of ["QUOTES", "SUPPORT", "EMAIL", "AUDIT"]) assert.ok(names.includes(`"${n}"`), n);
});
