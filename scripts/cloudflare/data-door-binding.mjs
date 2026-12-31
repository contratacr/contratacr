// The data engine (docs/infra/puerta-de-datos.md) in the runner's copy of a wrangler file, just before its deploy: the DATOS binding and DATA_DOOR_D1, always both.
//   node scripts/cloudflare/data-door-binding.mjs wrangler.jsonc          the site, Mi negocio and the auxiliary Worker: all three ask with accountsFetch
// On with DATA_DOOR_D1=1 in D1_SWITCHES; otherwise it changes nothing. On and without DATOS_WORKER (set by the workflow only after the engine is deployed) it stops the deploy.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], worker = process.env.DATOS_WORKER ?? "", fail = (why) => { console.error(`data door: ${why}`); process.exit(1); };
if (!(process.env.D1_SWITCHES ?? "").split(/\s+/).includes("DATA_DOOR_D1=1")) { console.log("data door: off"); process.exit(0); }
if (!/(^|\/)wrangler(\.pro|\.aux)?\.jsonc$/.test(file ?? "")) fail("only the Workers of the site ask the engine");
// The door for the scripts of the team (api/datos/rest/v1): a switch of its own, and only with the other one.
const scripts = (process.env.D1_SWITCHES ?? "").split(/\s+/).includes("DATA_SCRIPTS_D1=1");
const production = process.env.EFFECTIVE_TARGET_ENVIRONMENT === "production";
if (worker !== `contratacr-datos-motor${production ? "" : "-preview"}`) fail("the switch is on and its Worker was not deployed, or it is of the other environment");
const text = readFileSync(file, "utf8"); if (text.includes('"DATOS"')) fail(`already bound in ${file}`);
const binding = JSON.stringify({ binding: "DATOS", service: worker }), there = /"services":\s*\[/;
const next = (there.test(text) ? text.replace(there, (m) => `${m}${binding},`) : text.replace(/"vars":\s*\{/, (m) => `"services": [${binding}],\n  ${m}`)).replace(/"vars":\s*\{/, (m) => `${m}\n    "DATA_DOOR_D1": "1",${scripts ? `\n    "DATA_SCRIPTS_D1": "1",` : ""}`);
if (!next.includes('"DATOS"') || !next.includes('"DATA_DOOR_D1"')) fail(`vars block not found in ${file}`);
writeFileSync(file, next); console.log(`data door: ${worker} bound in ${file}`);
