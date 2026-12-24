// Turns on the visit and click counters in Durable Objects (docs/infra/contadores-do.md) in the runner's copy of a wrangler file,
// just before its deploy: the COUNTERS binding and the two switches. Without COUNTERS_WORKER (set by the workflow only with
// COUNTERS_DO_WRITE=1 and after the objects' own Worker is deployed) it changes nothing and Postgres counts alone.
//   node scripts/cloudflare/counters-binding.mjs wrangler.jsonc
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], worker = process.env.COUNTERS_WORKER;
if (!worker) { console.log("visit counters: Postgres (Durable Object off)"); process.exit(0); }
if (!file || !/^contratacr-limites(-preview)?$/.test(worker)) { console.error("visit counters: invalid file or Worker name"); process.exit(1); }
const text = readFileSync(file, "utf8");
if (text.includes('"COUNTERS"')) { console.error(`visit counters: already bound in ${file}`); process.exit(1); }
const read = process.env.COUNTERS_DO_READ === "1" ? "1" : "0";
const binding = JSON.stringify({ name: "COUNTERS", class_name: "ContadorDeFicha", script_name: worker });
// The live counter, the rate limits or realtime may have added the block before.
const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
const bound = existing.test(text)
  ? text.replace(existing, (m) => `${m}${binding},`)
  : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
const next = bound.replace(/"vars":\s*\{/, (m) => `${m}\n    "COUNTERS_DO_WRITE": "1",\n    "COUNTERS_DO_READ": "${read}",`);
if (!next.includes('"COUNTERS"') || !next.includes('"COUNTERS_DO_READ"')) { console.error(`visit counters: vars block not found in ${file}`); process.exit(1); }
writeFileSync(file, next);
console.log(`visit counters: ${worker} bound in ${file} (read ${read === "1" ? "on" : "off"})`);
