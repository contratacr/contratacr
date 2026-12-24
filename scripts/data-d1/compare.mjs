// Compares every row of the copies in D1 with Supabase: quantity and content of each column (docs/infra/areas-d1.md). It only
// reads, and prints quantities, never a row: these tables carry e-mail addresses and the audit.
//
//   node scripts/data-d1/compare.mjs --bench
//       rehearsal: an in-memory Postgres (PGlite) with migration 808 and made-up rows, the real sync, and a local D1 (workerd)
//   node scripts/data-d1/compare.mjs --project=<ref> --areas=catalogo,eventos [--production]
//       the copy of a hosted environment. Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CLOUDFLARE_API_TOKEN.
//       What differs is read again after 70 seconds: a change of the last minute is not an error.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

const PRODUCTION = "kskueodxaksxvjrysouw", PAGE = 200, root = fileURLToPath(new URL("../../", import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, "").split("="); return [k, v.length ? v.join("=") : true]; }));
const out = await build({ stdin: { contents: "export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/read';export * from './src/lib/data-d1/tables';export {supabaseRpc,sourceHost} from './src/lib/directory/d1/sync';", resolveDir: root, loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", target: "es2022" });
const code = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical)}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)}}` : JSON.stringify(v ?? null));
const quoted = (s) => `'${s.replaceAll("'", "''")}'`;

/** `query`: a select on D1, its rows. */
async function compareTable(rpc, query, table) {
  const report = { table, source: 0, copy: 0, same: 0, missing: 0, different: 0, extra: 0 }, wrong = [], seen = new Set();
  const read = async (keys) => {
    const rows = new Map((await rpc("area_sync_rows", { p_table: table, p_keys: keys })).rows.map((x) => [x.k, canonical(x.r)]));
    const copy = new Map((await query(`select * from ${table} where _k in(${keys.map(quoted)})`)).map((r) => [r._k, canonical(code.decodeRow(table, r))]));
    return keys.map((k) => [k, rows.get(k), copy.get(k)]);
  };
  for (let after = null; ;) {
    const page = await rpc("area_sync_list", { p_table: table, p_after: after, p_limit: PAGE }), keys = page.rows.map((r) => r[0]);
    report.source += keys.length; keys.forEach((k) => seen.add(k));
    if (keys.length) for (const [k, a, b] of await read(keys)) { if (a === b) report.same++; else wrong.push(k); }
    if (!(after = page.next)) break;
  }
  for (let last = ""; ;) {
    const keys = (await query(`select _k from ${table} where _k>${quoted(last)} order by _k limit 5000`)).map((r) => r._k);
    report.copy += keys.length; wrong.push(...keys.filter((k) => !seen.has(k)));
    if (keys.length < 5000) break;
    last = keys.at(-1);
  }
  if (wrong.length && !args.bench) { console.log(`${table}: ${wrong.length} rows are read again in 70 seconds`); await new Promise((r) => setTimeout(r, 70_000)); }
  for (let i = 0; i < wrong.length; i += PAGE) for (const [, a, b] of await read(wrong.slice(i, i + PAGE))) { if (a === b) report.same++; else report[a === undefined ? "extra" : b === undefined ? "missing" : "different"]++; }
  return report;
}

async function hosted() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", ref = /^https:\/\/([a-z]{20})\.supabase\.co\/?$/.exec(url)?.[1];
  if (!ref || ref !== args.project) throw new Error("--project must be the project of NEXT_PUBLIC_SUPABASE_URL");
  if ((ref === PRODUCTION) !== (args.production === true)) throw new Error("--production is for the production project, and only for it");
  const areas = String(args.areas ?? "").split(",").filter(Boolean);
  if (!areas.length || areas.some((a) => !Object.hasOwn(code.AREAS, a))) throw new Error(`--areas: ${code.AREA_NAMES.join(", ")}`);
  const run = promisify(execFile), name = ref === PRODUCTION ? "contratacr-datos" : "contratacr-datos-test";
  const query = async (sql) => {
    // The message of a failed command repeats its query, and the query the keys: never shown.
    const { stdout } = await run("npx", ["wrangler", "d1", "execute", name, "--remote", "--json", "-c", "cloudflare/d1/datos/wrangler.jsonc", "--command", sql], { cwd: root, maxBuffer: 1 << 28 }).catch(() => { throw new Error("D1 did not answer"); });
    return JSON.parse(stdout)[0].results;
  };
  return { areas, query, rpc: code.supabaseRpc(process.env), close: async () => {} };
}

async function bench() {
  const { PGlite } = await import("@electric-sql/pglite"), { getPlatformProxy } = await import("wrangler");
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec("set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;");
  // The columns come from tables.ts (that they are the real ones is tests/direct-chat/areas-d1.test.mjs).
  const time = (c) => /_at$|_en$/.test(c) && c !== "name_en" && c !== "label_en";
  for (const [table, spec] of Object.entries(code.TABLES)) {
    const key = (await readKeys()).get(table);
    await pg.exec(`create table ${table}(${Object.entries(spec).map(([c, k]) => `${c} ${time(c) ? "timestamptz" : kinds[k]}`)},primary key(${key}))`);
    const n = table === "user_action_audit" ? 3000 : table === "client_errors" ? 1200 : 450;
    const value = (c, k) => key.includes(c) ? (k === "id" ? "gen_random_uuid()" : `'clave ''"ñ'||i`) : time(c) ? "case when i%7=0 then null else now()-i*interval '61.123457 seconds' end"
      : { id: "case when i%3=0 then null else gen_random_uuid() end", text: "case i%5 when 0 then null when 1 then '' when 2 then E'línea\\n\"dos\" \\\\ 🙂 '||i else repeat('texto ',i%40)||i end", num: "i", bool: "case i%3 when 0 then null else i%3=1 end", json: "case i%5 when 0 then null when 1 then 'null'::jsonb when 2 then '\"solo texto\"'::jsonb when 3 then '[1,2.50,{\"a\":null}]'::jsonb else jsonb_build_object('t',repeat('relleno ',i%600),'n',12345678.125,'b',true) end" }[k];
    await pg.exec(`insert into ${table} select ${Object.entries(spec).map(([c, k]) => value(c, k))} from generate_series(1,${n}) i`);
  }
  await pg.exec(readFileSync(root + "docs/infra/por-aplicar/808_area_copies.sql", "utf8"));
  // No env files, no remote bindings: local only.
  const proxy = await getPlatformProxy({ configPath: root + "cloudflare/d1/datos/wrangler.jsonc", envFiles: [], remoteBindings: false, persist: false }), db = proxy.env.DATOS_D1_TEST;
  await db.batch(readFileSync(root + "cloudflare/d1/datos/migrations/0001_areas.sql", "utf8").replace(/--.*$/gm, "").split(/;\s*\n/).map((x) => x.trim()).filter(Boolean).map((s) => db.prepare(s)));
  let calls = 0, bytes = 0;
  const rpc = async (name, a) => { const k = Object.keys(a), r = (await pg.query(`select public.${name}(${k.map((x, i) => `${x}=>$${i + 1}`)})::text j`, k.map((x) => a[x]))).rows[0].j; calls++; bytes += r.length; return JSON.parse(r); };
  const fill = async (area, offset = 0) => { for (let i = 0; i < 20; i++) { const from = Date.now() + (offset + i) * 60_000, t = Date.now(), r = await code.syncArea(db, rpc, area, "bench", () => from + Date.now() - t); if (r.reason) throw new Error(r.reason); if (r.complete) return i + 1; } throw new Error("the copy did not complete"); };
  for (const area of code.AREA_NAMES) { calls = bytes = 0; const minutes = await fill(area); console.log(`${area}: first load in ${minutes} runs, ${calls} calls, ${(bytes / 1e6).toFixed(2)} MB`); }
  // Changes of every kind, then a minute: what an idle minute and these changes cost.
  for (const [table, spec] of Object.entries(code.TABLES)) { const key = (await readKeys()).get(table), c = Object.keys(spec).find((x) => spec[x] === "text" && !key.includes(x)); if (c) await pg.exec(`update ${table} set ${c}='cambio' where ctid in(select ctid from ${table} limit 130)`); await pg.exec(`delete from ${table} where ctid in(select ctid from ${table} order by ctid desc limit 70)`); }
  for (const area of code.AREA_NAMES) { calls = bytes = 0; await fill(area, 30); const changed = [calls, bytes]; calls = bytes = 0; await fill(area, 31); console.log(`${area}: changes ${changed[0]} calls, ${(changed[1] / 1e3).toFixed(0)} KB; idle minute ${calls} call, ${bytes} bytes`); }
  const query = async (sql) => (await db.prepare(sql).all()).results;
  // Every kind of read, on the real engine (the answers are compared in tests/direct-chat/areas-d1.test.mjs).
  for (const [area, table, calls] of [["catalogo", "category_suggestions", [["select", ["*"]], ["eq", ["approved", true]], ["order", ["created_at", { ascending: false }]], ["order", ["id"]], ["range", [0, 9]]]],
    ["catalogo", "category_groups", [["select", ["id"]], ["is", ["is_hidden", null]], ["not", ["created_at", "is", null]], ["order", ["sort_order"]], ["limit", [5]]]], ["eventos", "client_errors", [["select", ["id", { count: "exact", head: true }]], ["gte", ["created_at", new Date(0).toISOString()]]]],
    ["correo", "email_bajas", [["select", ["correo"]], ["ilike", ["correo", "CLAVE"]]]], ["correo", "email_bajas", [["select", ["correo"]], ["ilike", ["correo", "a_b@correo.test"]]]], ["auditoria", "user_action_audit", [["select", ["id, before_data"]], ["in", ["action", ["cambio"]]], ["order", ["created_at", { ascending: false }]], ["order", ["id"]], ["range", [0, 499]]]]]) {
    const r = await code.answerFromCopy(db, area, table, calls, { source: "bench", maxAgeMs: 1e9 });
    if (!r || r.error) throw new Error(`read ${table}`);
  }
  if (args.spoil) await db.prepare("update insurers set label='alterada' where _k=(select min(_k) from insurers)").run();
  return { areas: code.AREA_NAMES, query, rpc, db, close: async () => { await proxy.dispose(); await pg.close(); } };
}
/** The primary keys, as migration 808 lists them. */
async function readKeys() { return new Map([...readFileSync(root + "docs/infra/por-aplicar/808_area_copies.sql", "utf8").matchAll(/\('(\w+)','\w+','\{([\w,]+)\}'/g)].map((m) => [m[1], m[2].split(",")])); }

const side = await (args.bench ? bench() : hosted());
let bad = 0;
try {
  for (const area of side.areas) for (const table of code.AREAS[area].tables) {
    const r = await compareTable(side.rpc, side.query, table); bad += r.missing + r.different + r.extra;
    console.log(`${area} · ${table}: ${r.source} in Supabase, ${r.copy} in D1; same ${r.same}, missing ${r.missing}, different ${r.different}, extra ${r.extra}`);
  }
} finally { await side.close(); }
console.log(bad ? `${bad} differences` : "0 differences");
process.exitCode = bad ? 1 : 0;
