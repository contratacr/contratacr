// Turns on realtime in Durable Objects (docs/infra/tiempo-real-do.md) in the runner's copy of a wrangler file, just before its
// deploy: the TIEMPO_REAL binding and the switch of each area. Without TIEMPO_REAL_WORKER (set by the workflow only after the
// object's own Worker is deployed) it changes nothing and everything stays in Supabase Realtime.
//   node scripts/cloudflare/realtime-binding.mjs wrangler.jsonc
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], worker = process.env.TIEMPO_REAL_WORKER;
if (!worker) { console.log("realtime: Supabase (Durable Object off)"); process.exit(0); }
if (!file || !/^contratacr-tiempo-real(-preview)?$/.test(worker)) { console.error("realtime: invalid file or Worker name"); process.exit(1); }
const text = readFileSync(file, "utf8");
if (text.includes('"TIEMPO_REAL"')) { console.error(`realtime: already bound in ${file}`); process.exit(1); }
const switches = ["TIEMPO_REAL_AVISOS", "TIEMPO_REAL_CHAT"].map((key) => [key, process.env[key] === "1" ? "1" : "0"]);
const binding = JSON.stringify({ name: "TIEMPO_REAL", class_name: "CanalDePersona", script_name: worker });
// The live counter and the rate limits may have added the block before.
const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
const bound = existing.test(text)
  ? text.replace(existing, (m) => `${m}${binding},`)
  : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
const next = bound.replace(/"vars":\s*\{/, (m) => `${m}${switches.map(([key, value]) => `\n    "${key}": "${value}",`).join("")}`);
if (!next.includes('"TIEMPO_REAL"') || !next.includes('"TIEMPO_REAL_CHAT"')) { console.error(`realtime: vars block not found in ${file}`); process.exit(1); }
writeFileSync(file, next);
console.log(`realtime: ${worker} bound in ${file} (${switches.filter(([, v]) => v === "1").map(([k]) => k).join(", ") || "every area off"})`);
