// The Durable Object rate limiter in the real Workers runtime (workerd, through miniflare): three Workers like main, Pro and
// aux run the real src/lib/rate-limit.ts against the limiter's own Worker. Only the database and the OpenNext context are fakes.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const compatibilityDate = "2026-07-29";
async function bundle(contents, define = []) {
  const out = await build({
    stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"],
    plugins: [{ name: "fakes", setup(b) {
      b.onResolve({ filter: /^@opennextjs\/cloudflare$|^@\/lib\/supabase\/admin$/ }, (a) => ({ path: a.path, namespace: "fake" }));
      b.onLoad({ filter: /.*/, namespace: "fake" }, (a) => ({ loader: "js", contents: a.path.startsWith("@open")
        ? "export const getCloudflareContext=()=>({env:globalThis.__env})"
        : "export const createAdminClient=()=>({rpc:()=>({abortSignal:async()=>{globalThis.__sql=(globalThis.__sql??0)+1;return {data:{allowed:true,retryAfter:0},error:null}}})})" }));
      if (define.length) b.onLoad({ filter: /cloudflare-worker-limites\.js$/ }, async (a) => {
        let text = await (await import("node:fs/promises")).readFile(a.path, "utf8");
        for (const [from, to] of define) { assert.ok(text.includes(from)); text = text.replace(from, to); }
        return { contents: text, loader: "js", resolveDir: process.cwd() };
      });
    } }],
  });
  return out.outputFiles[0].text;
}
// Same class with a short cleanup delay and a window onto its storage.
const limites = await bundle(`import worker, { LimiteDeUso as Base } from "./cloudflare-worker-limites.js";
export class LimiteDeUso extends Base { async restos(){ return [...this.ctx.storage.kv.list()].length + ((await this.ctx.storage.getAlarm()) ? 1 : 0); } }
export default worker;`, [["GRACIA_MS = 60_000", "GRACIA_MS = 200"]]);
const sitio = await bundle(`import { enforceRateLimit } from "@/lib/rate-limit";
export default { async fetch(req, env) {
  globalThis.__env = env; process.env.RATE_LIMIT_DO = env.RATE_LIMIT_DO; process.env.RATE_LIMIT_PEPPER = "unit-test-pepper-unit-test-pepper-0123456789";
  const q = new URL(req.url).searchParams;
  if (q.has("restos")) { const id = env.LIMITES.idFromName(q.get("restos")); return Response.json(await env.LIMITES.get(id).restos()); }
  if (q.has("directo")) { const id = env.LIMITES.idFromName(q.get("directo")); return Response.json(await env.LIMITES.get(id).take(1, 1000)); }
  globalThis.__sql = 0;
  const n = Number(q.get("n") ?? 1);
  const all = await Promise.all(Array.from({ length: n }, () => enforceRateLimit(req, q.get("b"), Number(q.get("l")), Number(q.get("w")))));
  return Response.json({ status: all.map((r) => r?.status ?? 200), retry: all.find((r) => r)?.headers.get("retry-after") ?? null, sql: globalThis.__sql });
} };`);
const pagina = (name, className = "LimiteDeUso") => ({ name, modules: true, script: sitio, compatibilityDate, compatibilityFlags: ["nodejs_compat"], bindings: { RATE_LIMIT_DO: "1" }, durableObjects: { LIMITES: { className, scriptName: "limites", useSQLite: true } } });
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [
  pagina("main"), pagina("pro"), pagina("aux"), pagina("roto", "Roto"),
  { name: "limites", modules: true, script: `${limites}\nimport { DurableObject as D } from "cloudflare:workers"; export class Roto extends D { async take(){ throw new Error("broken"); } }`, compatibilityDate, durableObjects: { LIMITES: { className: "LimiteDeUso", useSQLite: true }, ROTO: { className: "Roto", useSQLite: true } } },
] }));
after(() => mf.dispose());
const pedir = async (worker, params, ip = "203.0.113.1") => (await (await mf.getWorker(worker)).fetch(`http://x/?${new URLSearchParams(params)}`, { headers: { "cf-connecting-ip": ip } })).json();
const pasan = (r) => r.status.filter((s) => s === 200).length;

test("parallel calls from the three Workers never pass the limit together", async () => {
  const p = { b: "register", l: 10, w: 60_000, n: 40 };
  const r = await Promise.all(["main", "pro", "aux", "main", "pro", "aux"].map((w) => pedir(w, p)));
  assert.equal(r.reduce((s, x) => s + pasan(x), 0), 10);
  assert.ok(r.every((x) => x.sql === 0 && x.status.every((s) => s === 200 || s === 429)));
  assert.ok(Number(r[0].retry) >= 1 && Number(r[0].retry) <= 60);
  assert.equal(pasan(await pedir("aux", { ...p, n: 1 }, "203.0.113.2")), 1, "another address has its own counter");
});
test("the window ends and a new one starts", async () => {
  const p = { b: "contact", l: 3, w: 1000, n: 5 };
  assert.equal(pasan(await pedir("main", p)), 3);
  assert.equal(pasan(await pedir("pro", p)), 0);
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(pasan(await pedir("aux", p)), 3);
});
test("nothing is left of a key after its window", async () => {
  await pedir("main", { directo: "clave" });
  assert.equal(await pedir("main", { restos: "clave" }), 2, "the count and its alarm");
  await new Promise((r) => setTimeout(r, 1800));
  assert.equal(await pedir("main", { restos: "clave" }), 0);
});
test("a broken object: 503 for protected buckets, SQL for public reads", async () => {
  assert.deepEqual(await pedir("roto", { b: "auth-method", l: 12, w: 60_000 }), { status: [503], retry: "5", sql: 0 });
  assert.deepEqual(await pedir("roto", { b: "dir-search", l: 60, w: 60_000 }), { status: [200], retry: null, sql: 1 });
});
