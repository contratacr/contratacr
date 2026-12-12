// Split Workers on test (docs/infra/pro-worker-split.md). CI-only: prunes the route files of a FRESH checkout before
// `opennextjs-cloudflare build`, so one codebase gives two Worker bundles. Never run it in a working tree you keep.
//   main: everything except the Pro space (/dashboard/pro, /pro-preview) and /api/pro, which the Pro Worker serves.
//   pro:  only the Pro space, /pro-preview and /api/pro, plus the shared root, locale and dashboard layouts.
// Only Next route files are removed (page, route, metadata images, robots, sitemap); other modules stay, unused.
// Usage: node scripts/cloudflare/select-worker-routes.mjs <main|pro>
import { readdirSync, rmSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const mode = process.argv[2];
if (mode !== "main" && mode !== "pro") throw new Error("Usage: select-worker-routes.mjs <main|pro>");
if (!process.env.CI && !process.env.CCR_ALLOW_ROUTE_PRUNE) throw new Error("Refusing to prune routes outside CI (set CCR_ALLOW_ROUTE_PRUNE=1 in a disposable copy).");

const APP = "src/app";
// Pro Worker paths (keep in sync with PRO_PATH in cloudflare-worker.js).
const KEEP_IN_PRO = "[locale]/dashboard/profesional/page.tsx";
const PRO = [/^\[locale\]\/dashboard\/pro(\/|$)/, /^\[locale\]\/pro-preview(\/|$)/, /^api\/pro(\/|$)/];
const ROUTE_FILE = /^(page|route|default|opengraph-image|twitter-image|icon|apple-icon|robots|sitemap|manifest)\.(tsx?|jsx?)$/;

const removed = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(APP, full).split("\\").join("/");
    if (statSync(full).isDirectory()) {
      if (mode === "main" && PRO.some((re) => re.test(rel + "/"))) { rmSync(full, { recursive: true }); removed.push(rel + "/"); continue; }
      walk(full);
      continue;
    }
    // Mi panel's page module stays in the Pro build: /dashboard/pro renders it in the browser (mi-panel-en-pro.tsx). Only
    // the Pro paths are routed to the Pro Worker, so its /dashboard/profesional is never reached there.
    if (mode === "pro" && ROUTE_FILE.test(name) && !PRO.some((re) => re.test(rel)) && rel !== KEEP_IN_PRO) { rmSync(full); removed.push(rel); }
  }
}
walk(APP);
// Route folders named like files (favicon.ico/route.ts) are covered by the route-file rule above.
if (mode === "pro" && existsSync(join(APP, "favicon.ico"))) { /* keeps its route only if listed above */ }
console.log(`select-worker-routes ${mode}: removed ${removed.length} route entries`);
for (const r of removed.slice(0, 20)) console.log("  -", r);
if (removed.length > 20) console.log(`  … and ${removed.length - 20} more`);
