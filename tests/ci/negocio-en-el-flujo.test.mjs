// "Administrar mi negocio" in objects, in the deploy (docs/infra/negocio-en-objetos.md): off nothing changes; on, all three Workers are bound to it or none goes out.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const WRANGLERS = ["wrangler.pro.jsonc", "wrangler.aux.jsonc", "wrangler.jsonc"], ON = { PRO_NEGOCIO_DO: "1", NEGOCIO_WORKER: "contratacr-negocio-preview" };
const bind = (text, env, script = "business") => { const f = join(mkdtempSync(join(tmpdir(), "negocio-")), "w.jsonc"); writeFileSync(f, text); execFileSync("node", [`scripts/cloudflare/${script}-binding.mjs`, f], { env: { PATH: process.env.PATH, ...env }, stdio: "pipe" }); return readFileSync(f, "utf8"); };

test("off, the three files stay as they are; on, each one has the binding and the switch", () => {
  for (const name of WRANGLERS) {
    const text = readFileSync(name, "utf8");
    for (const env of [{}, { PRO_NEGOCIO_DO: "0" }, { PRO_NEGOCIO_DO: "" }, { NEGOCIO_WORKER: ON.NEGOCIO_WORKER }]) assert.equal(bind(text, env), text, name);
    const on = bind(text, ON); assert.match(on, /\{"name":"NEGOCIO","class_name":"Negocio","script_name":"contratacr-negocio-preview"\}/); assert.match(on, /"PRO_NEGOCIO_DO": "1"/);
    // With the messages bound before, both are there, in one block.
    const both = bind(bind(text, { MENSAJES_WORKER: "contratacr-mensajes-preview" }, "messages"), ON); assert.equal(both.match(/"durable_objects"/g).length, 1); assert.match(both, /"NEGOCIO"/); assert.match(both, /"MENSAJES"/);
  }
});
test("to try the transfer the binding is there and the switch says so, which is not on", () => {
  const text = readFileSync("wrangler.jsonc", "utf8"), out = bind(text, { ...ON, PRO_NEGOCIO_DO: "pase" }); assert.match(out, /"NEGOCIO"/); assert.match(out, /"PRO_NEGOCIO_DO": "pase"/); assert.throws(() => bind(text, { PRO_NEGOCIO_DO: "pase" }));
  assert.match(readFileSync("src/lib/pro/core/switch.ts", "utf8"), /coreOn = \(\) => process\.env\.PRO_NEGOCIO_DO === "1" \|\| coreAll\(\);/);
});
test("on, without its Worker, or twice, the deploy stops", () => {
  const text = readFileSync("wrangler.jsonc", "utf8");
  for (const env of [{ PRO_NEGOCIO_DO: "1" }, { ...ON, NEGOCIO_WORKER: "otro" }, { ...ON, PRO_NEGOCIO_DO: "todos" }]) assert.throws(() => bind(text, env));
  assert.throws(() => bind(bind(text, ON), ON)); assert.throws(() => bind("{}", ON));
});
test("its Worker goes before the other three, and each one is bound", () => {
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), at = (text) => { const n = yml.indexOf(text); assert.ok(n > 0, text); return n; };
  const own = at('- name: "Business: deploy the Durable Object Worker"'); assert.match(yml.slice(own, own + 300), /\(vars\.PRO_NEGOCIO_DO == '1' \|\| vars\.PRO_NEGOCIO_DO == 'pase' /);
  for (const name of WRANGLERS) assert.ok(at(`business-binding.mjs ${name}\n`) > own, name);
});
// The test Environment of GitHub has no room for one more variable (100): the two also go in D1_SWITCHES, which only takes 0 and 1.
test("in D1_SWITCHES: PRO_NEGOCIO_DO=1 is on, PRO_NEGOCIO_PASE=1 is the transfer, its own variable wins, and both together stop the deploy", () => {
  const text = readFileSync("wrangler.jsonc", "utf8"), worker = { NEGOCIO_WORKER: ON.NEGOCIO_WORKER }, said = (env) => /"PRO_NEGOCIO_DO": "([^"]*)"/.exec(bind(text, { ...worker, ...env }))?.[1] ?? "";
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), dice = [...yml.matchAll(/^ +if: \$\{\{ (.*PRO_NEGOCIO_DO.*) \}\}$/gm)].map((m) => m[1]); assert.equal(dice.length, 1);
  const deploys = (vars) => new Function("vars", "env", "contains", "format", `return ${dice[0]}`)({ PRO_NEGOCIO_DO: "", D1_SWITCHES: "", ...vars }, { EFFECTIVE_MODE: "deploy-preview", EFFECTIVE_SPLIT: "true" }, (a, b) => a.toLowerCase().includes(b.toLowerCase()), (t, x) => t.replace("{0}", x));
  for (const [vars, value] of [[{}, ""], [{ D1_SWITCHES: "PRO_NEGOCIO_DO=1" }, "1"], [{ D1_SWITCHES: "COMPARE_D1_SYNC=1 PRO_NEGOCIO_PASE=1  FILES_R2=1" }, "pase"], [{ D1_SWITCHES: "PRO_NEGOCIO_DO=0 PRO_NEGOCIO_PASE=1" }, "pase"], [{ D1_SWITCHES: "PRO_NEGOCIO_DO=0 PRO_NEGOCIO_PASE=0" }, ""],
    [{ D1_SWITCHES: "X_PRO_NEGOCIO_DO=1 PRO_NEGOCIO_DO=10" }, ""], [{ D1_SWITCHES: "PRO_NEGOCIO_DO=1", PRO_NEGOCIO_DO: "0" }, ""], [{ D1_SWITCHES: "PRO_NEGOCIO_DO=1", PRO_NEGOCIO_DO: "pase" }, "pase"], [{ D1_SWITCHES: "PRO_NEGOCIO_PASE=1", PRO_NEGOCIO_DO: "1" }, "1"]]) {
    assert.equal(said(vars), value, JSON.stringify(vars)); assert.equal(deploys(vars), value !== "", `the workflow and the script say the same: ${JSON.stringify(vars)}`);
  }
  assert.throws(() => bind(text, { ...worker, D1_SWITCHES: "PRO_NEGOCIO_DO=1 PRO_NEGOCIO_PASE=1" })); assert.throws(() => bind(text, { D1_SWITCHES: "PRO_NEGOCIO_DO=1" }), "without its Worker");
  const f = join(mkdtempSync(join(tmpdir(), "negocio-")), "w.jsonc"); writeFileSync(f, '{"d1_databases": [], "vars": {"OTRA": "x"}}');
  execFileSync("node", ["scripts/cloudflare/data-d1-binding.mjs", f], { env: { PATH: process.env.PATH, DATA_D1_DATABASE_ID: "f5fe9046-89fd-4753-8cf7-a0b6ac6de7db", D1_SWITCHES: "PRO_NEGOCIO_DO=0 PRO_NEGOCIO_PASE=1" }, stdio: "pipe" });
  assert.doesNotMatch(readFileSync(f, "utf8"), /PRO_NEGOCIO/, "known there, and said to the site only by business-binding.mjs");
});
// Its own Worker writes the index of where each person has something (cloudflare/d1/datos/migrations/0074_pro_index.sql).
test("its own Worker gets the private database of its environment, before what is deployed is compared; without one, or twice, it is said", () => {
  const text = readFileSync("wrangler.negocio.jsonc", "utf8"), id = "f5fe9046-89fd-4753-8cf7-a0b6ac6de7db", run = (from, env) => { const f = join(mkdtempSync(join(tmpdir(), "negocio-")), "wrangler.negocio.jsonc"); writeFileSync(f, from); execFileSync("node", ["scripts/cloudflare/business-binding.mjs", f], { env: { PATH: process.env.PATH, ...env }, stdio: "pipe" }); return readFileSync(f, "utf8"); };
  assert.equal(run(text, {}), text); const test_ = run(text, { DATA_D1_DATABASE_ID: id }); assert.match(test_, /"binding":"DATOS_D1","database_name":"contratacr-datos-test"/); assert.match(run(text, { DATA_D1_DATABASE_ID: id, EFFECTIVE_TARGET_ENVIRONMENT: "production" }), /"database_name":"contratacr-datos"/);
  assert.throws(() => run(test_, { DATA_D1_DATABASE_ID: id })); assert.throws(() => run(text, { DATA_D1_DATABASE_ID: "x" }));
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), at = yml.indexOf("business-binding.mjs wrangler.negocio.jsonc"); assert.ok(at > 0 && at < yml.indexOf("wrangler deploy --dry-run -c wrangler.negocio.jsonc"));
});
