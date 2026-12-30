// The Worker of the data engine (docs/infra/puerta-de-datos.md), just before its deploy: its two bases in the runner's copy of wrangler.datos.jsonc, and whether what it needs is there. Only in test.
//   node scripts/cloudflare/data-engine.mjs wrangler.datos.jsonc
// On with DATA_DOOR_D1=1 in D1_SWITCHES. It reads and changes nothing in Cloudflare nor in Supabase. Without the encrypted base, a migration, its key or the permissions of the migrations it stops the deploy
// and says which: the site that is live goes on.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = process.argv[2], env = process.env, root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url)), read = (p) => readFileSync(root(p), "utf8"), NAME = "contratacr-datos-motor-preview";
const fail = (why) => { console.error(`data engine: ${why}`); process.exit(1); };
if (!(env.D1_SWITCHES ?? "").split(/\s+/).includes("DATA_DOOR_D1=1")) { console.log("data engine: off"); process.exit(0); }
if (env.EFFECTIVE_TARGET_ENVIRONMENT !== "test") fail("only test has it");
if (!/(^|\/)wrangler\.datos\.jsonc$/.test(file ?? "")) fail("only its own file");
const idOf = (base, db) => new RegExp(`"database_name": "${db}",\\s*"database_id": "([0-9a-f-]{36})"`).exec(read(`cloudflare/d1/${base}/wrangler.jsonc`))?.[1];
const BASES = [["DATOS_D1", "datos", "contratacr-datos-test", (f) => Number(f.slice(0, 4)) >= 77], ["CONTACTO_D1", "contacto", "contratacr-contacto-test", (f) => Number(f.slice(0, 4)) >= 11]].map(([binding, base, db, needs]) => ({ binding, base, db, needs, id: idOf(base, db) }));
for (const b of BASES) if (!b.id || b.id.startsWith("00000000-")) fail(`the ${b.binding === "CONTACTO_D1" ? "encrypted " : ""}base ${b.db} does not exist yet: its id goes in cloudflare/d1/${b.base}/wrangler.jsonc`);
if (env.DATA_D1_DATABASE_ID !== BASES[0].id) fail("DATA_D1_DATABASE_ID is not the base of cloudflare/d1/datos/wrangler.jsonc: the engine and the site would look at different ones");
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY; if (!url || !key || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) fail("NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_ANON_KEY are needed");

const wrangler = (...args) => { try { return execFileSync("npx", ["wrangler", ...args], { cwd: root("."), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 2 ** 24 }); } catch { return null; } };
for (const b of BASES) {
  const out = wrangler("d1", "execute", b.db, "--remote", "--json", "-c", `cloudflare/d1/${b.base}/wrangler.jsonc`, "--command", "select name from d1_migrations"); let done; try { done = new Set(JSON.parse(out)[0].results.map((r) => r.name)); } catch { fail(`the migrations of ${b.db} could not be read`); }
  const missing = readdirSync(root(`cloudflare/d1/${b.base}/migrations`)).filter((f) => f.endsWith(".sql") && b.needs(f) && !done.has(f)).sort(); if (missing.length) fail(`${b.db} does not have ${missing.join(", ")}`);
}
let secrets; try { secrets = JSON.parse(wrangler("secret", "list", "--name", NAME, "--format", "json")).map((s) => s.name); } catch { fail(`the secrets of ${NAME} could not be read: does it have CONTACT_KEYS?`); }
if (!secrets.includes("CONTACT_KEYS")) fail(`${NAME} does not have CONTACT_KEYS`);

// The tables of each area and who may touch them, as the migrations leave them (written by scripts/datos/comparador.mjs --graba).
const says = JSON.parse(read("scripts/datos/permisos.json")), res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/datos_permisos`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(20_000) }).catch(() => null);
if (!res) fail("Supabase did not answer"); if (res.status === 404) fail("Supabase does not have migration 987"); if (!res.ok) fail(`Supabase answered ${res.status}`);
const real = await res.json(), bad = [];
for (const [t, one] of Object.entries(says)) for (const [what, v] of Object.entries(one)) if (JSON.stringify(real[t]?.[what] ?? null) !== JSON.stringify(v)) bad.push(real[t] ? `${t} (${what})` : `${t} (not in datos_tablas: the migration of its area is missing)`);
if (bad.length) fail(`Supabase is not as its migrations leave it: ${bad.join(", ")}`);

const text = readFileSync(file, "utf8"); if (/"binding":/.test(text)) fail(`already bound in ${file}`);
const next = text.replace(/"d1_databases":\s*\[\]/, `"d1_databases": ${JSON.stringify(BASES.map((b) => ({ binding: b.binding, database_name: b.db, database_id: b.id })))}`); if (next === text) fail(`d1_databases not found in ${file}`);
writeFileSync(file, next);
// Its secrets, apart from the ones of the site: only these three. CONTACT_KEYS is put by hand and stays.
if (env.DATOS_SECRETS) { if (existsSync(env.DATOS_SECRETS)) fail("its file of secrets is already there"); writeFileSync(env.DATOS_SECRETS, JSON.stringify({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: key }), { mode: 0o600 }); }
console.log(`data engine: ${BASES.map((b) => b.db).join(" and ")} bound in ${file}, with its migrations and permissions`);
