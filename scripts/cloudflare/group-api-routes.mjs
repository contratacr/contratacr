// One route instead of hundreds (docs/infra/prod-worker-split.md, "Rutas agrupadas"). Next writes about 7 KiB of its own code
// for each route file, and Turbopack writes the shared modules again for many of them: the 290 routes of /api/pro were a third
// of the aux Worker. In the build of a split Worker this script turns the route files of a folder into plain modules
// (`route.ts` -> `ruta.ts`, same folder, same code) and writes one catch-all route that loads the one that was asked.
// The addresses, the methods, the 405 and the OPTIONS answers stay the same. It runs from `npm run cloudflare:build`, does nothing
// outside a split build, and changes files: only in CI or in a disposable copy, like select-worker-routes.mjs.
// Left alone: routes with [parameters], with settings of their own (dynamic, maxDuration…) or that other modules import.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const APP = "src/app";
export const GROUPS = { aux: ["api/pro"] };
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
    const m = /^\s*export\s+(?:(?:async\s+)?function|const)\s+(\w+)/.exec(line);
    if (!m || !METHODS.includes(m[1])) return false;
    names.push(m[1]);
  }
  return names.length > 0;
}

/** The modules that `src` imports from src/app, as "api/pro/x/route". */
function importedRoutes(all) {
  const out = new Set();
  for (const file of all) {
    const text = readFileSync(file, "utf8");
    for (const [, spec] of text.matchAll(/['"]((?:@\/app\/|\.\.?\/)[^'"\n]*\broute)(?:\.ts)?['"]/g)) {
      out.add(spec.startsWith("@/") ? spec.slice("@/app/".length) : join(dirname(file), spec).split("\\").join("/").slice(APP.length + 1));
    }
  }
  return out;
}

export function groupedRoute(paths, base) {
  return `// Written by scripts/cloudflare/group-api-routes.mjs: one route for ${paths.length} addresses under /${base}.
type Handler = (request: Request, context: { params: Promise<object> }) => Response | Promise<Response>;
type Handlers = Partial<Record<string, Handler>>;
const ROUTES = new Map<string, () => Promise<unknown>>([
${paths.map((path) => `  [${JSON.stringify(`/${base}/${path}`)}, () => import(${JSON.stringify(`../${path}/ruta`)})],`).join("\n")}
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
  const all = existsSync("src") ? files("src") : [];
  const used = importedRoutes(all);
  const done = [];
  for (const base of GROUPS[worker] ?? []) {
    const root = `${APP}/${base}/`;
    const paths = all.filter((file) => file.startsWith(root) && file.endsWith("/route.ts"))
      .map((file) => file.slice(root.length, -"/route.ts".length))
      .filter((path) => path && !path.includes("[") && !path.includes("(") && !used.has(`${base}/${path}/route`) && onlyHandlers(readFileSync(`${root}${path}/route.ts`, "utf8")));
    // A route with a [parameter] that is left would answer before the catch-all.
    const dynamic = all.filter((file) => file.startsWith(root) && file.endsWith("/route.ts") && file.includes("["));
    if (dynamic.length) {
      const pattern = new RegExp(`^(?:${dynamic.map((file) => file.slice(root.length, -"/route.ts".length).split("/").map((p) => (/^\[+\.\.\./.test(p) ? ".+" : p.startsWith("[") ? "[^/]+" : p.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/")).join("|")})$`);
      for (let i = paths.length - 1; i >= 0; i--) if (pattern.test(paths[i])) paths.splice(i, 1);
    }
    if (paths.length < 2) continue;
    for (const path of paths) renameSync(`${root}${path}/route.ts`, `${root}${path}/ruta.ts`);
    mkdirSync(`${root}[...ruta]`);
    writeFileSync(`${root}[...ruta]/route.ts`, groupedRoute(paths.sort(), base));
    done.push({ base, paths });
  }
  return done;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const worker = process.env.NEXT_PUBLIC_CCR_WORKER ?? "";
  if (!GROUPS[worker]) process.exit(0);
  if (!process.env.CI && !process.env.CCR_ALLOW_ROUTE_PRUNE) throw new Error("Refusing to group routes outside CI (set CCR_ALLOW_ROUTE_PRUNE=1 in a disposable copy).");
  for (const { base, paths } of group(worker)) console.log(`group-api-routes ${worker}: ${paths.length} routes of /${base} in one`);
}
