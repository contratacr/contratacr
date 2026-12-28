// "Administrar mi negocio" in Durable Objects (docs/infra/negocio-en-objetos.md), in the runner's copy of a wrangler file just before its deploy: the NEGOCIO binding and
// PRO_NEGOCIO_DO.   node scripts/cloudflare/business-binding.mjs wrangler.jsonc
// With `pase` the binding is there and the switch stays off: only the transfer of a business reaches the objects.
// Off (any other value) it changes nothing. On, without NEGOCIO_WORKER (set by the workflow only after the objects' own Worker is deployed) it stops the deploy:
// a site without the switch would read the rows that stayed behind.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], worker = process.env.NEGOCIO_WORKER, value = process.env.PRO_NEGOCIO_DO;
const fail = (why) => { console.error(`business: ${why}`); process.exit(1); };
if (!file) fail("no file");
if (value !== "1" && value !== "pase") { console.log("business: Supabase only (Durable Object off)"); process.exit(0); }
if (!/^contratacr-negocio(-preview)?$/.test(worker ?? "")) fail("the switch is on and its Worker was not deployed");
const text = readFileSync(file, "utf8");
if (text.includes('"NEGOCIO"')) fail(`already bound in ${file}`);
const binding = JSON.stringify({ name: "NEGOCIO", class_name: "Negocio", script_name: worker });
// Another object may have added the block before.
const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
const bound = existing.test(text) ? text.replace(existing, (m) => `${m}${binding},`) : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
const next = bound.replace(/"vars":\s*\{/, (m) => `${m}\n    "PRO_NEGOCIO_DO": "${value}",`);
if (!next.includes('"NEGOCIO"') || !next.includes('"PRO_NEGOCIO_DO"')) fail(`vars block not found in ${file}`);
writeFileSync(file, next);
console.log(`business: ${worker} bound in ${file}`);
