// Rate limits in Durable Objects (docs/pro/rate-limits.md). No network: the object's storage, the binding and the database
// are fakes. The same code runs in the real Workers runtime in tests/direct-chat/limites-do.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const js = (code) => "data:text/javascript," + encodeURIComponent(code);
const src = new URL("../../src/", import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers") return { url: js("export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}"), shortCircuit: true };
    if (spec === "@opennextjs/cloudflare") return { url: js("export const getCloudflareContext=()=>{if(!globalThis.__env)throw new Error('no worker');return {env:globalThis.__env}}"), shortCircuit: true };
    if (spec === "@/lib/supabase/admin") return { url: js("export const createAdminClient=()=>globalThis.__db"), shortCircuit: true };
    if (spec.startsWith("@/")) return next(`${src}${spec.slice(2)}.ts`, ctx);
    return next(ctx.parentURL?.startsWith(src) && spec.startsWith(".") && !/\.[a-z]+$/.test(spec) ? `${spec}.ts` : spec, ctx);
  },
});
process.env.RATE_LIMIT_PEPPER = "unit-test-pepper-unit-test-pepper-0123456789";
const { LimiteDeUso } = await import("../../cloudflare-worker-limites.js");
const RL = await import("../../src/lib/rate-limit.ts");

const T = 1_800_000_000_000;
function objeto() {
  const datos = new Map();
  const storage = { alarma: null, kv: { get: (k) => datos.get(k), put: (k, v) => { datos.set(k, v); } },
    setAlarm: async (t) => { storage.alarma = t; }, deleteAll: async () => { datos.clear(); storage.alarma = null; } };
  return { o: new LimiteDeUso({ storage }, {}), datos, storage };
}

test("fixed window from the first call: exactly the limit, denied calls do not count, then a new window", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T });
  const { o } = objeto();
  const all = await Promise.all(Array.from({ length: 50 }, () => o.take(10, 60_000)));
  assert.equal(all.filter((v) => v.allowed).length, 10);
  assert.deepEqual(await o.take(10, 60_000), { allowed: false, waitMs: 60_000 });
  t.mock.timers.setTime(T + 60_000);
  assert.deepEqual(await o.take(10, 60_000), { allowed: false, waitMs: 0 }, "the last millisecond is still inside, as in SQL");
  assert.equal((await o.take(11, 60_000)).allowed, true, "a route with a higher limit shares the count");
  t.mock.timers.setTime(T + 60_001);
  assert.equal((await o.take(10, 60_000)).allowed, true);
});
test("the object erases itself after the window and never before", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T });
  const { o, datos, storage } = objeto();
  await o.take(1, 60_000);
  assert.equal(storage.alarma, T + 120_000);
  t.mock.timers.setTime(T + 30_000); await o.alarm();
  assert.equal(datos.size, 1); assert.equal(storage.alarma, T + 120_000);
  t.mock.timers.setTime(T + 120_000); await o.alarm();
  assert.equal(datos.size, 0); assert.equal(storage.alarma, null);
});
test("values that the SQL function refuses are refused", async () => {
  const { o, datos } = objeto();
  for (const [l, w] of [[0, 60_000], [100_001, 60_000], [5, 999], [5, 86_400_001], [Number.NaN, 60_000], [5, undefined]]) await assert.rejects(o.take(l, w));
  assert.equal(datos.size, 0);
});

// --- src/lib/rate-limit.ts ---
let sql = [];
const db = { rpc: (name, args) => { sql.push({ name, args }); return { abortSignal: async () => ({ data: { allowed: true, retryAfter: 0 }, error: null }) }; } };
let calls = [];
const conObjeto = (take) => ({ LIMITES: { idFromName: (n) => n, get: (id) => ({ take: async (...a) => { calls.push([id, ...a]); return take(...a); } }) } });
const ip = (n) => new Request("http://localhost/api/x", { headers: { "cf-connecting-ip": n } });
const CUENTA = "11111111-1111-4111-8111-111111111111";
async function escena({ on = true, env }, f) {
  const log = console.error; console.error = () => {};
  sql = []; calls = []; globalThis.__db = db; globalThis.__env = env;
  if (on) process.env.RATE_LIMIT_DO = "1"; else delete process.env.RATE_LIMIT_DO;
  try { await f(); } finally { console.error = log; delete process.env.RATE_LIMIT_DO; }
}
const cae = (extra = {}) => conObjeto(() => { throw Object.assign(new Error("down"), extra); });

test("off: only SQL, the object is not touched", () => escena({ on: false, env: conObjeto(() => ({ allowed: false, waitMs: 1 })) }, async () => {
  assert.equal(await RL.enforceRateLimit(ip("203.0.113.1"), "contact", 5, 60_000), null);
  assert.equal(calls.length, 0); assert.equal(sql.length, 1); assert.equal(sql[0].name, "app_rate_limit_take");
}));
test("on: only the object, and it gets the hash and nothing else", () => escena({ env: conObjeto(() => ({ allowed: true, waitMs: 0 })) }, async () => {
  assert.equal(await RL.enforceRateLimit(ip("203.0.113.2"), "contact", 5, 60_000), null);
  assert.equal(await RL.enforceRateLimitKey(`pay-link:${CUENTA}`, 10, 60_000), null);
  assert.equal(sql.length, 0); assert.equal(calls.length, 2);
  for (const [id] of calls) assert.match(id, /^[a-f0-9]{64}$/);
  assert.deepEqual(calls[0].slice(1), [5, 60_000]);
}));
test("a denial is a 429 with the seconds left; insisting does not call the object, another limit does", () => escena({ env: conObjeto(() => ({ allowed: false, waitMs: 41_200 })) }, async () => {
  for (let i = 0; i < 5; i++) {
    const r = await RL.enforceRateLimit(ip("203.0.113.3"), "register", 10, 600_000);
    assert.equal(r.status, 429); assert.equal(r.headers.get("retry-after"), "42"); assert.match(r.headers.get("cache-control"), /no-store/);
  }
  assert.equal(calls.length, 1);
  await RL.enforceRateLimit(ip("203.0.113.3"), "register", 60, 600_000);
  assert.equal(calls.length, 2); assert.equal(sql.length, 0);
}));
test("the object fails: protected buckets answer 503 and never get a second counter", () => escena({ env: cae() }, async () => {
  for (const b of ["auth-method", "password-reset", "register", "dir-claim-code", "dir-claim-verify", "dir-owner-phone-verify", "verify-identity", "pay-public", "upload", "upload-photo", "a-future-bucket"]) {
    const r = await RL.enforceRateLimit(ip("203.0.113.4"), b, 5, 60_000);
    assert.equal(r?.status, 503, b); assert.equal((await r.json()).reason, "rate_limit_unavailable");
  }
  for (const k of ["pay-link:abc", `asistente-una-vez:${CUENTA}:x`, "email-rcpt:x"]) assert.equal((await RL.enforceRateLimitKey(k, 1, 60_000)).status, 503, k);
  assert.equal(sql.length, 0);
}));
test("the object fails: public reads, telemetry and own-account buckets go on to SQL", () => escena({ env: cae() }, async () => {
  for (const b of ["dir-search", "buscar-results", "client-error", `allowances-${CUENTA}`]) assert.equal(await RL.enforceRateLimit(ip("203.0.113.5"), b, 5, 60_000), null, b);
  assert.equal(await RL.enforceRateLimitKey("dir-search:restaurantes", 1200, 60_000), null);
  assert.equal(sql.length, 5);
}));
test("an overloaded object is a denial or a 503, and the flood never reaches SQL", () => escena({ env: cae({ overloaded: true }) }, async () => {
  assert.equal((await RL.enforceRateLimit(ip("203.0.113.6"), "dir-search", 60, 60_000)).status, 429);
  assert.equal((await RL.enforceRateLimit(ip("203.0.113.6"), "analytics", 60, 60_000)).status, 429);
  assert.equal((await RL.enforceRateLimit(ip("203.0.113.6"), "auth-method", 12, 60_000)).status, 503);
  assert.equal(sql.length, 0);
}));
test("a slow object is cut at 1.5 seconds", () => escena({ env: conObjeto(() => new Promise(() => {})) }, async () => {
  const from = Date.now();
  const [closed, search] = await Promise.all([RL.enforceRateLimit(ip("203.0.113.7"), "upload", 12, 60_000), RL.enforceRateLimit(ip("203.0.113.7"), "dir-search", 60, 60_000)]);
  assert.equal(closed.status, 503); assert.equal(search, null); assert.equal(sql.length, 1);
  assert.ok(Date.now() - from < 3_000);
}));
test("on without the binding (local, or a Worker never bound): SQL is the only counter for everything", async () => {
  for (const env of [undefined, {}]) await escena({ env }, async () => {
    assert.equal(await RL.enforceRateLimit(ip("203.0.113.8"), "auth-method", 12, 60_000), null);
    assert.equal(sql.length, 1);
  });
});

// --- Deploy ---
test("the three Workers get the same binding, next to the live counter's, and nothing without the variable", () => {
  const dir = mkdtempSync(join(tmpdir(), "limites-"));
  const run = (f, worker) => execFileSync(process.execPath, ["scripts/cloudflare/rate-limit-binding.mjs", f], { env: { PATH: process.env.PATH, ...(worker ? { RATE_LIMIT_DO_WORKER: worker } : {}) }, stdio: "pipe" });
  const parse = (f) => JSON.parse(readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, ""));
  try {
    for (const name of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) {
      const f = join(dir, name); copyFileSync(name, f);
      run(f); assert.equal(readFileSync(f, "utf8"), readFileSync(name, "utf8"));
      run(f, "contratacr-limites-preview");
      assert.deepEqual(parse(f).durable_objects.bindings, [{ name: "LIMITES", class_name: "LimiteDeUso", script_name: "contratacr-limites-preview" }]);
      assert.equal(parse(f).vars.RATE_LIMIT_DO, "1");
      assert.throws(() => run(f, "contratacr-limites-preview"), "never twice");
    }
    const f = join(dir, "con-contador.jsonc");
    const enVivo = { name: "EN_VIVO", class_name: "ContadorEnVivo", script_name: "contratacr-en-vivo" };
    execFileSync(process.execPath, ["-e", "const fs=require('fs');fs.writeFileSync(process.argv[1],fs.readFileSync('wrangler.jsonc','utf8').replace(/\"vars\": \\{/,process.argv[2]+',\\n  \"vars\": {'))", f, `"durable_objects": ${JSON.stringify({ bindings: [enVivo] })}`]);
    run(f, "contratacr-limites");
    assert.deepEqual(parse(f).durable_objects.bindings.map((b) => b.name), ["LIMITES", "EN_VIVO"]);
    assert.throws(() => run(f, "otro-worker"));
  } finally { rmSync(dir, { recursive: true }); }
});
