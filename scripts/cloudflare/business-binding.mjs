// "Administrar mi negocio" in Durable Objects (docs/infra/negocio-en-objetos.md), in the runner's copy of a wrangler file just before its deploy: the NEGOCIO binding and
// PRO_NEGOCIO_DO.   node scripts/cloudflare/business-binding.mjs wrangler.jsonc
// With `pase` the binding is there and the switch stays off: only the transfer of a business reaches the objects.
// PRO_NEGOCIO_DO is a variable of the GitHub Environment, or it goes in D1_SWITCHES, which only takes 0 and 1: PRO_NEGOCIO_DO=1, or PRO_NEGOCIO_PASE=1 for `pase`. Its own variable wins.
// With `1` each business is where its own mark says (cloudflare/d1/datos/migrations/0075_pro_place.sql, which has to be there first: without it Mi negocio says "try again").
// `todos` (all of them in their objects, without a mark) is of the tests: with one business still in Supabase it would be seen empty, so it stops the deploy.
// Off (any other value) it changes nothing. On, without NEGOCIO_WORKER (set by the workflow only after the objects' own Worker is deployed) it stops the deploy:
// a site without the switch would read the rows that stayed behind.
// Before any Worker goes out, with the switch in anything but 1, `--nobody-away` asks the marks: with one business in its object, or on its way, it stops the deploy, because the
// site would show what it left behind in Supabase and write there. It asks only where the objects' Worker exists: without it nobody could have gone.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

//   node scripts/cloudflare/business-binding.mjs wrangler.negocio.jsonc   the objects' own Worker, before its deploy.
//   node scripts/cloudflare/business-binding.mjs --nobody-away            before the first deploy.
const file = process.argv[2], worker = process.env.NEGOCIO_WORKER, together = (process.env.D1_SWITCHES ?? "").split(/\s+/);
const fail = (why) => { console.error(`business: ${why}`); process.exit(1); };
if (!file) fail("no file");
if (file === "--nobody-away") nobodyAway();
const text = readFileSync(file, "utf8");
// Its own Worker: the private D1, where it writes the index of where each person has something (0074_pro_index.sql). Without a database it keeps it for later.
if (/(^|\/)wrangler\.negocio\.jsonc$/.test(file)) {
  const id = process.env.DATA_D1_DATABASE_ID;
  if (!id) { console.log("business: without its index, no database"); process.exit(0); }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || id.startsWith("00000000-") || text.includes('"DATOS_D1"')) fail("invalid database, or already bound");
  const name = process.env.EFFECTIVE_TARGET_ENVIRONMENT === "production" ? "contratacr-datos" : "contratacr-datos-test";
  const next = text.replace(/"durable_objects":/, (m) => `"d1_databases": [${JSON.stringify({ binding: "DATOS_D1", database_name: name, database_id: id })}],\n  ${m}`);
  if (!next.includes('"DATOS_D1"')) fail(`block not found in ${file}`);
  writeFileSync(file, next); console.log(`business: its index in ${name}`); process.exit(0);
}
const value = said();
if (value === "todos") fail("PRO_NEGOCIO_DO=todos is only for the tests: each business goes by its mark, with 1");
if (value !== "1" && value !== "pase") { console.log("business: Supabase only (Durable Object off)"); process.exit(0); }
if (!/^contratacr-negocio(-preview)?$/.test(worker ?? "")) fail("the switch is on and its Worker was not deployed");
if (text.includes('"NEGOCIO"')) fail(`already bound in ${file}`);
const binding = JSON.stringify({ name: "NEGOCIO", class_name: "Negocio", script_name: worker });
// Another object may have added the block before.
const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
const bound = existing.test(text) ? text.replace(existing, (m) => `${m}${binding},`) : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
const next = bound.replace(/"vars":\s*\{/, (m) => `${m}\n    "PRO_NEGOCIO_DO": "${value}",`);
if (!next.includes('"NEGOCIO"') || !next.includes('"PRO_NEGOCIO_DO"')) fail(`vars block not found in ${file}`);
writeFileSync(file, next);
console.log(`business: ${worker} bound in ${file}`);

/** What the environment says: "1", "pase", or anything else, which is off. */
function said() {
  const own = process.env.PRO_NEGOCIO_DO, on = together.includes("PRO_NEGOCIO_DO=1"), transfer = together.includes("PRO_NEGOCIO_PASE=1");
  // Both at the same time say two different things of where the business is read: nobody guesses.
  if (!own && on && transfer) fail("PRO_NEGOCIO_DO=1 and PRO_NEGOCIO_PASE=1 in D1_SWITCHES: leave one");
  return own || (on ? "1" : transfer ? "pase" : "");
}
function nobodyAway() {
  const value = said(), live = process.env.EFFECTIVE_TARGET_ENVIRONMENT === "production";
  if (value === "1") { console.log("business: on, each one where its mark says"); process.exit(0); }
  const ask = (args, fine) => {
    for (let time = 1; ; time++) {
      const r = spawnSync("npx", ["wrangler", ...args], { encoding: "utf8" }), all = `${r.stdout ?? ""}${r.stderr ?? ""}`;
      if (r.status === 0) return r.stdout; if (fine.test(all)) return null;
      if (time === 3) fail(`with the switch off, it is not known whether a business is in its object (wrangler ${args[0]} ${args[1]}): ${all.trim().slice(-300)}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.REINTENTO_ESPERA ?? 10) * 1000 * time);
    }
  };
  const nobody = (why) => { console.log(`business: nobody away (${why})`); process.exit(0); };
  if (ask(["versions", "list", "--name", live ? "contratacr-negocio" : "contratacr-negocio-preview", "--json"], /code: 10007|Worker does not exist/i) === null) nobody("the objects are not there");
  // A trip to the object that was lost (STALLED_MS, src/lib/pro/core/place-today.ts) is a business that never left.
  const out = ask(["d1", "execute", live ? "contratacr-datos" : "contratacr-datos-test", "--remote", "-c", "cloudflare/d1/datos/wrangler.jsonc", "--json", "--command",
    `select count(*) as n from pro_place where place <> 'to_object' or since > ${Date.now() - 5 * 60_000}`], /no such table: pro_place/);
  if (out === null) nobody("without their marks");
  let n; try { n = JSON.parse(out)[0].results[0].n; } catch { /* below */ }
  if (!Number.isInteger(n)) fail("the marks of the businesses were not understood");
  if (n > 0) fail(`PRO_NEGOCIO_DO is not 1 and ${n} business(es) are in their objects: the site would show their old rows. Bring them back first (docs/infra/negocio-en-objetos.md, section 8), or leave it in 1`);
  nobody("no marks");
}
