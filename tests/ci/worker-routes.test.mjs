// Which Worker serves each route (docs/infra/prod-worker-split.md). cloudflare-worker.js forwards by path and
// scripts/cloudflare/select-worker-routes.mjs deletes route files per build: if the two disagree, a route is forwarded to a
// Worker that does not have it, or stays in the main Worker for nothing. Runs without npm ci (Node built-ins only).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const SCRIPT = join(process.cwd(), "scripts/cloudflare/select-worker-routes.mjs");
const worker = readFileSync("cloudflare-worker.js", "utf8");
const pattern = (name) => {
  const source = new RegExp(`^const ${name} = /(.+)/;$`, "m").exec(worker);
  assert.ok(source, `${name} not found in cloudflare-worker.js`);
  return new RegExp(source[1]);
};
const [PRO_PATH, SOCIAL_IMAGE_PATH, AUX_PATH] = ["PRO_PATH", "SOCIAL_IMAGE_PATH", "AUX_PATH"].map(pattern);
const servedBy = (path) => (PRO_PATH.test(path) || SOCIAL_IMAGE_PATH.test(path) ? "pro" : AUX_PATH.test(path) ? "aux" : "main");

const ROUTE = /(^|\/)(page|route|opengraph-image|twitter-image)\.(tsx?|jsx?)$/;
function routes(dir, root = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) routes(full, root, out);
    else if (ROUTE.test(name)) out.push(relative(root, full).split("\\").join("/"));
  }
  return out;
}

/** Addresses that reach a route file: dynamic parts filled in, route groups dropped, with and without the language. */
function addresses(file) {
  const parts = file.split("/");
  const name = parts.pop();
  const path = parts.filter((p) => !/^\(.*\)$/.test(p)).map((p) => (p === "[locale]" ? p : p.replace(/^\[+(\.\.\.)?.+$/, "x1")));
  if (/^(opengraph|twitter)-image/.test(name)) path.push(name.split(".")[0]);
  if (path[0] !== "[locale]") return ["/" + path.join("/")];
  const rest = path.slice(1).join("/");
  return ["/" + rest, "/es/" + rest, "/en/" + rest];
}

/** Route files that each build keeps, by running the real script on a copy. */
function kept(mode) {
  const dir = mkdtempSync(join(tmpdir(), "ccr-routes-"));
  try {
    cpSync("src/app", join(dir, "src/app"), { recursive: true });
    cpSync("src/lib/asistente", join(dir, "src/lib/asistente"), { recursive: true });
    const log = execFileSync(process.execPath, [SCRIPT, mode], { cwd: dir, env: { ...process.env, CCR_ALLOW_ROUTE_PRUNE: "1" }, encoding: "utf8" });
    assert.ok(existsSync(join(dir, "src/app")));
    return { files: new Set(routes(join(dir, "src/app"))), log };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const all = routes("src/app");
const builds = { main: kept("main"), pro: kept("pro"), aux: kept("aux") };

test("every address goes to a Worker whose build has its route", () => {
  assert.ok(all.length > 400, `only ${all.length} routes found`);
  for (const file of all) {
    for (const path of addresses(file)) assert.ok(builds[servedBy(path)].files.has(file), `${path} goes to ${servedBy(path)}, whose build does not have ${file}`);
  }
});

test("the main build keeps no route that another Worker serves (social images stay as stubs)", () => {
  for (const file of builds.main.files) {
    if (/(opengraph|twitter)-image\./.test(file)) continue;
    for (const path of addresses(file)) assert.equal(servedBy(path), "main", `${file} is still in the main build but ${path} is forwarded`);
  }
});

test("the aux build only has its own routes and the ones the assistant calls in process", () => {
  const shared = /shared by the assistant \((.*)\)$/m.exec(builds.aux.log)?.[1].split(", ") ?? [];
  for (const file of builds.aux.files) {
    assert.ok(shared.includes(file) || addresses(file).every((path) => servedBy(path) === "aux"), `${file} is in the aux build but nothing is forwarded to it`);
  }
});

test("the server PDFs, which carry jspdf, are only in the aux Worker", () => {
  for (const file of all.filter((f) => /jspdf-node/.test(readFileSync(join("src/app", f), "utf8")))) {
    assert.ok(!builds.main.files.has(file), `${file} would put jspdf (about 150 KiB gzip) in the main Worker`);
  }
});

test("a build file of the Pro Worker that is missing is never kept by the browser; one that exists is", () => {
  const source = /^function missingIsNotKept[\s\S]+?^}$/m.exec(worker);
  assert.ok(source, "missingIsNotKept not found in cloudflare-worker.js");
  const missingIsNotKept = new Function(`${source[0]}; return missingIsNotKept;`)();
  const year = "public, max-age=31536000, immutable";
  const cache = (path, status) => missingIsNotKept(path, new Response(status === 304 ? null : "x", { status, headers: { "Cache-Control": year } })).headers.get("Cache-Control");
  assert.equal(cache("/_pro/_next/static/chunks/a.js", 404), "no-store");
  assert.equal(cache("/_pro/_next/static/chunks/a.js", 500), "no-store");
  assert.equal(cache("/_pro/_next/static/chunks/a.js", 200), year);
  assert.equal(cache("/_pro/_next/static/chunks/a.js", 304), year);
  assert.equal(cache("/dashboard/pro", 404), year);
  assert.ok(worker.includes("return missingIsNotKept(pathname, await env.PRO_WORKER.fetch(request))"));
});

test("the sample Pro account is only signed out by leaving the demo while the demo is on", () => {
  const exit = readFileSync("src/components/pro/pro-demo-auto-exit.tsx", "utf8");
  assert.ok(exit.includes("if (!PRO_UI_ENABLED || !PRO_DEMO_UI_ENABLED || leaving.current || !outside) return;"));
});
