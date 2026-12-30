// "Administrar mi negocio" in objects, in the deploy (docs/infra/negocio-en-objetos.md): off nothing changes; on, all three Workers are bound to it or none goes out.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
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
// Turning the switch off (or down to `pase`) with a business in its object would show what it left behind: the deploy asks the marks first.
test("off or in `pase`, with a business in its object nothing goes out; without marks, or without the objects, it does; when it is not known, it stops", () => {
  const dir = mkdtempSync(join(tmpdir(), "negocio-npx-")), calls = join(dir, "calls");
  writeFileSync(join(dir, "npx"), `#!/bin/sh\necho "$*" >> "${calls}"\ncase "$2" in versions) printf '%s' "$WORKER_SAYS"; exit "\${WORKER_CODE:-0}";; d1) printf '%s' "$D1_SAYS"; exit "\${D1_CODE:-0}";; esac\nexit 9\n`, { mode: 0o755 });
  const ask = (env) => { writeFileSync(calls, ""); const r = spawnSync("node", ["scripts/cloudflare/business-binding.mjs", "--nobody-away"], { env: { PATH: `${dir}:${process.env.PATH}`, REINTENTO_ESPERA: "0", ...env }, encoding: "utf8" }); return { ok: r.status === 0, said: r.stdout + r.stderr, calls: readFileSync(calls, "utf8").split("\n").filter(Boolean) }; };
  const n = (n) => JSON.stringify([{ results: [{ n }], success: true }]), gone = { WORKER_CODE: "1", WORKER_SAYS: "This Worker does not exist on your account. [code: 10007]" };
  for (const off of [{}, { PRO_NEGOCIO_DO: "0" }, { PRO_NEGOCIO_DO: "pase" }, { D1_SWITCHES: "PRO_NEGOCIO_PASE=1" }, { PRO_NEGOCIO_DO: "0", D1_SWITCHES: "PRO_NEGOCIO_DO=1" }]) {
    const two = ask({ ...off, D1_SAYS: n(2) }); assert.equal(two.ok, false, JSON.stringify(off)); assert.match(two.said, /2 business\(es\) are in their objects/);
    assert.equal(ask({ ...off, D1_SAYS: n(0) }).ok, true); assert.equal(ask({ ...off, D1_CODE: "1", D1_SAYS: "no such table: pro_place: SQLITE_ERROR" }).ok, true);
    const none = ask({ ...off, ...gone, D1_SAYS: n(2) }); assert.equal(none.ok, true); assert.equal(none.calls.length, 1, "without the objects the database is not asked");
    for (const lost of [{ D1_CODE: "1", D1_SAYS: "Authentication error" }, { D1_SAYS: "[]" }, { D1_SAYS: "x" }, { WORKER_CODE: "1", WORKER_SAYS: "fetch failed" }]) assert.equal(ask({ ...off, ...lost }).ok, false, JSON.stringify(lost));
  }
  assert.equal(ask({ D1_CODE: "1", D1_SAYS: "fetch failed" }).calls.filter((c) => c.includes(" d1 ")).length, 3);
  for (const [env, base, worker] of [[{}, "contratacr-datos-test", "contratacr-negocio-preview"], [{ EFFECTIVE_TARGET_ENVIRONMENT: "production" }, "contratacr-datos", "contratacr-negocio"]]) {
    const { calls } = ask({ ...env, D1_SAYS: n(0) }); assert.ok(calls[0].includes(`--name ${worker} `)); assert.ok(calls[1].includes(`d1 execute ${base} --remote`)); assert.match(calls[1], /place <> 'to_object' or since > \d{13}/);
  }
  const on = ask({ PRO_NEGOCIO_DO: "1", D1_SAYS: n(2) }); assert.equal(on.ok, true); assert.equal(on.calls.length, 0);
  // Before the first one that changes the site, for every deploy that has the three Workers.
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), at = yml.indexOf("business-binding.mjs --nobody-away"), step = yml.slice(yml.lastIndexOf("- name:", at), at);
  assert.ok(at > 0 && at < yml.indexOf("business-binding.mjs wrangler.negocio.jsonc") && at < yml.indexOf("business-binding.mjs wrangler.pro.jsonc")); assert.doesNotMatch(step, /continue-on-error|PRO_NEGOCIO/); assert.match(step, /EFFECTIVE_MODE == 'deploy-preview' && env\.EFFECTIVE_SPLIT == 'true' \}\}/);
});
