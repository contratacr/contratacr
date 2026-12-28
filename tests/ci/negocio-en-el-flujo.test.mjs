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
  assert.match(readFileSync("src/lib/pro/core/switch.ts", "utf8"), /coreOn = \(\) => process\.env\.PRO_NEGOCIO_DO === "1";/);
});
test("on, without its Worker, or twice, the deploy stops", () => {
  const text = readFileSync("wrangler.jsonc", "utf8");
  for (const env of [{ PRO_NEGOCIO_DO: "1" }, { ...ON, NEGOCIO_WORKER: "otro" }]) assert.throws(() => bind(text, env));
  assert.throws(() => bind(bind(text, ON), ON)); assert.throws(() => bind("{}", ON));
});
test("its Worker goes before the other three, and each one is bound", () => {
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), at = (text) => { const n = yml.indexOf(text); assert.ok(n > 0, text); return n; };
  const own = at('- name: "Business: deploy the Durable Object Worker"'); assert.match(yml.slice(own, own + 300), /\(vars\.PRO_NEGOCIO_DO == '1' \|\| vars\.PRO_NEGOCIO_DO == 'pase'\)/);
  for (const name of WRANGLERS) assert.ok(at(`business-binding.mjs ${name}\n`) > own, name);
});
