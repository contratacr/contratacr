// Run: node --test tests/datos/*.test.mjs
// The door of the data for the scripts of the team (src/app/api/datos/rest/v1 and scripts/datos/puerta-guiones.mjs): off by default, only with the key of the service and only what belongs to an area.
// Everybody is invented. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { fetchConPuerta } from "../../scripts/datos/puerta-guiones.mjs";
import { uid } from "./_motor.mjs";
import { ANA } from "./_llamadas.mjs";
import { apaga, asked, engine, L, m, prende, reinicia, SERVICE, SUPA, token } from "./_puerta.mjs";
import { modulo } from "./_motor.mjs";

let ruta; before(async () => { await prende(); ruta = await modulo(`export * from "./src/app/api/datos/rest/v1/[...ruta]/route";export {olvidaRecuerdo} from './src/lib/datos/puerta';`, { "server-only": "", "../supabase/admin": "export const createAdminClient=()=>({});", "../notifications/avisar": "export const avisar=async()=>({error:null});" }); });
after(apaga);
beforeEach(() => { reinicia(); process.env.DATA_SCRIPTS_D1 = "1"; ruta.olvidaRecuerdo(); });

const SITE = "https://site.test", head = (key = SERVICE, bearer = key) => ({ apikey: key, authorization: `Bearer ${bearer}`, "content-type": "application/json" });
const call = (method, path, { headers = head(), body } = {}) => ruta[method](new Request(`${SITE}/api/datos/rest/v1/${path}`, { method, headers, body }));
const mine = () => call("POST", "rpc/dir_saved_lists_mine", { body: JSON.stringify({ p_actor: ANA }) });

test("off by either switch, it is not there", async () => {
  await m.estado("listas", "d1");
  for (const name of ["DATA_DOOR_D1", "DATA_SCRIPTS_D1"]) for (const value of [undefined, "0"]) {
    reinicia(); process.env.DATA_SCRIPTS_D1 = "1"; if (value === undefined) delete process.env[name]; else process.env[name] = value;
    assert.equal((await mine()).status, 404, name);
  }
  assert.deepEqual([asked, engine], [[], []]);
  for (const name of ["PUT", "OPTIONS"]) { const r = ruta[name](new Request(`${SITE}/api/datos/rest/v1/${L}`, { method: name, headers: head() })); assert.deepEqual([r.status, r.headers.get("allow")], [404, null], name); }
});
test("only the key of the service: not without it, not the public one, not the session of an account, not half of it", async () => {
  await m.estado("listas", "d1");
  for (const headers of [{}, head("anon"), head("anon", token(ANA)), head(token(ANA)), head(SERVICE, token(ANA)), head("anon", SERVICE), head(`${SERVICE}x`), { apikey: SERVICE }, { authorization: `Bearer ${SERVICE}` }]) {
    for (const [method, path] of [["POST", "rpc/dir_saved_lists_mine"], ["GET", `${L}?select=*`], ["PATCH", `${L}?id=eq.${uid(70_001)}`], ["DELETE", `${L}?id=eq.${uid(70_001)}`]]) {
      assert.equal((await call(method, path, { headers, body: method === "GET" ? undefined : "{}" })).status, 404, `${method} ${JSON.stringify(headers)}`);
    }
  }
  assert.deepEqual([asked, engine], [[], []]);
});
test("only what belongs to an area: not another table, not the accounts, not a path that walks away", async () => {
  for (const path of ["profiles?select=*", "rpc/dir_import_size_usage", "rpc/unknown", "", `${L}/x`, "..%2Fauth%2Fv1%2Fadmin", "%2e%2e/storage/v1/object"]) assert.equal((await call("GET", path)).status, 404, path);
  assert.deepEqual([asked, engine], [[], []]);
});
test("with the key it is answered by whoever keeps the rows: the engine here, Supabase there", async () => {
  await m.estado("listas", "d1"); let r = await mine(); assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store"); assert.ok(engine.includes("pide")); assert.deepEqual(asked, []);
  const counted = await call("HEAD", `${L}?select=id&owner_id=eq.${ANA}`, { headers: { ...head(), prefer: "count=exact" } }); assert.ok([200, 206].includes(counted.status)); assert.match(counted.headers.get("content-range"), /\/\d+$/);
});
test("a script sends to the site only what belongs to an area, and nothing without DATA_DOOR_URL", async () => {
  const went = [], next = async (input, init) => { went.push([typeof input === "string" ? input : input.url ?? input.href, init?.method ?? "GET"]); return new Response("[]"); };
  delete process.env.DATA_DOOR_URL; assert.equal(fetchConPuerta(SUPA, {}, next), next);
  const f = fetchConPuerta(SUPA, { DATA_DOOR_URL: SITE }, next);
  await f(`${SUPA}/rest/v1/dir_places?select=id&slug=in.(a,b)`); await f(`${SUPA}/rest/v1/rpc/dir_place_mutate`, { method: "POST" }); await f(`${SUPA}/rest/v1/rpc/dir_import_size_usage`, { method: "POST" });
  await f(`${SUPA}/rest/v1/dir_data_sources?select=id`); await f(`${SUPA}/storage/v1/object/dir-logos/a.png`, { method: "POST" }); await f("https://otra.supabase.co/rest/v1/dir_places");
  assert.deepEqual(went.map(([a]) => a), [`${SITE}/api/datos/rest/v1/dir_places?select=id&slug=in.(a,b)`, `${SITE}/api/datos/rest/v1/rpc/dir_place_mutate`, `${SUPA}/rest/v1/rpc/dir_import_size_usage`,
    `${SUPA}/rest/v1/dir_data_sources?select=id`, `${SUPA}/storage/v1/object/dir-logos/a.png`, "https://otra.supabase.co/rest/v1/dir_places"]);
  assert.throws(() => fetchConPuerta(SUPA, { DATA_DOOR_URL: "http://site.test" }, next), /https/); assert.doesNotThrow(() => fetchConPuerta(SUPA, { DATA_DOOR_URL: "http://localhost:3000" }, next));
});

test("the deploy: the variable of this door only goes with the engine, and only when it is asked", async () => {
  const { spawnSync } = await import("node:child_process"), { mkdtempSync, readFileSync, writeFileSync } = await import("node:fs"), { tmpdir } = await import("node:os"), dir = mkdtempSync(`${tmpdir()}/puerta-`);
  const pone = (D1_SWITCHES) => { writeFileSync(`${dir}/wrangler.jsonc`, '{"vars": {"X": "1"}}'); const r = spawnSync("node", ["scripts/cloudflare/data-door-binding.mjs", `${dir}/wrangler.jsonc`], { env: { PATH: process.env.PATH, D1_SWITCHES, DATOS_WORKER: "contratacr-datos-motor-preview" } }); assert.equal(r.status, 0); return JSON.parse(readFileSync(`${dir}/wrangler.jsonc`, "utf8")).vars; };
  assert.deepEqual(pone("DATA_SCRIPTS_D1=1"), { X: "1" }); assert.deepEqual(pone("DATA_DOOR_D1=1"), { DATA_DOOR_D1: "1", X: "1" }); assert.deepEqual(pone("DATA_DOOR_D1=1 DATA_SCRIPTS_D1=1"), { DATA_DOOR_D1: "1", DATA_SCRIPTS_D1: "1", X: "1" });
});
