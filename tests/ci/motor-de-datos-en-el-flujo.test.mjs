// The data engine in the deploy (docs/infra/puerta-de-datos.md): only in test, only with its switch, and it stops, saying why, when something that it needs is missing. No network: npx and Supabase are pretended.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const SCRIPT = "scripts/cloudflare/data-engine.mjs", ID = "f5fe9046-89fd-4753-8cf7-a0b6ac6de7db", CONTACTO = "11111111-1111-4111-8111-111111111111", says = JSON.parse(readFileSync("scripts/datos/permisos.json", "utf8")), migs = (b) => readdirSync(`cloudflare/d1/${b}/migrations`).filter((f) => f.endsWith(".sql"));
let server, url, answer; before(async () => { server = createServer((q, s) => { s.writeHead(answer[0], { "content-type": "application/json" }); s.end(JSON.stringify(answer[1])); }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); url = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.closeAllConnections(); server.close(); });
/** A copy of what the script reads, with the id of the encrypted base, and an npx that answers as wrangler. */
async function corre({ contacto = CONTACTO, faltan = [], secretos = ["CONTACT_KEYS"], supabase = [200, says], env = {}, quita = [], file = "wrangler.datos.jsonc" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "motor-")), bin = join(dir, "bin"); mkdirSync(bin); answer = supabase;
  for (const p of [SCRIPT, "scripts/datos/permisos.json", "cloudflare/d1/datos", "cloudflare/d1/contacto", "wrangler.datos.jsonc", "wrangler.jsonc"]) cpSync(p, join(dir, p), { recursive: true });
  const w = join(dir, "cloudflare/d1/contacto/wrangler.jsonc"); writeFileSync(w, readFileSync(w, "utf8").replace(/"database_id": "[^"]*"/, `"database_id": "${contacto}"`));
  const rows = (b) => JSON.stringify([{ results: migs(b).filter((f) => !faltan.includes(f)).map((name) => ({ name })) }]);
  writeFileSync(join(bin, "npx"), `#!/bin/sh\ncase "$*" in *contratacr-datos-test*) echo '${rows("datos")}';; *contratacr-contacto-test*) echo '${rows("contacto")}';; *"secret list --name contratacr-datos-motor-preview"*) echo '${JSON.stringify(secretos.map((name) => ({ name })))}';; *) exit 1;; esac\n`); chmodSync(join(bin, "npx"), 0o755);
  const all = { PATH: `${bin}:${process.env.PATH}`, D1_SWITCHES: "A=1 DATA_DOOR_D1=1", EFFECTIVE_TARGET_ENVIRONMENT: "test", DATA_D1_DATABASE_ID: ID, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "a", SUPABASE_SERVICE_ROLE_KEY: "clave-secreta", DATOS_SECRETS: join(dir, "secretos.json"), ...env }; for (const k of quita) delete all[k];
  const r = await new Promise((ok) => execFile("node", [join(dir, SCRIPT), join(dir, file)], { env: all }, (e, out, err) => ok({ code: e ? e.code : 0, said: out + err }))); assert.ok(!r.said.includes("clave-secreta"));
  return { ...r, text: readFileSync(join(dir, "wrangler.datos.jsonc"), "utf8"), secrets: existsSync(all.DATOS_SECRETS) ? JSON.parse(readFileSync(all.DATOS_SECRETS, "utf8")) : null };
}
test("off it does nothing; on, it has its two bases and only its three secrets", async () => {
  const before = readFileSync("wrangler.datos.jsonc", "utf8"); for (const D1_SWITCHES of ["", "DATA_DOOR_D1=0", "X_DATA_DOOR_D1=1"]) { const r = await corre({ env: { D1_SWITCHES }, contacto: "x" }); assert.deepEqual([r.code, r.text, r.secrets], [0, before, null]); }
  const r = await corre(); assert.equal(r.code, 0, r.said); const c = JSON.parse(r.text.replace(/^\s*\/\/.*$/gm, "")); assert.deepEqual(c.d1_databases.map((d) => [d.binding, d.database_name, d.database_id]), [["DATOS_D1", "contratacr-datos-test", ID], ["CONTACTO_D1", "contratacr-contacto-test", CONTACTO]]);
  assert.deepEqual(Object.keys(r.secrets).sort(), ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
});
test("without something that it needs it stops, and says what", async () => {
  const [t] = Object.keys(says), otro = structuredClone(says); otro[t].permisos.anon.SELECT = ["id"]; const sin = structuredClone(says); delete sin[t]; const abierta = structuredClone(says); abierta[t].politicas = [{ nombre: "todos" }];
  for (const [o, why] of [[{ contacto: "00000000-0000-4000-8000-000000000001" }, /encrypted base contratacr-contacto-test does not exist/], [{ faltan: ["0077_data_door.sql"] }, /contratacr-datos-test does not have 0077_data_door\.sql/], [{ faltan: ["0011_data_door.sql"] }, /contratacr-contacto-test does not have 0011/], [{ secretos: [] }, /CONTACT_KEYS/],
    [{ supabase: [404, {}] }, /migration 987/], [{ supabase: [500, {}] }, /answered 500/], [{ supabase: [200, sin] }, /the migration of its area is missing/], [{ supabase: [200, otro] }, /not as its migrations leave it: \w+ \(permisos\)/], [{ supabase: [200, abierta] }, /\(politicas\)/],
    [{ env: { EFFECTIVE_TARGET_ENVIRONMENT: "production" } }, /only test/], [{ env: { DATA_D1_DATABASE_ID: CONTACTO } }, /different ones/], [{ quita: ["NEXT_PUBLIC_SUPABASE_ANON_KEY"] }, /are needed/], [{ file: "wrangler.jsonc" }, /only its own file/]]) { const r = await corre(o); assert.equal(r.code, 1, String(why)); assert.match(r.said, why); assert.equal(r.secrets, null); }
});
test("the workflow deploys it before the other three, only in test, and never touches production", () => {
  const yml = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), from = yml.indexOf('- name: "Data engine (test)'), step = yml.slice(from, yml.indexOf("\n      - name:", from)); assert.ok(from > 0); for (const f of [".pro", ".aux", ""]) assert.ok(yml.indexOf(`data-door-binding.mjs wrangler${f}.jsonc\n`) > from, f);
  assert.ok(step.indexOf("data-engine.mjs wrangler.datos.jsonc") < step.indexOf("wrangler deploy") && step.indexOf("wrangler deploy") < step.indexOf("DATOS_WORKER="));
  const says_ = /if: \$\{\{ (.*) \}\}/.exec(step)[1], runs = (D1_SWITCHES, target, name, mode = "deploy-preview") => new Function("vars", "env", "contains", "format", `return ${says_}`)({ D1_SWITCHES }, { EFFECTIVE_MODE: mode, EFFECTIVE_SPLIT: "true", EFFECTIVE_TARGET_ENVIRONMENT: target, EFFECTIVE_WORKER_NAME: name }, (a, b) => a.includes(b), (f, x) => f.replace("{0}", x));
  assert.equal(runs("A=1 DATA_DOOR_D1=1", "test", "contratacr-preview"), true); for (const a of [["", "test", "contratacr-preview"], ["X_DATA_DOOR_D1=1", "test", "contratacr-preview"], ["DATA_DOOR_D1=1", "production", "contratacr"], ["DATA_DOOR_D1=1", "test", "otro"], ["DATA_DOOR_D1=1", "test", "contratacr-preview", "build"]]) assert.equal(runs(...a), false, a.join());
  assert.equal([...yml.matchAll(/contratacr-datos-motor/g)].length, [...step.matchAll(/contratacr-datos-motor-preview/g)].length, "nowhere else, and never the one of production");
});
