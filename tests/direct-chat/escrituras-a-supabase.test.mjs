// Every write that goes to Supabase is in the list, which says whether it already has a way to Cloudflare (docs/infra/lo-que-queda-en-supabase.md). A new one stops here until somebody decides.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { functionsThatWrite, listed, pairs, writesInCode, writesOf } from "../../scripts/cambio/escrituras.mjs";

const list = listed(), DOC = readFileSync("docs/infra/lo-que-queda-en-supabase.md", "utf8").split("## Escrituras sin camino a Cloudflare")[1].split("\n## ")[0];

test("the code and the list say the same writes, and how many of each", () => {
  const code = new Set(pairs(writesInCode())), known = list.flatMap((g) => pairs(g.escrituras));
  assert.equal(new Set(known).size, known.length, "one write is in two groups");
  assert.deepEqual([...code].filter((p) => !known.includes(p)), [], "new writes to Supabase: decide their way and put them in scripts/cambio/escrituras.json (node scripts/cambio/escrituras.mjs)");
  assert.deepEqual(known.filter((p) => !code.has(p)), [], "these are no longer in the code: take them out of the list");
});

test("each group has a state, and the document names each one that has no way yet, with its functions, tables and count", () => {
  for (const g of list) {
    assert.ok(["camino", "falta", "cuentas", "mi-negocio", "cola", "lectura"].includes(g.estado), g.nombre);
    if (g.estado !== "falta") continue;
    const row = DOC.split("\n").find((l) => l.startsWith(`| ${g.nombre} |`)); assert.ok(row, `the document does not have a row for "${g.nombre}"`);
    for (const w of Object.keys(g.escrituras)) assert.ok(row.includes(`\`${w.split(" ")[1]}`) || w.includes("por variable"), `${g.nombre}: ${w}`);
    assert.ok(g.peso && g.falta && row.includes(g.falta), g.nombre);
  }
  const missing = list.filter((g) => g.estado === "falta");
  assert.ok(DOC.includes(`**${missing.reduce((n, g) => n + pairs(g.escrituras).length, 0)} escrituras en ${missing.length} grupos no tienen camino**`), "the total of the document");
});

test("the reader sees a new write however it is written, and does not take a read for one", () => {
  const writes = new Map([["dir_x", true], ["dir_read", false]]), of = (s) => writesOf(`export{};${s}`, "a.ts", writes);
  assert.deepEqual(of("await db.from('t').insert({})"), ["tabla t insert"]);
  assert.deepEqual(of("await (db\n .from(`t`) as any)\n .update({})"), ["tabla t update"]);
  assert.deepEqual(of("db.from(on ? 'a' : 'b').delete()"), ["tabla a delete", "tabla b delete"]);
  assert.deepEqual(of("db.from(T).upsert(r);db.rpc(name)"), ["tabla por variable upsert", "función por variable"]);
  assert.deepEqual(of("db.rpc('dir_x');db.rpc('dir_x');db.rpc('never_seen')"), ["función dir_x", "función dir_x", "función never_seen"]);
  assert.deepEqual(of("db.from('t').select('*');db.rpc('dir_read');Array.from(x)"), []);
  assert.equal(functionsThatWrite().get("dir_listing_mutate"), true);
});
