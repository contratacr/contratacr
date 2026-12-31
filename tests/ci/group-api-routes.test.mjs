// The grouped route of the split builds (scripts/cloudflare/group-api-routes.mjs) answers as each route file did.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { GROUPS, groupedRoute, onlyHandlers } from "../../scripts/cloudflare/group-api-routes.mjs";

const SCRIPT = join(process.cwd(), "scripts/cloudflare/group-api-routes.mjs");
const run = (cwd, worker, allowed = "1") => execFileSync(process.execPath, [SCRIPT], { cwd, env: { ...process.env, CI: "", CCR_ALLOW_ROUTE_PRUNE: allowed, NEXT_PUBLIC_CCR_WORKER: worker }, encoding: "utf8", stdio: "pipe" });
const find = (dir, name, out = []) => { for (const f of readdirSync(dir)) { const full = join(dir, f); if (statSync(full).isDirectory()) find(full, name, out); else if (f === name) out.push(full); } return out; };
const findAll = (dir, end) => readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(end)).map((f) => join(dir, f));
const temporary = (work) => async () => { const dir = mkdtempSync(join(tmpdir(), "ccr-group-")); try { await work(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };

test("only route files that export handlers and nothing else are grouped", () => {
  assert.equal(onlyHandlers("export async function GET() {}\nexport type X = 1;"), true);
  assert.equal(onlyHandlers("export const POST=(req:Request)=>x(req);"), true);
  assert.equal(onlyHandlers('export const dynamic = "force-dynamic";\nexport async function GET() {}'), false);
  assert.equal(onlyHandlers('export const runtime = "nodejs";\nexport async function GET() {}'), true);
  assert.equal(onlyHandlers('export const runtime = "edge";\nexport async function GET() {}'), false);
  assert.equal(onlyHandlers("export { GET } from './x';"), false);
  assert.equal(onlyHandlers("const a = 1;"), false);
});

for (const worker of Object.keys(GROUPS)) {
  test(`${worker}: every address keeps exactly one file that answers it`, temporary((dir) => {
    cpSync("src", join(dir, "src"), { recursive: true });
    cpSync("tests/e2e", join(dir, "tests/e2e"), { recursive: true, filter: (f) => !/\.(png|jpe?g|webp|mp4)$/.test(f) });
    cpSync("cloudflare-worker.js", join(dir, "cloudflare-worker.js"));
    const before = GROUPS[worker].flatMap((base) => find(join(dir, "src/app", base), "route.ts"));
    run(dir, worker);
    for (const base of GROUPS[worker]) {
      const root = join(dir, "src/app", base), one = readFileSync(join(root, "[...ruta]/route.ts"), "utf8");
      // /api of the main Worker with require(): with import() Turbopack writes the shared modules again and the Worker does not fit.
      const listed = [...one.matchAll(base === "api" ? /^ {2}\["([^"]+)", async \(\) => require\("([^"]+)"\)\],$/gm : /^ {2}\["([^"]+)", \(\) => import\("([^"]+)"\)\],$/gm)];
      const kept = new Set(find(root, "route.ts"));
      for (const [, address, module] of listed) assert.ok(address === `/${base}/${module.slice(3, -5)}` && existsSync(join(root, "[...ruta]", `${module}.ts`)), address);
      for (const file of before.filter((f) => f.startsWith(root + "/"))) assert.notEqual(kept.has(file), listed.some(([, address]) => join(dir, "src/app", address, "route.ts") === file), file);
      assert.ok(listed.length > 10, `only ${listed.length} routes grouped under ${base}`);
    }
    // Whoever imported one of them still finds it.
    for (const ext of ["ts", "tsx"]) for (const file of [...findAll(join(dir, "src"), `.${ext}`), ...findAll(join(dir, "tests"), `.${ext}`)]) {
      for (const [, spec] of readFileSync(file, "utf8").matchAll(/['"]((?:@\/app|\.\.?)\/(?:[^'"\n]*\/)?(?:route|ruta))['"]/g)) {
        const path = spec.startsWith("@/") ? join(dir, "src", spec.slice(2)) : join(file, "..", spec);
        assert.ok(existsSync(`${path}.ts`) || existsSync(`${path}.tsx`), `${file} imports ${spec}`);
      }
    }
  }));
}

test("aux: the routes that the main Worker does not send to it stop being routes", temporary((dir) => {
  cpSync("src/app/api", join(dir, "src/app/api"), { recursive: true });
  cpSync("cloudflare-worker.js", join(dir, "cloudflare-worker.js"));
  mkdirSync(join(dir, "src/lib")); writeFileSync(join(dir, "src/lib/x.ts"), 'export const x = () => import("@/app/api/projects/route");');
  run(dir, "aux");
  assert.equal(readFileSync(join(dir, "src/lib/x.ts"), "utf8"), 'export const x = () => import("@/app/api/projects/ruta");');
  assert.ok(existsSync(join(dir, "src/app/api/projects/ruta.ts")) && !existsSync(join(dir, "src/app/api/projects/route.ts")));
  for (const path of ["asistente", "ai-assistant", "tiempo-real", "cv/documento/[id]", "support/guest/[id]/archivo", "jobs/applications/[id]/documento"]) assert.equal(existsSync(join(dir, "src/app/api", path, path === "asistente" ? "[[...ruta]]" : "", "route.ts")), existsSync(join("src/app/api", path, "route.ts")), path);
}));

test("aux: the routes of the assistant are one route that loads only the one that was asked, without a second copy", temporary((dir) => {
  cpSync("src/app/api", join(dir, "src/app/api"), { recursive: true });
  cpSync("cloudflare-worker.js", join(dir, "cloudflare-worker.js"));
  const root = join(dir, "src/app/api/asistente"), before = find(root, "route.ts").map((f) => f.slice(root.length, -"/route.ts".length)).sort();
  assert.ok(before.includes("") && before.includes("/frase"));
  run(dir, "aux");
  assert.deepEqual(find(root, "route.ts"), [join(root, "[[...ruta]]/route.ts")]);
  const listed = [...readFileSync(join(root, "[[...ruta]]/route.ts"), "utf8").matchAll(/^ {2}\["([^"]+)", async \(\) => require\("([^"]+)"\)\],$/gm)];
  assert.deepEqual(listed.map(([, address]) => address.slice("/api/asistente".length)), before);
  for (const [, , module] of listed) assert.ok(existsSync(join(root, "[[...ruta]]", `${module}.ts`)), module);
}));

test("it changes nothing outside a split build and refuses a working tree", temporary((dir) => {
  mkdirSync(join(dir, "src/app/api/pro/a"), { recursive: true });
  writeFileSync(join(dir, "src/app/api/pro/a/route.ts"), "export async function GET() {}");
  run(dir, "");
  run(dir, "pro");
  assert.throws(() => run(dir, "aux", ""), /Refusing/);
  assert.ok(existsSync(join(dir, "src/app/api/pro/a/route.ts")));
}));

for (const together of [false, true]) test(`methods, 404, 405, HEAD and OPTIONS answer as in Next (${together ? "require" : "import"})`, temporary(async (dir) => {
  mkdirSync(join(dir, "leer")); mkdirSync(join(dir, "x/y"), { recursive: true }); mkdirSync(join(dir, "g"));
  writeFileSync(join(dir, "leer/ruta.mjs"), 'export const GET = (r) => new Response("leer " + r.method);');
  writeFileSync(join(dir, "x/y/ruta.mjs"), 'export const POST = async (r) => new Response(await r.text());');
  const code = (together ? 'import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);\n' : "") + stripTypeScriptTypes(groupedRoute(["leer", "x/y"], "api/t", together)).replaceAll('/ruta")', '/ruta.mjs")');
  writeFileSync(join(dir, "g/route.mjs"), code);
  const route = await import(pathToFileURL(join(dir, "g/route.mjs")).href);
  const ask = (method, path, body) => route[method](new Request(`https://x.cr${path}`, { method: method === "GET" ? "GET" : method, body }), {});
  assert.equal(await (await ask("GET", "/api/t/leer?a=1")).text(), "leer GET");
  assert.equal((await ask("HEAD", "/api/t/leer")).status, 200);
  assert.equal(await (await ask("POST", "/api/t/x/y", "hola")).text(), "hola");
  for (const [method, path] of [["POST", "/api/t/leer"], ["GET", "/api/t/x/y"], ["HEAD", "/api/t/x/y"], ["DELETE", "/api/t/leer"]]) assert.equal((await ask(method, path)).status, 405, `${method} ${path}`);
  // An address written in another way is not taken for one of ours: the middleware judged the text, not its meaning.
  for (const path of ["/api/t/no", "/api/t/%6Ceer", "/api/t/Leer", "/api/t/leer/z", "/api/t/x"]) assert.equal((await ask("GET", path)).status, 404, path);
  assert.equal((await ask("OPTIONS", "/api/t/leer")).headers.get("allow"), "GET, HEAD, OPTIONS");
  const post = await ask("OPTIONS", "/api/t/x/y");
  assert.equal(post.status, 204);
  assert.equal(post.headers.get("allow"), "OPTIONS, POST");
}));
