// Adds the encrypted base of contacts (docs/infra/datos-de-contacto.md) to the runner's copy of wrangler.jsonc, just before its deploy: only the main Worker opens it, and only in test.
// On with CONTACT_D1=1 in D1_SWITCHES. The id comes from cloudflare/d1/contacto/wrangler.jsonc, where it is written once the base exists. Without the switch it changes nothing.
//   node scripts/cloudflare/contact-d1-binding.mjs wrangler.jsonc
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], fail = (why) => { console.error(`contacts in D1: ${why}`); process.exit(1); };
if (!(process.env.D1_SWITCHES ?? "").split(/\s+/).includes("CONTACT_D1=1")) { console.log("contacts in D1: off"); process.exit(0); }
if (process.env.EFFECTIVE_TARGET_ENVIRONMENT !== "test") fail("only test has this base");
if (!/(^|\/)wrangler\.jsonc$/.test(file ?? "")) fail("only the main Worker opens this base");
const id = /"database_name": "contratacr-contacto-test",\s*"database_id": "([0-9a-f-]{36})"/.exec(readFileSync(new URL("../../cloudflare/d1/contacto/wrangler.jsonc", import.meta.url), "utf8"))?.[1];
if (!id || id.startsWith("00000000-")) fail("its id is not in cloudflare/d1/contacto/wrangler.jsonc yet");
const text = readFileSync(file, "utf8");
if (text.includes('"CONTACTO_D1"')) fail(`already bound in ${file}`);
const binding = JSON.stringify({ binding: "CONTACTO_D1", database_name: "contratacr-contacto-test", database_id: id });
const next = /"d1_databases":\s*\[/.test(text) ? text.replace(/"d1_databases":\s*\[/, (m) => `${m}\n    ${binding},`) : text.replace(/"vars":\s*\{/, (m) => `"d1_databases": [${binding}],\n  ${m}`);
if (next === text) fail(`vars block not found in ${file}`);
writeFileSync(file, next);
console.log(`contacts in D1: bound in ${file}`);
