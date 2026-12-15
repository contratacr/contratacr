// Worker size guard (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md section 8). A Worker script that is too big is
// started from scratch on every request (test: 59 MB / 12.4 MB gzip, a new isolate per request, ~0.4 s CPU each), so the
// upload size has a budget per environment. Reads the "Total Upload: X KiB / gzip: Y KiB" line of `wrangler deploy
// --dry-run` and fails when the gzip size passes the budget in scripts/ci/worker-size-budget.json.
// Usage: node scripts/ci/worker-size-budget.mjs <wrangler-dry-run.log> <key in worker-size-budget.json: test, test-pro, test-aux, production, production-pro, production-aux>
import { readFileSync } from "node:fs";

const [logFile, environment] = process.argv.slice(2);
const budgets = JSON.parse(readFileSync(new URL("./worker-size-budget.json", import.meta.url), "utf8"));
const budget = budgets[environment];
if (!budget) throw new Error(`No Worker size budget for "${environment}".`);
const match = readFileSync(logFile, "utf8").match(/Total Upload:\s*([\d.]+)\s*KiB\s*\/\s*gzip:\s*([\d.]+)\s*KiB/);
if (!match) throw new Error("wrangler did not report the upload size (Total Upload line missing).");
const [raw, gzip] = [Number(match[1]), Number(match[2])];
const line = `Worker upload ${raw.toFixed(0)} KiB, gzip ${gzip.toFixed(0)} KiB; budget for ${environment}: ${budget.gzipKiB} KiB gzip.`;
if (gzip > budget.gzipKiB) {
  console.error(`${line}\nOver budget. Move large static data to public/ or the database, load heavy libraries only where used, or split the Worker. Raise the budget only with Isaac's OK.`);
  process.exit(1);
}
console.log(line);
