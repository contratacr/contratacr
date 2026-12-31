// The switches of the copies in D1 travel in one value and each Worker opens it again (src/lib/cloudflare/interruptores.ts).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Without esbuild: this step of CI runs before the packages are installed.
const { conInterruptores } = await import("../../src/lib/cloudflare/interruptores.ts");
const ponerlos = (env) => {
  const f = join(mkdtempSync(join(tmpdir(), "interruptores-")), "w.jsonc"); writeFileSync(f, '{"d1_databases": [], "vars": {"OTRA": "x", "RATE_LIMIT_DO": "1"}}');
  execFileSync("node", ["scripts/cloudflare/data-d1-binding.mjs", f], { env: { PATH: process.env.PATH, ...env, DATA_D1_DATABASE_ID: "f5fe9046-89fd-4753-8cf7-a0b6ac6de7db" } });
  return JSON.parse(readFileSync(f, "utf8").replace(/,(\s*[}\]])/g, "$1")).vars;
};

test("with every switch on, one value in the Worker, and each one is there again when it runs", () => {
  const nombres = [...new Set([...readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8").matchAll(/^ +([A-Z0-9_]+): \$\{\{ vars\.\1 \}\}/gm)].map((m) => m[1]))].filter((k) => k !== "D1_SWITCHES"), vars = ponerlos(Object.fromEntries(nombres.map((k) => [k, "1"])));
  assert.deepEqual(Object.keys(vars), ["DATOS_D1_INTERRUPTORES", "OTRA", "RATE_LIMIT_DO"]);
  const DB = { prepare() {} }, env = { ...vars, DATOS_D1: DB }, abierto = conInterruptores(env);
  assert.equal(abierto.DATOS_D1, DB); assert.equal(abierto.OTRA, "x"); assert.equal(conInterruptores(env), abierto, "opened once");
  const dentro = Object.keys(abierto).filter((k) => abierto[k] === "1"); assert.ok(dentro.length > 70); for (const k of ["CHAT_D1_SYNC", "CHAT_CHECK_D1", "PLACE_D1_WRITE", "NOTICES_FROM_SITE", "CRON_ONE_QUESTION"]) assert.ok(dentro.includes(k), k);
});

test("a D1 first set to 0 is still said, never set is not, and what is off is not written", () => {
  const e = conInterruptores(ponerlos({ PLACE_D1_WRITE: "0", CHAT_D1_SYNC: "0", CHAT_D1_READ: "si" }));
  assert.equal(e.PLACE_D1_WRITE, "0"); for (const k of ["CHAT_D1_SYNC", "CHAT_D1_READ", "JOBS_D1_WRITE"]) assert.equal(k in e, false, k);
  assert.deepEqual(ponerlos({}), { OTRA: "x", RATE_LIMIT_DO: "1" });
});

test("nothing to open, or not in its form: the environment as it came; one set on its own wins", () => {
  for (const env of [{ A: "1" }, { DATOS_D1_INTERRUPTORES: "" }]) assert.equal(conInterruptores(env), env); assert.equal(conInterruptores(undefined), undefined);
  assert.deepEqual(Object.keys(conInterruptores({ DATOS_D1_INTERRUPTORES: "x=1 MAL=2 =1 BIEN=1 __proto__=1" })), ["DATOS_D1_INTERRUPTORES", "BIEN"]);
  assert.equal(conInterruptores({ DATOS_D1_INTERRUPTORES: "CHAT_D1_READ=1", CHAT_D1_READ: "0" }).CHAT_D1_READ, "0");
});

test("the three Workers open it", () => { for (const f of ["cloudflare-worker.js", "cloudflare-worker-pro.js", "cloudflare-worker-aux.js"]) assert.match(readFileSync(f, "utf8"), /conInterruptores\((?:crudo|env)\)/, f); });

// An Environment of GitHub holds 100 variables: the new switches travel in one (2026-12-27).
test("the switches that go together in D1_SWITCHES are the same as with their own variable, which wins; one that is not known stops the deploy", () => {
  assert.deepEqual(ponerlos({ D1_SWITCHES: "COMPARE_D1_SYNC=1  COMPARE_D1_READ=1" }), ponerlos({ COMPARE_D1_SYNC: "1", COMPARE_D1_READ: "1" }));
  assert.equal("COMPARE_D1_READ" in conInterruptores(ponerlos({ D1_SWITCHES: "COMPARE_D1_READ=1", COMPARE_D1_READ: "0" })), false);
  assert.equal(conInterruptores(ponerlos({ D1_SWITCHES: "PLACE_D1_WRITE=0" })).PLACE_D1_WRITE, "0");
  // The assistant travels there too: on with 1, and with 0 or without it, off (docs/asistente/rondas.md, round 92).
  assert.equal(conInterruptores(ponerlos({ D1_SWITCHES: "COMPARE_D1_SYNC=1 ASISTENTE_ORDEN=1" })).ASISTENTE_ORDEN, "1");
  for (const e of [{ D1_SWITCHES: "ASISTENTE_ORDEN=0" }, {}]) assert.equal("ASISTENTE_ORDEN" in conInterruptores(ponerlos(e)), false);
  for (const mal of ["COMPARA_D1_READ=1", "COMPARE_D1_READ=si", "COMPARE_D1_READ"]) assert.throws(() => ponerlos({ D1_SWITCHES: mal }));
});

// The push queue is a Worker of its own: the workflow decides it, and nothing says "on" to the site without its binding.
test("PUSH_COLA_DO may also go in D1_SWITCHES: its own variable wins, and the site hears of it only from push-binding.mjs", () => {
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), dice = [...yml.matchAll(/^ +if: \$\{\{ (.*PUSH_COLA_DO.*) \}\}$/gm)].map((m) => m[1]); assert.equal(dice.length, 1);
  // The operators of GitHub that this condition uses are those of JavaScript; a variable that does not exist is an empty text.
  const corre = (vars, env = {}) => new Function("vars", "env", "contains", "format", `return ${dice[0]}`)({ PUSH_COLA_DO: "", D1_SWITCHES: "", ...vars }, { EFFECTIVE_MODE: "deploy-preview", EFFECTIVE_SPLIT: "true", ...env }, (a, b) => a.toLowerCase().includes(b.toLowerCase()), (t, x) => t.replace("{0}", x));
  for (const [vars, si] of [[{}, false], [{ PUSH_COLA_DO: "1" }, true], [{ PUSH_COLA_DO: "0" }, false], [{ D1_SWITCHES: "PUSH_COLA_DO=1" }, true], [{ D1_SWITCHES: "COMPARE_D1_SYNC=1 PUSH_COLA_DO=1  COMPARE_D1_READ=1" }, true], [{ D1_SWITCHES: "PUSH_COLA_DO=0 COMPARE_D1_SYNC=1" }, false],
    [{ D1_SWITCHES: "X_PUSH_COLA_DO=1 PUSH_COLA_DO=10" }, false], [{ D1_SWITCHES: "PUSH_COLA_DO=1", PUSH_COLA_DO: "0" }, false], [{ D1_SWITCHES: "PUSH_COLA_DO=0", PUSH_COLA_DO: "1" }, true]]) assert.equal(corre(vars), si, JSON.stringify(vars));
  assert.equal(corre({ D1_SWITCHES: "PUSH_COLA_DO=1" }, { EFFECTIVE_SPLIT: "false" }), false); assert.equal(corre({ D1_SWITCHES: "PUSH_COLA_DO=1" }, { EFFECTIVE_MODE: "otro" }), false);
  assert.deepEqual(ponerlos({ D1_SWITCHES: "COMPARE_D1_SYNC=1 PUSH_COLA_DO=1" }), ponerlos({ COMPARE_D1_SYNC: "1" }));
  assert.deepEqual(ponerlos({ D1_SWITCHES: "COMPARE_D1_SYNC=1 FILES_R2=1" }), ponerlos({ COMPARE_D1_SYNC: "1" }), "the bucket of the files has its own script");
  const poner = (env) => { const f = join(mkdtempSync(join(tmpdir(), "push-")), "w.jsonc"); writeFileSync(f, '{"vars": {"OTRA": "x"}}'); execFileSync("node", ["scripts/cloudflare/push-binding.mjs", f], { env: { PATH: process.env.PATH, ...env } }); return readFileSync(f, "utf8"); };
  assert.equal(poner({ D1_SWITCHES: "PUSH_COLA_DO=1" }), '{"vars": {"OTRA": "x"}}', "without the Worker of the queue, the queue of Supabase goes on"); assert.match(poner({ PUSH_COLA_WORKER: "contratacr-push-preview" }), /"PUSH_COLA_DO": "1"/);
});
