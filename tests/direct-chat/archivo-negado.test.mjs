import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const out = await build({ entryPoints: ["src/lib/files/leftover.ts"], bundle: true, write: false, format: "esm", platform: "node", plugins: [{ name: "x", setup(b) {
  b.onResolve({ filter: /^\.\/index$/ }, () => ({ path: "files", namespace: "x" })); b.onLoad({ filter: /.*/, namespace: "x" }, () => ({ contents: "export const fileBucket=(db,bucket)=>({remove:async(p)=>{db.gone.push([bucket,...p]);return{error:null}}})" })); } }] });
const { removeRefused, surelyRefused } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const base = (held) => ({ gone: [], from: () => ({ select: () => ({ eq: () => ({ limit: async () => held }) }) }) }), none = { data: [], error: null };
const run = async (error, { created = true, held = none } = {}) => { const db = base(held); await removeRefused(db, "b", { path: "p", created }, error, { table: "t", column: "c" }); return db.gone; };

test("a sure refusal takes away the file that this request stored", async () => { for (const code of ["42501", "PT409", "22023", "23514"]) assert.deepEqual(await run({ code }), [["b", "p"]], code); });
test("a lost answer keeps the file: the record may exist", async () => { for (const error of [null, undefined, {}, { code: "" }, { code: "08006" }, { code: "40003" }, { code: "57P01" }, { code: "57014x" }]) { assert.equal(surelyRefused(error), false); assert.deepEqual(await run(error), []); } });
test("a file that was already there, or that a record holds, is never taken away", async () => { const error = { code: "42501" };
  assert.deepEqual(await run(error, { created: false }), []); assert.deepEqual(await run(error, { held: { data: [{ c: "p" }], error: null } }), []); assert.deepEqual(await run(error, { held: { data: null, error: { code: "08006" } } }), []); });
