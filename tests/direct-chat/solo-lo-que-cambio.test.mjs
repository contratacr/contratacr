import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import { build } from "esbuild";

// readChangedOnly (src/lib/edge-cache/public-rpc-core.ts): the database is asked on every visit and sends the whole answer only
// when it changed. What it says now always wins over the kept copy.
const { outputFiles } = await build({ entryPoints: ["src/lib/edge-cache/public-rpc-core.ts"], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent" });
const { readChangedOnly } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

let stored, brand, asked, fails;
beforeEach(() => {
  stored = new Map(); brand = { branches: ["a", "b"] }; asked = []; fails = null;
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    match: async (k) => stored.get(k.url)?.clone(), put: async (k, r) => { stored.set(k.url, r); }, delete: async (k) => stored.delete(k.url),
  } } });
});
const database = async (known) => {
  asked.push(known);
  if (fails) return { data: null, error: fails };
  if (!brand) return { data: null, error: null };
  const v = JSON.stringify(brand);
  return { data: v === known ? { v } : { v, brand: structuredClone(brand) }, error: null };
};
const read = (ask = database) => readChangedOnly(ask, "dir_brand_public", { p_slug: "x" }, "brand");

test("the second visit gets the same answer without receiving it again", async () => {
  const first = await read(), second = await read();
  assert.deepEqual(second, first);
  assert.deepEqual(asked, [null, JSON.stringify(brand)]);
});

test("a hidden branch is out of the next answer, and a hidden brand is nothing", async () => {
  await read();
  brand = { branches: ["b"] };
  assert.deepEqual((await read()).data, { branches: ["b"] });
  brand = null;
  assert.deepEqual(await read(), { data: null, error: null });
});

test("a failure is a failure, never the kept copy", async () => {
  await read();
  fails = { code: "57014" };
  assert.deepEqual(await read(), { data: null, error: { code: "57014" } });
});

test("«the same» without a kept copy asks for all of it, and no cache still works", async () => {
  let n = 0;
  const odd = async (known) => (n++ === 0 ? { data: { v: "1" }, error: null } : database(known));
  assert.deepEqual((await read(odd)).data, brand);
  Reflect.deleteProperty(globalThis, "caches");
  assert.deepEqual((await read()).data, brand);
});
