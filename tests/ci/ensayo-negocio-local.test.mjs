// Run: node --test tests/ci/ensayo-negocio-local.test.mjs
// The rehearsal of "Administrar mi negocio" writes in a database: it only accepts the one of this computer (scripts/pro/ensayo-negocio-lib.mjs).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GATE, literal, onlyHere, onlyThisDocker } from "../../scripts/pro/ensayo-negocio-lib.mjs";

test("only the address of the local database", () => {
  assert.equal(onlyHere("http://127.0.0.1:54321/"), "http://127.0.0.1:54321");
  for (const bad of ["", "x", "https://ejemplo.supabase.co", "https://127.0.0.1:54321", "http://localhost:54321", "http://127.0.0.1", "http://127.0.0.1:3185", "http://127.0.0.1.ejemplo.test:54321", "http://127.0.0.1:54321@ejemplo.test", "http://ejemplo.test:54321", "http://0.0.0.0:54321"]) assert.throws(() => onlyHere(bad), /Se niega/, bad);
});
test("only the Docker of this computer, with that address in front of that database", () => {
  const says = (more = {}) => (...args) => ({ context: "unix:///x/docker.sock", port: "0.0.0.0:54321\n[::]:54321", inspect: "true", ...more })[args[0]];
  onlyThisDocker(says(), {}); assert.ok(GATE.endsWith("contratacr-local"));
  assert.throws(() => onlyThisDocker(says(), { DOCKER_HOST: "tcp://10.0.0.1:2375" }), /Se niega/); assert.throws(() => onlyThisDocker(says({ context: "ssh://x" }), {}), /Se niega/); assert.throws(() => onlyThisDocker(says({ port: "0.0.0.0:54999" }), {}), /Se niega/); assert.throws(() => onlyThisDocker(says({ inspect: "false" }), {}), /no está encendida/);
});
test("the script refuses before it opens anything, and reads no key", async () => {
  const file = "scripts/pro/ensayo-negocio-local.mjs", run = (args, env = {}) => { try { execFileSync("node", [file, ...args], { env: { ...process.env, ENSAYO_URL: undefined, ...env }, encoding: "utf8", stdio: "pipe" }); return "ran"; } catch (e) { return e.stderr; } };
  assert.match(run([]), /Diga --local/); assert.match(run(["--local", "https://ejemplo.supabase.co"]), /Se niega/); assert.match(run(["--local"], { ENSAYO_URL: "http://10.0.0.1:54321" }), /Se niega/);
  const text = await readFile(file, "utf8") + await readFile("scripts/pro/ensayo-negocio-lib.mjs", "utf8"); assert.ok(!/SERVICE_ROLE|\.env\.(test|local)|readFile|parseEnv/.test(text)); assert.ok(text.indexOf("onlyHere(process.env") < text.indexOf("conversation();"));
});
test("a value stays a value", () => { assert.equal(literal("a'; drop table x;--"), "'a''; drop table x;--'"); assert.equal(literal(null), "null"); assert.equal(literal(["11111111-1111-4111-8111-111111111111"]), "'{11111111-1111-4111-8111-111111111111}'"); assert.equal(literal([{ a: "'" }]), `'[{"a":"''"}]'`); });
