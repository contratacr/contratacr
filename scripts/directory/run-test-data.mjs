#!/usr/bin/env node
// TEST ONLY (2026-11-28). Runs the directory data scripts that fill what the test site shows from data
// (section filter chips, «Cabinas» in Hospedaje, «Ver menú» links) against the TEST database from the
// Supabase migrations workflow (input directory_data, target test only):
//   osm-import-sections.mjs    (places of the sections the seed package predates: Parqueos, Lavacar, Atracciones,
//                               Tiendas, Centros comerciales, Mercados, Trámites, Educación, Transporte, Hospedaje por días;
//                               their hours/website/e-mail; tours → attraction; added 2026-11-28)
//   osm-reclassify-cleanup.mjs (mis-hits out of their sections; supabase-js, so it gets NEXT_PUBLIC_SUPABASE_URL and
//                               SUPABASE_SERVICE_ROLE_KEY only after the URL is checked to be the test project)
//   osm-filter-attributes.mjs  (cuisines, sodas, bank/fuel brand, grocery chain, MEP, cabinas; migration 546)
//   backfill-menu-links.mjs    (attributes.menuUrl from the OSM menu tags)
//   backfill-contacts.mjs      (phone, WhatsApp and social links of places imported before 2026-11-27)
//   taxonomy-reclassify.mjs    (taxonomy steps 3-4, 2026-12-09: OSM subtypes split out of «Otra tienda» and neighbours,
//                               greengrocers → Mercados and tiles → Ferreterías through dir_import_reclassify, wholesale,
//                               vegetarian; name rules: government institutions, restaurant cuisines, bars out of cafés.
//                               Prints counts and samples per rule; its dry run executes the writes and rolls them back)
// SAMPLE MODE by default (2026-12-14, docs/infra/directory-lean.md): test holds a ~300 place sample, so
// osm-import-sections.mjs gets --sample (no new places, extras only for places that exist); the other steps only update
// places that already exist. --full imports every section of the extract again (tens of thousands of places: only with
// the owner's OK). LEAN by default: every step writes no receipts/history/import rows; each child writes its audit
// to --audit-dir (default ~/contratacr-archivo/audit) and this runner copies the files to R2 dir-archive/audit/<ref>/
// with --r2-via https://test.contratacr.com (the service key stays here). --full-audit = the old behaviour.
// All scripts are dry-run by default, idempotent (deterministic action ids through dir_place_mutate) and touch only
// unclaimed places without a manager. This wrapper:
//   * refuses anything but target "test" and a SUPABASE_DB_URL whose project ref is oqheayqqprpciqdvdaqo
//     (direct host db.<ref>.supabase.co or Supavisor user postgres.<ref>); the production ref is rejected by name too;
//   * never prints the URL: it is split into PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE for psql;
//   * moves the transaction pooler (6543) to session mode (5432), like run-seed.zsh;
//   * passes PRO_LOCAL_DB_OK only to these child processes, only after the checks above.
// Usage (CI): SUPABASE_DB_URL=… NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//   node scripts/directory/run-test-data.mjs test --pois <osm-pois.json> --admin-areas <osm-admin-areas.json> [--apply]
//     [--full] [--full-audit] [--audit-dir <dir>] [--r2-via https://test.contratacr.com]
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TEST_REF = "oqheayqqprpciqdvdaqo";
const PRODUCTION_REF = "kskueodxaksxvjrysouw";
const HERE = dirname(fileURLToPath(import.meta.url));
const fail = (message) => { console.error(`ABORTED: ${message}`); process.exit(2); };

/**
 * Steps of a run (pure, unit tested). Sample mode (default): osm-import-sections gets --sample (no new places). Every step
 * writes its audit to auditDir; --full-audit passes through. Only osm-reclassify-cleanup gets the supabase-js credentials.
 */
export function planSteps({ pois, areas, apply, full = false, fullAudit = false, auditDir, env = {}, api = null, serviceKey = "" }) {
  const mode = apply ? ["--apply"] : [];
  const lean = [...(fullAudit ? ["--full-audit"] : []), "--audit-dir", auditDir];
  // Order matters: places first (the later steps match places by OSM reference), MEP/filters after the import.
  return [
    ["osm-import-sections.mjs", ["--pois", pois, "--admin-areas", areas, ...(full ? [] : ["--sample"]), ...lean, ...mode], env],
    ["osm-reclassify-cleanup.mjs", ["--osm", pois, "--actor", ACTOR, "--remote-ok", ...lean, ...mode],
      { ...env, NEXT_PUBLIC_SUPABASE_URL: api?.origin ?? "", SUPABASE_SERVICE_ROLE_KEY: serviceKey }],
    ["osm-filter-attributes.mjs", ["--pois", pois, ...lean, ...mode], env],
    ["backfill-menu-links.mjs", ["--pois", pois, ...lean, ...mode], env],
    ["backfill-contacts.mjs", ["--pois", pois, ...lean, ...mode], env],
    // After the filters: OSM cuisines win, the name only fills restaurants that still have none.
    ["taxonomy-reclassify.mjs", ["--pois", pois, ...lean, ...mode], env],
  ];
}
const ACTOR = "c0a7f0e5-0000-4000-8000-000000000536"; // the system actor the directory scripts already use

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
const [target, ...rest] = process.argv.slice(2);
if (target !== "test") fail("this runner only accepts the target \"test\".");
const apply = rest.includes("--apply");
const poisIndex = rest.indexOf("--pois");
const pois = poisIndex >= 0 ? rest[poisIndex + 1] : "";
if (!pois || !existsSync(pois)) fail("--pois <osm-pois.json> is required and must exist.");
const areasIndex = rest.indexOf("--admin-areas");
const areas = areasIndex >= 0 ? rest[areasIndex + 1] : "";
if (!areas || !existsSync(areas)) fail("--admin-areas <osm-admin-areas.json> is required and must exist.");
const argVal = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] ?? "" : ""; };
const auditDir = argVal("--audit-dir") || join(homedir(), "contratacr-archivo", "audit");
const r2Via = argVal("--r2-via").replace(/\/+$/, "");
if (r2Via && r2Via !== "https://test.contratacr.com") fail("--r2-via only accepts https://test.contratacr.com.");

const raw = process.env.SUPABASE_DB_URL?.trim() ?? "";
if (!raw) fail("SUPABASE_DB_URL is empty.");
let url;
try { url = new URL(raw); } catch { fail("SUPABASE_DB_URL is not a valid URL."); }
if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") fail("SUPABASE_DB_URL must be a PostgreSQL URL.");
const host = url.hostname.toLowerCase();
const user = decodeURIComponent(url.username);
if (raw.includes(PRODUCTION_REF)) fail("the database URL names the production project.");
const direct = host === `db.${TEST_REF}.supabase.co`;
const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host) && user === `postgres.${TEST_REF}`;
if (!direct && !pooler) fail("the database URL is not the test project.");
let port = url.port || "5432";
if (pooler && port === "6543") port = "5432";
if (port !== "5432") fail("use a session connection (port 5432).");

const env = {
  ...process.env,
  PGHOST: host, PGPORT: port, PGUSER: user, PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, "")) || "postgres",
  PGSSLMODE: "require", PGAPPNAME: "contratacr-directory-test-data", PGCONNECT_TIMEOUT: "15",
  PRO_LOCAL_DB_OK: "1",
};
delete env.SUPABASE_DB_URL;
// supabase-js credentials go only to osm-reclassify-cleanup.mjs, and only for the test project's API host.
const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
delete env.NEXT_PUBLIC_SUPABASE_URL;
delete env.SUPABASE_SERVICE_ROLE_KEY;
delete env.SERVICE_ROLE_KEY;
if (!apiUrl || !serviceKey) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (osm-reclassify-cleanup.mjs).");
if (apiUrl.includes(PRODUCTION_REF) || serviceKey.includes(PRODUCTION_REF)) fail("the API URL names the production project.");
let api;
try { api = new URL(apiUrl); } catch { fail("NEXT_PUBLIC_SUPABASE_URL is not a valid URL."); }
if (api.protocol !== "https:" || api.hostname.toLowerCase() !== `${TEST_REF}.supabase.co`) fail("NEXT_PUBLIC_SUPABASE_URL is not the test project.");
{ // A JWT service key names its project: it must be the test one too.
  const parts = serviceKey.split(".");
  if (parts.length === 3) {
    let ref = null;
    try { ref = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).ref ?? null; } catch { /* not a JWT payload */ }
    if (ref !== null && ref !== TEST_REF) fail("SUPABASE_SERVICE_ROLE_KEY is not a key of the test project.");
  }
}

// The same check on the server side: the connected database must be the test project (its pooler user or the
// direct host). Refuses before any write.
const who = spawnSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", "select current_user, current_database()"], { env, encoding: "utf8" });
if (who.status !== 0) fail(`could not connect to the test database (${(who.stderr || "").split("\n")[0]}).`);
console.log(`Connected to the test project (${direct ? "direct" : "session pooler"}), mode: ${apply ? "APPLY" : "dry run"}.`);

const steps = planSteps({ pois, areas, apply, full: rest.includes("--full"), fullAudit: rest.includes("--full-audit"), auditDir, env, api, serviceKey });
console.log(`Directory: ${rest.includes("--full") ? "FULL import of every section (--full)" : "sample mode (no new places)"} · ${rest.includes("--full-audit") ? "full audit in the database" : `lean, audit files in ${auditDir}`}.`);
let failed = false;
for (const [script, scriptArgs, scriptEnv] of steps) {
  console.log(`\n== ${script}`);
  const run = spawnSync(process.execPath, [join(HERE, script), ...scriptArgs], { env: scriptEnv, stdio: "inherit" });
  if (run.status !== 0) { console.error(`${script} exited with ${run.status}`); failed = true; break; }
}
// Audit files → R2 dir-archive/audit/<test ref>/ (only on --apply: the dry runs roll back and write none). Also after a
// failed step: what the earlier steps wrote must not stay only on the runner.
if (apply && r2Via) {
  const { putArchivePart } = await import("./dir-archive-r2.mjs");
  const files = existsSync(auditDir) ? readdirSync(auditDir).filter((f) => f.endsWith(".jsonl.gz") && f.includes(`-${TEST_REF}-`)) : [];
  for (const f of files) {
    try { const r = await putArchivePart(r2Via, serviceKey, `dir-archive/audit/${TEST_REF}/${f.toLowerCase()}`, readFileSync(join(auditDir, f))); console.log(`R2: ${r.path} (${r.result})`); }
    catch (e) { console.error(`R2: ${f}: ${e?.message ?? e}`); failed = true; }
  }
  if (!files.length) console.log("R2: no audit files (nothing was written).");
}
process.exit(failed ? 1 : 0);
}
