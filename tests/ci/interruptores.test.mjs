// The switches of the copies in D1 travel in one value and each Worker opens it again (src/lib/cloudflare/interruptores.ts).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";

const js = (await build({ entryPoints: ["src/lib/cloudflare/interruptores.ts"], bundle: true, write: false, format: "esm" })).outputFiles[0].text;
const { conInterruptores } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const ponerlos = (env) => {
  const f = join(mkdtempSync(join(tmpdir(), "interruptores-")), "w.jsonc"); writeFileSync(f, '{"d1_databases": [], "vars": {"OTRA": "x"}}');
  execFileSync("node", ["scripts/cloudflare/data-d1-binding.mjs", f], { env: { PATH: process.env.PATH, ...env, DATA_D1_DATABASE_ID: "f5fe9046-89fd-4753-8cf7-a0b6ac6de7db" } });
  return JSON.parse(readFileSync(f, "utf8").replace(/,(\s*[}\]])/g, "$1")).vars;
};

test("with every switch on, one value in the Worker, and each one is there again when it runs", () => {
  const nombres = [...new Set([...readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8").matchAll(/^ +([A-Z0-9_]+): \$\{\{ vars\.\1 \}\}/gm)].map((m) => m[1]))], vars = ponerlos(Object.fromEntries(nombres.map((k) => [k, "1"])));
  assert.deepEqual(Object.keys(vars), ["DATOS_D1_INTERRUPTORES", "OTRA"]);
  const DB = { prepare() {} }, env = { ...vars, DATOS_D1: DB }, abierto = conInterruptores(env);
  assert.equal(abierto.DATOS_D1, DB); assert.equal(abierto.OTRA, "x"); assert.equal(conInterruptores(env), abierto, "opened once");
  const dentro = Object.keys(abierto).filter((k) => abierto[k] === "1"); assert.ok(dentro.length > 70); for (const k of ["CHAT_D1_SYNC", "CHAT_CHECK_D1", "PLACE_D1_WRITE", "NOTICES_FROM_SITE", "CRON_ONE_QUESTION"]) assert.ok(dentro.includes(k), k);
});

test("a D1 first set to 0 is still said, never set is not, and what is off is not written", () => {
  const e = conInterruptores(ponerlos({ PLACE_D1_WRITE: "0", CHAT_D1_SYNC: "0", CHAT_D1_READ: "si" }));
  assert.equal(e.PLACE_D1_WRITE, "0"); for (const k of ["CHAT_D1_SYNC", "CHAT_D1_READ", "JOBS_D1_WRITE"]) assert.equal(k in e, false, k);
  assert.deepEqual(ponerlos({}), { OTRA: "x" });
});

test("nothing to open, or not in its form: the environment as it came; one set on its own wins", () => {
  for (const env of [{ A: "1" }, { DATOS_D1_INTERRUPTORES: "" }]) assert.equal(conInterruptores(env), env); assert.equal(conInterruptores(undefined), undefined);
  assert.deepEqual(Object.keys(conInterruptores({ DATOS_D1_INTERRUPTORES: "x=1 MAL=2 =1 BIEN=1 __proto__=1" })), ["DATOS_D1_INTERRUPTORES", "BIEN"]);
  assert.equal(conInterruptores({ DATOS_D1_INTERRUPTORES: "CHAT_D1_READ=1", CHAT_D1_READ: "0" }).CHAT_D1_READ, "0");
});

test("the three Workers open it", () => { for (const f of ["cloudflare-worker.js", "cloudflare-worker-pro.js", "cloudflare-worker-aux.js"]) assert.match(readFileSync(f, "utf8"), /conInterruptores\((?:crudo|env)\)/, f); });
