// Turns on the Durable Object rate limiter (docs/pro/rate-limits.md, "Durable Objects") in the runner's copy of a wrangler
// file, just before its deploy: the LIMITES binding and RATE_LIMIT_DO=1. Without RATE_LIMIT_DO_WORKER (set by the workflow
// only after the limiter's own Worker is deployed) it changes nothing and the limits stay in Postgres.
//   node scripts/cloudflare/rate-limit-binding.mjs wrangler.jsonc
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
const worker = process.env.RATE_LIMIT_DO_WORKER;
if (!worker) { console.log("rate limits: Postgres (Durable Object off)"); process.exit(0); }
if (!file || !/^contratacr-limites(-preview)?$/.test(worker)) { console.error("rate limits: invalid file or Worker name"); process.exit(1); }
const text = readFileSync(file, "utf8");
if (text.includes('"LIMITES"')) { console.error(`rate limits: already bound in ${file}`); process.exit(1); }
const binding = JSON.stringify({ name: "LIMITES", class_name: "LimiteDeUso", script_name: worker });
// The live counter may have added its own durable_objects block before (EN_VIVO).
const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
const bound = existing.test(text)
  ? text.replace(existing, (m) => `${m}${binding},`)
  : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
const next = bound.replace(/"vars":\s*\{/, (m) => `${m}\n    "RATE_LIMIT_DO": "1",`);
if (!next.includes('"LIMITES"') || !next.includes('"RATE_LIMIT_DO"')) { console.error(`rate limits: vars block not found in ${file}`); process.exit(1); }
writeFileSync(file, next);
console.log(`rate limits: ${worker} bound in ${file}`);
