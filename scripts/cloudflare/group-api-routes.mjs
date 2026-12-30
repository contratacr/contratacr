// One route instead of hundreds (docs/infra/prod-worker-split.md, "Rutas agrupadas"). Next writes about 7 KiB of its own code
// for each route file, and Turbopack writes the shared modules again for many of them: the 290 routes of /api/pro were a third
// of the aux Worker. In the build of a split Worker this script turns the route files of a folder into plain modules
// (`route.ts` -> `ruta.ts`, same folder, same code) and writes one catch-all route that loads the one that was asked.
// The routes of /api in the main Worker and those of the assistant are loaded with require(), so each shared module is written once
// (TOGETHER, below); /api/pro in the aux Worker is loaded with import().
// The addresses, the methods, the 405 and the OPTIONS answers stay the same. It runs from `npm run cloudflare:build`, does nothing
// outside a split build, and changes files: only in CI or in a disposable copy, like select-worker-routes.mjs.
// Left alone: routes with [parameters] or with settings of their own (dynamic, maxDuration…).
// The aux build also keeps route files that it does not serve, because the assistant calls their handlers in process
// (select-worker-routes.mjs, AUX_SHARED): there they are only modules, so they stop being routes too.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const APP = "src/app";
export const GROUPS = { aux: ["api/pro"], main: ["api"] };
// Routes that share most of their code, with the address of the folder itself among them. They are loaded with require() inside the
// handler, not with import(): Turbopack writes an import() (or another route) with its own copy of what it needs, and /api/asistente/frase
// alone carried a second copy of the recognizers of the assistant (more than 200 KiB gzip). As before, only the one that was asked runs.
export const TOGETHER = { aux: ["api/asistente"] };
const METHODS = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "DELETE", "PATCH"];

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name).split("\\").join("/");
    if (statSync(full).isDirectory()) files(full, out);
    else if (/\.(tsx?|mjs|js)$/.test(name)) out.push(full);
  }
  return out;
}

/** Only handlers (and types) are exported: nothing that Next has to read from the route file itself. */
export function onlyHandlers(source) {
  const names = [];
  for (const [line] of source.matchAll(/^\s*export\b.*$/gm)) {
    if (/^\s*export\s+(type|interface)\b/.test(line)) continue;
    // What every route has when it does not say it.
    if (/^\s*export\s+const\s+runtime\s*=\s*["']nodejs["'];?\s*$/.test(line)) continue;
    const m = /^\s*export\s+(?:(?:async\s+)?function|const)\s+(\w+)/.exec(line);
    if (!m || !METHODS.includes(m[1])) return false;
    names.push(m[1]);
  }
  return names.length > 0;
}

const IMPORTED = /(['"])((?:@\/app\/|\.\.?\/)[^'"\n]*\/|\.\/)route(\.ts)?\1/g;
/** Turns these route files ("api/pro/x") into plain modules, and corrects whoever imports them. */
function toModules(all, paths) {
  for (const path of paths) renameSync(`${APP}/${path}/route.ts`, `${APP}/${path}/ruta.ts`);
  const moved = new Set(paths);
  for (const file of all) {
    const now = existsSync(file) ? file : file.replace(/route\.ts$/, "ruta.ts");
    const before = readFileSync(now, "utf8");
    const after = before.replace(IMPORTED, (whole, quote, folder, extension = "") => {
      const path = folder.startsWith("@/") ? folder.slice("@/app/".length, -1) : join(dirname(file), folder, ".").split("\\").join("/").replace(/\/$/, "").slice(APP.length + 1);
      return moved.has(path) ? `${quote}${folder}ruta${extension}${quote}` : whole;
    });
    if (after !== before) writeFileSync(now, after);
  }
}

/** Routes of the aux build that the main Worker does not send to it (AUX_PATH in cloudflare-worker.js). */
function notServed(all) {
  const source = /^const AUX_PATH = \/(.+)\/;$/m.exec(readFileSync("cloudflare-worker.js", "utf8"));
  if (!source) throw new Error("AUX_PATH not found in cloudflare-worker.js");
  const served = new RegExp(source[1]);
  return all.filter((file) => file.startsWith(`${APP}/api/`) && file.endsWith("/route.ts")).map((file) => file.slice(APP.length + 1, -"/route.ts".length))
    .filter((path) => !served.test(`/${path.replace(/\[+[^\]]+\]+/g, "x1")}`));
}

export function groupedRoute(paths, base, together = false) {
  const load = (path) => { const file = JSON.stringify(`../${path ? `${path}/` : ""}ruta`); return together ? `async () => require(${file})` : `() => import(${file})`; };
  return `// Written by scripts/cloudflare/group-api-routes.mjs: one route for ${paths.length} addresses under /${base}.
type Handler = (request: Request, context: { params: Promise<object> }) => Response | Promise<Response>;
type Handlers = Partial<Record<string, Handler>>;
const ROUTES = new Map<string, () => Promise<unknown>>([
${paths.map((path) => `  [${JSON.stringify(path ? `/${base}/${path}` : `/${base}`)}, ${load(path)}],`).join("\n")}
]);
const answer = (method: string): Handler => async (request) => {
  // The address as it was written, not decoded: the same text that the middleware judged.
  const load = ROUTES.get(new URL(request.url).pathname.replace(/\\/$/, ""));
  if (!load) return new Response(null, { status: 404 });
  const handlers = (await load()) as Handlers;
  const handler = handlers[method] ?? (method === "HEAD" ? handlers.GET : undefined);
  if (handler) return handler(request, { params: Promise.resolve({}) });
  // As Next does for a route that does not have them (auto-implement-methods.js).
  if (method !== "OPTIONS") return new Response(null, { status: 405 });
  const allow = new Set(["OPTIONS", ...${JSON.stringify(METHODS)}.filter((name) => handlers[name])]);
  if (allow.has("GET")) allow.add("HEAD");
  return new Response(null, { status: 204, headers: { Allow: [...allow].sort().join(", ") } });
};
${METHODS.map((method) => `export const ${method} = answer("${method}");`).join("\n")}
`;
}

export function group(worker) {
  // The tests that import a handler are type-checked with the main build.
  const all = ["src", "tests"].flatMap((dir) => (existsSync(dir) ? files(dir) : []));
  const done = [];
  if (worker === "aux") { const paths = notServed(all); toModules(all, paths); done.push({ base: "", paths }); }
  for (const base of GROUPS[worker] ?? []) {
    const root = `${APP}/${base}/`;
    const paths = all.filter((file) => file.startsWith(root) && file.endsWith("/route.ts"))
      .map((file) => file.slice(root.length, -"/route.ts".length))
      .filter((path) => path && !path.includes("[") && !path.includes("(") && onlyHandlers(readFileSync(`${root}${path}/route.ts`, "utf8")));
    // A route with a [parameter] that is left would answer before the catch-all.
    const dynamic = all.filter((file) => file.startsWith(root) && file.endsWith("/route.ts") && file.includes("["));
    if (dynamic.length) {
      const pattern = new RegExp(`^(?:${dynamic.map((file) => file.slice(root.length, -"/route.ts".length).split("/").map((p) => (/^\[+\.\.\./.test(p) ? ".+" : p.startsWith("[") ? "[^/]+" : p.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/")).join("|")})$`);
      for (let i = paths.length - 1; i >= 0; i--) if (pattern.test(paths[i])) paths.splice(i, 1);
    }
    if (paths.length < 2) continue;
    toModules(all, paths.map((path) => `${base}/${path}`));
    mkdirSync(`${root}[...ruta]`);
    writeFileSync(`${root}[...ruta]/route.ts`, groupedRoute(paths.sort(), base, base === "api"));
    done.push({ base, paths });
  }
  for (const base of TOGETHER[worker] ?? []) {
    const root = `${APP}/${base}/`, own = `${APP}/${base}/route.ts`;
    const mine = all.filter((file) => file.startsWith(root) && file.endsWith("/route.ts"));
    if (!mine.includes(own)) continue;
    for (const file of mine) if (file.includes("[") || !onlyHandlers(readFileSync(file, "utf8"))) throw new Error(`${file}: a route of /${base} with [parameters] or settings of its own cannot be grouped.`);
    const paths = mine.map((file) => file.slice(root.length, -"route.ts".length).replace(/\/$/, "")).sort();
    toModules(all, paths.map((path) => (path ? `${base}/${path}` : base)));
    mkdirSync(`${root}[[...ruta]]`);
    writeFileSync(`${root}[[...ruta]]/route.ts`, groupedRoute(paths, base, true));
    done.push({ base, paths });
  }
  return done;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const worker = process.env.NEXT_PUBLIC_CCR_WORKER ?? "";
  if (!GROUPS[worker]) process.exit(0);
  if (!process.env.CI && !process.env.CCR_ALLOW_ROUTE_PRUNE) throw new Error("Refusing to group routes outside CI (set CCR_ALLOW_ROUTE_PRUNE=1 in a disposable copy).");
  for (const { base, paths } of group(worker)) console.log(`group-api-routes ${worker}: ${base ? `${paths.length} routes of /${base} in one` : `${paths.length} routes that it does not serve are only modules (${paths.join(", ")})`}`);
}
