import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

// Un servidor ocupado (503, Retry-After 5) no debe detener un registro: se espera lo que pide y se vuelve a intentar.
const out = await build({ entryPoints: ["src/lib/client-image-upload.ts"], bundle: true, write: false, format: "esm", platform: "browser", tsconfig: "tsconfig.json" });
const { uploadPhotoFormDataWithRetry } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

const busy = () => new Response(JSON.stringify({ error: "ocupado" }), { status: 503, headers: { "Retry-After": "5" } });
const saved = () => new Response(JSON.stringify({ url: "https://example.com/f.jpg" }), { status: 200 });

async function run(replies) {
  const waits = [];
  let calls = 0;
  globalThis.window = {
    setTimeout: (fn, ms) => { if (ms < 30_000) { waits.push(ms); queueMicrotask(fn); } return 0; },
    clearTimeout: () => {},
  };
  globalThis.fetch = async () => { const reply = replies[calls++]; if (!reply) throw new Error("sin red"); return reply(); };
  return { result: await uploadPhotoFormDataWithRetry(new FormData()), waits, calls };
}

test("a busy server gets the wait it asked for and the photo is saved", async () => {
  const { result, waits, calls } = await run([busy, busy, saved]);
  assert.equal(result.ok, true);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [5000, 5000]);
});

test("a server that stays busy reports its message", async () => {
  const { result, calls } = await run([busy, busy, busy]);
  assert.equal(result.ok, false);
  assert.equal(result.data.error, "ocupado");
  assert.equal(calls, 3);
});

test("a lost connection is tried twice, as before", async () => {
  const { result, calls } = await run([]);
  assert.equal(result.ok, false);
  assert.equal(calls, 2);
});
