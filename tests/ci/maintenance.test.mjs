// Modo mantenimiento (src/lib/maintenance.ts). Corre en «Select required checks» sin npm ci: el módulo solo usa
// tipos borrables, así que Node lo carga tal cual (type stripping de Node 22.18+).
import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  decideMaintenance, timingSafeEqualText, isMaintenanceExemptPath, MAINTENANCE_HEADERS, MAINTENANCE_HTML,
  MAINTENANCE_SCRIPT, MAINTENANCE_SCRIPT_HASH, MAINTENANCE_MARKER_HEADER,
} from "../../src/lib/maintenance.ts";

const SECRET = "s3cret-for-tests-only";
const base = { flag: "1", secret: SECRET, pathname: "/", cookie: undefined, query: null };

test("without MAINTENANCE=1 nothing changes, whatever the request carries", () => {
  for (const flag of [undefined, "", "0", "true", "on"]) {
    assert.equal(decideMaintenance({ ...base, flag }), "pass", `flag ${flag}`);
    assert.equal(decideMaintenance({ ...base, flag, query: SECRET }), "pass", `flag ${flag} with query`);
    assert.equal(decideMaintenance({ ...base, flag, cookie: "wrong" }), "pass", `flag ${flag} with cookie`);
  }
});

test("MAINTENANCE=1 blocks pages and APIs without the bypass", () => {
  for (const pathname of ["/", "/es", "/buscar", "/dashboard/pro", "/api/report", "/opengraph-image"]) {
    assert.equal(decideMaintenance({ ...base, pathname }), "block", pathname);
  }
});

test("the right cookie passes, a wrong or empty one does not", () => {
  assert.equal(decideMaintenance({ ...base, cookie: SECRET }), "pass");
  assert.equal(decideMaintenance({ ...base, cookie: SECRET + "x" }), "block");
  assert.equal(decideMaintenance({ ...base, cookie: SECRET.slice(0, -1) }), "block");
  assert.equal(decideMaintenance({ ...base, cookie: "" }), "block");
});

test("?ccr_bypass with the right secret sets the cookie; a wrong one is blocked", () => {
  assert.equal(decideMaintenance({ ...base, query: SECRET }), "set-cookie");
  assert.equal(decideMaintenance({ ...base, query: "nope" }), "block");
  assert.equal(decideMaintenance({ ...base, query: "nope", cookie: SECRET }), "pass");
});

test("with no secret configured nobody passes (an empty secret never opens the site)", () => {
  for (const secret of [undefined, ""]) {
    assert.equal(decideMaintenance({ ...base, secret, cookie: "" }), "block");
    assert.equal(decideMaintenance({ ...base, secret, query: "" }), "block");
  }
});

test("health checks and static files keep answering during maintenance", () => {
  for (const pathname of ["/api/health", "/api/health/db", "/_next/static/chunks/a.js", "/_pro/_next/static/x.js", "/logo-mark.png", "/favicon.ico", "/fotos/a.webp"]) {
    assert.equal(isMaintenanceExemptPath(pathname), true, pathname);
    assert.equal(decideMaintenance({ ...base, pathname }), "pass", pathname);
  }
  for (const pathname of ["/api/healthz", "/api/healthcheck", "/", "/_nextish"]) assert.equal(isMaintenanceExemptPath(pathname), false, pathname);
});

test("timing-safe comparison", () => {
  assert.equal(timingSafeEqualText("abc", "abc"), true);
  assert.equal(timingSafeEqualText("abc", "abd"), false);
  assert.equal(timingSafeEqualText("abc", "abcd"), false);
  assert.equal(timingSafeEqualText("", ""), true);
  assert.equal(timingSafeEqualText("ñ", "n"), false);
});

test("the 503 page is self-contained Spanish, noindex, with Retry-After and no cache", () => {
  assert.match(MAINTENANCE_HTML, /<html lang="es">/);
  assert.match(MAINTENANCE_HTML, /Estamos mejorando ContrataCR/);
  assert.match(MAINTENANCE_HTML, /Volvemos en unos minutos\. Gracias por su paciencia\./);
  assert.match(MAINTENANCE_HTML, />Reintentar</);
  assert.match(MAINTENANCE_HTML, /<meta name="robots" content="noindex/);
  assert.doesNotMatch(MAINTENANCE_HTML, /src=["']?(?:https?:)?\/\//, "no external assets");
  // The only absolute link is the official Facebook page; no stylesheet, font or image is fetched.
  const links = [...MAINTENANCE_HTML.matchAll(/href=["']((?:https?:)?\/\/[^"']+)/g)].map(m => m[1]);
  assert.deepEqual(links, ["https://www.instagram.com/contratacr"]);
  assert.doesNotMatch(MAINTENANCE_HTML, /<link\b|@import|url\(/);
  assert.ok(Number(MAINTENANCE_HEADERS["Retry-After"]) > 0);
  assert.match(MAINTENANCE_HEADERS["X-Robots-Tag"], /noindex/);
  assert.match(MAINTENANCE_HEADERS["Cache-Control"], /no-store/);
});

test("the 503 carries the maintenance marker and a CSP that allows only its own script", () => {
  assert.equal(MAINTENANCE_HEADERS[MAINTENANCE_MARKER_HEADER], "1");
  const hash = "sha256-" + createHash("sha256").update(MAINTENANCE_SCRIPT).digest("base64");
  assert.equal(MAINTENANCE_SCRIPT_HASH, hash, "update MAINTENANCE_SCRIPT_HASH after editing the script");
  const csp = MAINTENANCE_HEADERS["Content-Security-Policy"];
  assert.ok(csp.includes(`script-src '${hash}'`));
  assert.match(csp, /connect-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe/);
  assert.ok(MAINTENANCE_HTML.includes(`<script>${MAINTENANCE_SCRIPT}</script>`));
  assert.match(MAINTENANCE_SCRIPT, /\/api\/health/);
  assert.match(MAINTENANCE_SCRIPT, /60000/);
  assert.match(MAINTENANCE_HTML, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(MAINTENANCE_HTML, /text-overflow|ellipsis/);
});
