// Caída detectada sola (src/lib/outage-watch.ts). Sin red ni base: R2 y fetch son de mentira.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { OUTAGE_INITIAL, OUTAGE_STATE_MAX_AGE_MS, isOutageActive, nextOutageState, outageActive, probeDatabase, resetOutageMemory, runOutageWatch } from "../../src/lib/outage-watch.ts";

function bucket() {
  const data = new Map(); let puts = 0;
  return { data, get puts() { return puts; }, async get(k) { return data.has(k) ? { json: async () => JSON.parse(data.get(k)) } : null; }, async put(k, v) { puts++; data.set(k, v); } };
}
const envWith = (b) => ({ NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", NEXT_INC_CACHE_R2_BUCKET: b });
const answer = (status) => async () => new Response(status === 204 ? null : "[]", { status });
const silent = async () => { throw new Error("timeout"); };
const ctx = { waitUntil() {} };
beforeEach(() => resetOutageMemory());

test("one or two failed checks never close the site; the third in a row does", () => {
  let s = OUTAGE_INITIAL;
  s = nextOutageState(s, false, 1); assert.equal(s.down, false);
  s = nextOutageState(s, false, 2); assert.equal(s.down, false);
  assert.equal(nextOutageState(nextOutageState(s, true, 3), false, 4).down, false, "a good check restarts the count");
  s = nextOutageState(s, false, 3); assert.equal(s.down, true); assert.equal(s.since, 3);
});
test("two good checks in a row open it again; a failure in between restarts the count", () => {
  let s = { down: true, fails: 5, oks: 0, checkedAt: 1, since: 1 };
  s = nextOutageState(s, true, 2); assert.equal(s.down, true);
  s = nextOutageState(s, false, 3); assert.equal(s.down, true); assert.equal(s.since, 1);
  s = nextOutageState(nextOutageState(s, true, 4), true, 5); assert.equal(s.down, false); assert.equal(s.since, null);
});
test("only silence and 5xx are an outage, and one retry is allowed", async () => {
  const env = envWith(bucket());
  for (const [status, ok] of [[200, true], [401, true], [404, true], [500, false], [503, false], [521, false]]) assert.equal(await probeDatabase(env, answer(status)), ok, String(status));
  assert.equal(await probeDatabase(env, silent), false);
  let n = 0; assert.equal(await probeDatabase(env, async () => new Response("", { status: n++ ? 200 : 503 })), true);
});
test("the cron closes on the third minute, opens after two good ones, and writes nothing while healthy", async () => {
  const b = bucket(); const env = envWith(b); let t = 1000; const now = () => (t += 60_000);
  await runOutageWatch(env, answer(200), now); await runOutageWatch(env, answer(200), now); assert.equal(b.puts, 0);
  const closed = []; for (let i = 0; i < 4; i++) closed.push(await runOutageWatch(env, silent, now));
  assert.deepEqual(closed, [false, false, true, true]);
  assert.equal(await outageActive(env, ctx, t), true);
  assert.equal(await runOutageWatch(env, answer(200), now), true); assert.equal(await runOutageWatch(env, answer(200), now), false);
  resetOutageMemory(); assert.equal(await outageActive(env, ctx, t), false);
});
test("no data, old data, missing settings or a slow or broken R2 leave the site open", async () => {
  const down = { down: true, fails: 9, oks: 0, checkedAt: 0, since: 0 };
  assert.equal(isOutageActive(null, 1), false); assert.equal(isOutageActive(down, OUTAGE_STATE_MAX_AGE_MS), false); assert.equal(isOutageActive(down, 10), true);
  assert.equal(await outageActive({}, ctx, 1), false); resetOutageMemory();
  assert.equal(await runOutageWatch({}, silent), false);
  assert.equal(await outageActive(envWith({ get: async () => { throw new Error("r2"); }, put: async () => {} }), ctx, 1), false); resetOutageMemory();
  assert.equal(await outageActive(envWith({ get: () => new Promise((r) => setTimeout(() => r(null), 600)), put: async () => {} }), ctx, 1), false);
});
test("test and production never share the stored result", async () => {
  const b = bucket(); const env = envWith(b); for (let i = 0; i < 3; i++) await runOutageWatch(env, silent);
  assert.equal(await outageActive({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" }, ctx), false);
});
