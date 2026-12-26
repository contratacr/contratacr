// Rehearsal of the night of the change (docs/infra/salida-de-supabase.md, section 9), only on this computer:
//   node scripts/cambio/ensayo.mjs [--from=supabase_db_contratacr-local] [--extra=20000] [--detail]
// The local stack is only read, once, with pg_dump. Everything else is made for this run and deleted at the end: a Postgres and a PostgREST in Docker (names
// `cambio-ensayo-*`, port 55995) and a local D1 (workerd). It takes no address, no key and no env file: it cannot reach a hosted database. It prints quantities and names of
// tables, never a row. `--extra`: rows that are added to the audit, half before the first copy and half after it, so that the speed means something.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const arg = (k, or) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? or;
const root = resolve(import.meta.dirname, "../.."), FROM = arg("from", "supabase_db_contratacr-local"), EXTRA = Number(arg("extra", 20_000));
const [DB, REST_NAME] = ["cambio-ensayo-db", "cambio-ensayo-rest"], NET = "cambio-ensayo", REST = "http://127.0.0.1:55995", SOURCE = "127.0.0.1", SECRET = "ensayo-local-".repeat(4);
if (!/^[a-zA-Z0-9_.-]+$/.test(FROM) || FROM === DB || !Number.isInteger(EXTRA)) throw new Error("--from: the container of a local Postgres; --extra: a number");
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 29, stdio: ["pipe", "pipe", "pipe"] }).trim();
const quiet = (f) => { try { return f(); } catch { return null; } }, pause = (ms) => new Promise((r) => setTimeout(r, ms));
const down = () => { for (const n of [REST_NAME, DB]) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["network", "rm", NET])); };
const until = async (f) => { for (let i = 0; i < 120; i++) { try { if (await f()) return; } catch { /* not yet */ } await pause(500); } throw new Error("did not start"); };
// Only for the database of this run.
const psql = (name, q, user = "supabase_admin") => docker(["exec", "-i", "-e", "PGPASSWORD=ensayo", name, "psql", "-X", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q);
const sql = (q) => psql(DB, q), rows = (q) => JSON.parse(sql(`select coalesce(json_agg(x),'[]') from(${q}) x`));

const times = [], secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
async function step(what, f) { const t = Date.now(), detail = await f(), ms = Date.now() - t; times.push([what, ms, detail ?? ""]); console.log(`ok  ${what} · ${secs(ms)}${detail ? ` · ${detail}` : ""}`); }
const table = (head, body) => console.log(`\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${body.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`);
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical)}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)}}` : JSON.stringify(v ?? null));

let mf;
async function run() {
  const out = await build({ stdin: { contents: "export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * from './src/lib/data-d1/areas';export {answerFromCopy} from './src/lib/data-d1/read';export * as first from './src/lib/data-d1/first';export {supabaseRpc,syncDirectoryCopy} from './src/lib/directory/d1/sync';export {syncProfessionalsCopy} from './src/lib/professionals/d1/sync';", resolveDir: root, loader: "ts" },
    bundle: true, write: false, format: "esm", platform: "node", target: "es2022", logLevel: "error" });
  const code = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`), { AREAS, AREA_NAMES, TABLES, LED } = code;

  // ── Backup and its restore ──
  let original;
  const COUNT = "select n.nspname||'.'||c.relname t,(xpath('/row/n/text()',query_to_xml(format('select count(*) n from %I.%I',n.nspname,c.relname),false,true,'')))[1]::text::bigint n from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in('public','auth') order by 1";
  down(); docker(["network", "create", NET]);
  await step("Respaldo completo y restaurarlo en otra base", async () => {
    docker(["run", "-d", "--name", DB, "--network", NET, "--memory", "3g", "-e", "POSTGRES_PASSWORD=ensayo", "public.ecr.aws/supabase/postgres:15.8.1.085"]);
    // It restarts once while it prepares itself: ready is when it says so over the network.
    await until(() => docker(["exec", "-e", "PGPASSWORD=ensayo", DB, "psql", "-U", "supabase_admin", "-h", "127.0.0.1", "-d", "postgres", "-Atc", "select 1"]) === "1"); await pause(3_000);
    sql("drop schema if exists auth,storage,graphql_public,realtime,supabase_functions cascade;do $$ declare r text;begin foreach r in array array['supabase_realtime_admin','supabase_functions_admin'] loop if to_regrole(r) is null then execute 'create role '||r;end if;end loop;end $$");
    // One moment of the original, which others may be writing in: what is counted is what is copied.
    const one = spawn("docker", ["exec", "-i", FROM, "psql", "-X", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], { stdio: ["pipe", "pipe", "inherit"] }), lines = createInterface({ input: one.stdout })[Symbol.asyncIterator](), line = async () => (await lines.next()).value;
    try {
      one.stdin.write("begin isolation level repeatable read read only;select pg_export_snapshot();\n"); const at = await line(); assert.match(at, /^[0-9A-F-]+$/);
      one.stdin.write(`select json_agg(x)::jsonb from(${COUNT}) x;\n`); original = new Map(JSON.parse(await line()).map((r) => [r.t, r.n]));
      // From one container to the other: nothing is left on the disk of this computer.
      const said = execFileSync("bash", ["-c", `docker exec ${FROM} pg_dump -U postgres -Fc --snapshot=${at} postgres | docker exec -i -e PGPASSWORD=ensayo ${DB} pg_restore -U supabase_admin -d postgres --clean --if-exists 2>&1; test "\${PIPESTATUS[0]}" = 0`], { encoding: "utf8", maxBuffer: 2 ** 26 }).split("\n").filter((x) => /error: /.test(x) && !/warning/.test(x));
      if (process.argv.includes("--detail")) said.forEach((x) => console.log(`   ${x.slice(0, 200)}`)); return `${said.length} órdenes de permisos o piezas del proveedor no aplicaron`;
    } finally { one.stdin.end("rollback;\n"); }
  });
  await step("Contar cada tabla del respaldo contra el original", async () => {
    const b = new Map(rows(COUNT).map((r) => [r.t, r.n])), off = [...original].filter(([t, n]) => b.get(t) !== n).map(([t]) => t);
    assert.deepEqual(off, [], "the restored backup is not the same"); return `${original.size} tablas, ${[...original.values()].reduce((x, y) => x + y, 0)} filas, 0 diferencias`;
  });
  await step("Aplicar el SQL que le falta a la base", async () => {
    const has = new Set(rows("select version from supabase_migrations.schema_migrations").map((r) => r.version)), dir = `${root}/supabase/migrations/`, left = readdirSync(dir).filter((f) => f.endsWith(".sql") && !has.has(f.split("_")[0]) && Number(f.split("_")[0]) >= 800).sort();
    for (const f of left) try { psql(DB, readFileSync(dir + f, "utf8"), "postgres"); } catch (e) { throw new Error(`${f}: ${String(e.stderr ?? e.message).slice(0, 300)}`); }
    sql("alter role authenticator with login password 'ensayo'"); return `${left.length} archivos${left.length ? `: ${left.map((f) => f.split("_")[0]).join(", ")}` : ""}`;
  });
  const more = (n) => { const c = rows("select column_name c from information_schema.columns where table_schema='public' and table_name='user_action_audit' and is_generated='NEVER' and is_identity='NO' and column_name<>'id' order by ordinal_position").map((r) => `"${r.c}"`).join(","); if (n) sql(`insert into public.user_action_audit(id,${c}) select gen_random_uuid(),${c} from (select * from public.user_action_audit limit 10000) a,generate_series(1,${Math.ceil(n / 10_000)}) limit ${n}`); };
  more(Math.floor(EXTRA / 2));
  // The sample of the local base may have every business hidden: published only in this copy, so that the search has something.
  if (sql("select count(*) from public.dir_places where status='published'") === "0") sql("set session_replication_role=replica;update public.dir_places set status='published' where status='hidden'");

  const part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url"), head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 7_200 })}`, key = `${head}.${createHmac("sha256", SECRET).update(head).digest("base64url")}`;
  docker(["run", "-d", "--name", REST_NAME, "--network", NET, "-p", "127.0.0.1:55995:3000", "-e", `PGRST_DB_URI=postgres://authenticator:ensayo@${DB}:5432/postgres`, "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon", "-e", `PGRST_JWT_SECRET=${SECRET}`, "public.ecr.aws/supabase/postgrest:v16.5"]);
  // The application's own caller; the path of the API is the one of PostgREST by itself.
  let calls = 0, cut = false; const doFetch = (url, o) => { calls++; if (cut) throw new Error("Supabase does not answer"); return fetch(String(url).replace("/rest/v1", ""), o); };
  const rpc = code.supabaseRpc({ NEXT_PUBLIC_SUPABASE_URL: REST, SUPABASE_SERVICE_ROLE_KEY: key }, doFetch);
  await until(async () => (await fetch(`${REST}/provincias?limit=1`, { headers: { authorization: `Bearer ${key}` } })).ok);

  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "x", modules: true, script: "export default{fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: { DATOS: "ensayo-datos", DIRECTORIO: "ensayo-directorio" } }] }));
  const db = await mf.getD1Database("DATOS"), dir = await mf.getD1Database("DIRECTORIO"), ask = async (q, ...v) => (await db.prepare(q).bind(...v).all()).results;
  await step("Crear las tablas en D1", async () => {
    let n = 0; for (const [d, name] of [[db, "datos"], [dir, "directorio"]]) for (const f of readdirSync(`${root}/cloudflare/d1/${name}/migrations`).sort()) { n++; try { await d.batch(statements(readFileSync(`${root}/cloudflare/d1/${name}/migrations/${f}`, "utf8")).map((x) => d.prepare(x))); } catch (e) { throw new Error(`${name}/${f}: ${e.message}`); } } return `${n} archivos`;
  });

  // ── Days before: the first copy, with the site open ──
  // The areas that another one needs go before it; the sessions, last.
  const order = [], put = (a) => { if (order.includes(a)) return; (AREAS[a].needs ?? []).forEach(put); order.push(a); }; AREA_NAMES.filter((a) => a !== "sesiones").forEach(put); if (AREAS.sesiones) put("sesiones");
  // Each run is a minute after the one before, as in the cron.
  let minute = 0; const again = (f) => async () => { for (let i = 0; i < 60; i++) { const from = Date.now() + ++minute * 60_000, t = Date.now(), r = await f(() => from + Date.now() - t); if (r.reason) throw new Error(r.reason); if (r.complete && i) return; } throw new Error("it does not finish"); };
  const copyArea = (a) => again((clock) => code.syncArea(db, rpc, a, SOURCE, clock)), copyOthers = [["directorio", again((clock) => code.syncDirectoryCopy(dir, rpc, SOURCE, clock))], ["profesionales", again((clock) => code.syncProfessionalsCopy(dir, rpc, SOURCE, clock))]];
  const load = new Map();
  await step("Días antes: primera copia, con el sitio abierto", async () => {
    calls = 0; for (const [a, f] of [...copyOthers, ...order.map((a) => [a, copyArea(a)])]) { const t = Date.now(), before = calls; await f().catch((e) => { throw new Error(`${a}: ${e.message}`); }); load.set(a, [Date.now() - t, calls - before]); }
    return `${load.size} áreas, ${calls} llamadas; auditoría, ${Math.round(Number(sql("select count(*) from public.user_action_audit")) / (load.get("auditoria")[0] / 1000))} filas por segundo`;
  });
  // What people do between that copy and the night.
  more(Math.ceil(EXTRA / 2)); sql("update public.notifications set read=not read;update public.projects set updated_at=now() where id in(select id from public.projects order by id limit 20);update public.dir_places set status='hidden' where id in(select id from public.dir_places where status='published' order by id limit 5)");

  // ── The night ──
  await step("Mantenimiento: nada pendiente en las colas de D1", async () => { const [{ n }] = await ask("select count(*) n from pending_writes"); assert.equal(n, 0); return "0 en cola"; });
  await step("Última copia: solo lo que cambió", async () => { calls = 0; for (const [, f] of copyOthers) await f(); for (const a of order) await copyArea(a)(); return `${calls} llamadas`; });

  const report = new Map();
  /** Every row, by its content; and the quantities and sums of each side, each one counted by its own database. */
  async function compare(area) {
    const r = { filas: 0, sums: 0, wrong: 0, tables: 0 };
    for (const t of AREAS[area].tables) {
      r.tables++; const seen = new Set();
      for (let after = null; ;) {
        const page = await rpc("area_sync_list", { p_table: t, p_after: after, p_limit: 1000 }), keys = page.rows.map((x) => x[0]); r.filas += keys.length;
        for (let i = 0; i < keys.length; i += 50) {
          const some = keys.slice(i, i + 50), from = new Map((await rpc("area_sync_rows", { p_table: t, p_keys: some })).rows.map((x) => [x.k, canonical(x.r)])), to = new Map((await ask(`select * from ${t} where _k in(select value from json_each(?1))`, JSON.stringify(some))).map((x) => [x._k, canonical(code.decodeRow(t, x))]));
          for (const k of some) { seen.add(k); if (!from.has(k) || from.get(k) !== to.get(k)) r.wrong++; }
        }
        if (!(after = page.next)) break;
      }
      const [{ n }] = await ask(`select count(*) n from ${t}`); if (n !== seen.size) r.wrong += Math.abs(n - seen.size);
      // Only where all the rows are copied: some tables keep others that do not go to D1, and some copies are not a table.
      const nums = Object.entries(TABLES[t]).filter(([, k]) => k === "num" || k === "bool"); if (!nums.length || !seen.size || !columns.has(t) || Number(sql(`select count(*) from public.${t}`)) !== seen.size) continue;
      const here = rows(`select ${nums.map(([c, k]) => `coalesce(sum("${c}"${k === "bool" ? "::int" : ""}),0)::float8 "${c}"`)} from public.${t}`)[0], [there] = await ask(`select ${nums.map(([c]) => `coalesce(sum("${c}"),0) "${c}"`)} from ${t}`);
      for (const [c] of nums) { r.sums++; if (Math.abs(here[c] - there[c]) > 1e-6 * Math.max(1, Math.abs(here[c]))) r.wrong++; }
    }
    report.set(area, r); return r.wrong;
  }
  const columns = new Map(rows("select table_name t,json_agg(column_name) c from information_schema.columns where table_schema='public' group by 1").map((r) => [r.t, r.c]));
  const all = async () => { const wrong = []; for (const a of order) if (await compare(a)) wrong.push(a); return wrong; }, total = (k) => [...report.values()].reduce((n, r) => n + r[k], 0);
  await step("Comparar cada tabla: filas, contenido y sumas", async () => {
    assert.deepEqual(await all(), []);
    const places = Number(sql("select count(*) from public.dir_places where status='published'")), d = await dir.prepare("select count(*) n from place").first("n"), p = await dir.prepare("select count(*) n from pro").first("n"); assert.equal(d, places);
    return `${total("tables")} tablas, ${total("filas")} filas, ${total("sums")} sumas, 0 diferencias; buscador: ${d} negocios de ${places} publicados y ${p} perfiles`;
  });
  await step("Un error puesto a propósito: se encuentra y se corrige", async () => {
    const [{ _k }] = await ask("select _k from user_action_audit limit 1"); await db.prepare("update user_action_audit set action='otra cosa',_h='' where _k=?1").bind(_k).run(); assert.equal(await compare("auditoria"), 1);
    await db.prepare("update copy_state set v='0' where area='auditoria' and k='complete'").run(); await copyArea("auditoria")(); assert.equal(await compare("auditoria"), 0); return "1 fila";
  });

  // ── Switching on, in order ──
  const env = {}, options = () => ({ source: SOURCE, maxAgeMs: 10 * 60_000 }), limits = [];
  await step("Encender la lectura, área por área", async () => {
    await db.prepare("update copy_state set v=?1 where k='fresh_at'").bind(String(Date.now())).run();
    for (const a of order) {
      env[AREAS[a].sync] = env[AREAS[a].read] = "1"; assert.ok((AREAS[a].needs ?? []).every((x) => env[AREAS[x].sync] === "1"), `${a} goes before what it needs`); await db.prepare("update copy_state set v='all' where area=?1 and k='scope'").bind(a).run();
      const t = AREAS[a].tables[0], r = await code.answerFromCopy(db, a, t, [["select", [Object.keys(TABLES[t])[0]]], ["limit", [1]]], options()).catch((e) => e);
      if (r === null) throw new Error(`${a} does not answer`); if (r instanceof Error) limits.push(`${a} (${r.message})`);
    }
    return `${order.length} áreas contestan${limits.length ? `; con otra consulta: ${limits.join(", ")}` : ""}`;
  });
  const LEDS = order.filter((a) => LED[a]);
  await step("Encender que D1 guarde primero", async () => {
    for (const a of LEDS) for (const k of [AREAS[a].write, ...(AREAS[a].also ?? [])]) env[k] = "1"; await code.first.drainFirst(db, rpc, SOURCE, env);
    const lead = (await ask("select area from copy_state where k='leads' and v='1'")).map((r) => r.area); assert.deepEqual(LEDS.filter((a) => !lead.includes(a)), []); return LEDS.join(", ");
  });

  // ── Something is written, Supabase fails, and everything goes back ──
  const people = rows("select p.id,(select f.id from public.professionals f where f.profile_id<>p.id and not exists(select 1 from public.saved_professionals s where s.client_id=p.id and s.professional_id=f.id) order by f.id limit 1) pro from public.profiles p where p.is_disabled is not true order by p.id limit 25").filter((r) => r.pro);
  const saved = () => Number(sql(`select count(*) from public.saved_professionals where (client_id,professional_id) in(${people.map((r) => `('${r.id}','${r.pro}')`)})`)), waiting = async () => (await ask("select count(*) n from pending_writes"))[0].n;
  await step("Escribir con Supabase caído", async () => {
    assert.ok(people.length); cut = true; for (const r of people) assert.ok(await code.first.saveInD1(db, "favoritos", SOURCE, r.id, { table: "saved_professional_rows", put: [{ professional_id: r.pro }] })); const { error } = console; console.error = () => {}; await code.first.deliver(db, () => rpc, "favoritos").catch(() => {}); console.error = error;
    assert.equal(await waiting(), people.length); assert.equal(saved(), 0); return `${people.length} guardadas en D1 y en cola`;
  });
  await step("Regresar: vaciar las colas y devolver el mando a Supabase", async () => {
    cut = false; for (const a of LEDS) env[AREAS[a].write] = "0"; await db.prepare("update pending_writes set lease=0,next_at=0").run(); for (let i = 0; i < 5 && (!i || await waiting()); i++) await code.first.drainFirst(db, rpc, SOURCE, env); await code.first.drainFirst(db, rpc, SOURCE, env);
    assert.equal(await waiting(), 0); assert.equal((await ask("select count(*) n from copy_state where k='leads' and v='1'"))[0].n, 0); assert.equal(saved(), people.length); return `${people.length} llegaron a Supabase, 0 en cola`;
  });
  await step("Regresar: apagar la lectura sin desplegar", async () => {
    await db.prepare("update copy_state set v='apagada' where k='schema'").run(); for (const a of ["resenas", "empleos", "favoritos"]) assert.equal(await code.answerFromCopy(db, a, AREAS[a].tables[0], [["select", [Object.keys(TABLES[AREAS[a].tables[0]])[0]]], ["limit", [1]]], options()), null, a); await db.prepare("update copy_state set v='1' where k='schema'").run(); return "contesta Supabase";
  });
  await step("Después de regresar, los dos lados siguen iguales", async () => { for (const a of order) await copyArea(a)(); assert.deepEqual(await all(), []); return `${total("filas")} filas, 0 diferencias`; });

  // ── What is missing ──
  const covered = new Map(), views = new Map(rows("select view_name v,json_agg(distinct table_name) t from information_schema.view_table_usage where view_schema='public' and table_schema='public' group by 1").map((r) => [r.v, r.t]));
  for (const t of new Set(order.flatMap((a) => AREAS[a].tables))) for (const base of views.get(t) ?? [t]) { if (!covered.has(base)) covered.set(base, new Set()); if (!views.has(t)) Object.keys(TABLES[t]).forEach((c) => covered.get(base).add(c)); }
  const size = new Map(rows(COUNT).map((r) => [r.t.replace(/^public\./, ""), r.n]));
  const group = (t) => (/^auth\./.test(t) || /^(profiles|professionals$|professional_|user_|privacy_|account_|consent|terms_|employer_)/.test(t) && t !== "user_action_audit" ? "Cuentas y perfiles" : /^(pro_|provider_|bookings|availability|prof_|instagram_|beneficiary|blocked)/.test(t) ? "Pro" : /^dir_/.test(t) ? "Directorio" : /^price_/.test(t) ? "Precios" : /^(email|notification|push|campaign|growth)/.test(t) ? "Avisos y correo" : /^(admin_|moderation|user_action|reports)/.test(t) ? "Panel y moderación" : /^(support|quotes?$|direct_)/.test(t) ? "Mensajes, soporte y cotizaciones" : "Otras");
  const by = {}; for (const t of size.keys()) { if (/^(area_sync|area_|prof_sync|dir_sync|dir_d1|notice_site|cron_)/.test(t)) continue; const x = (by[group(t)] ??= { whole: 0, part: [], none: [] }), c = covered.get(t); if (!c) x.none.push(t); else if (columns.get(t)?.every((y) => c.has(y))) x.whole++; else x.part.push(t); }
  table(["Área", "Primera copia", "Llamadas", "Tablas", "Filas", "Quién guarda primero"], [...copyOthers.map(([a]) => [a, secs(load.get(a)[0]), load.get(a)[1], "—", "—", "Supabase"]), ...order.map((a) => [a, secs(load.get(a)[0]), load.get(a)[1], report.get(a).tables, report.get(a).filas, LED[a] ? "D1, en parte" : "Supabase"])]);
  console.log(`Áreas que solo se leen de D1: ${2 + order.length - LEDS.length} de ${2 + order.length}. En las otras ${LEDS.length}, D1 guarda primero una parte. En ninguna D1 manda sola: todo termina en Supabase.`);
  table(["Tablas de Supabase", "Completas en D1", "En parte", "Sin copia", "De ellas, con filas"], Object.entries(by).map(([g, x]) => [g, x.whole, x.part.length, x.none.length, x.none.filter((t) => size.get(t)).length]));
  if (process.argv.includes("--detail")) for (const [g, x] of Object.entries(by)) if (g !== "Pro") console.log(`${g}\n  en parte: ${x.part.join(" ")}\n  sin copia, con filas: ${x.none.filter((t) => size.get(t)).join(" ")}\n  sin copia, vacías: ${x.none.filter((t) => !size.get(t)).join(" ")}`);
  table(["Paso", "Tiempo", "Resultado"], times.map(([a, ms, d]) => [a, secs(ms), d]));
}
/** The statements of a file of D1: a trigger has some of its own inside. */
function statements(text) {
  const list = []; let one = "";
  for (const whole of text.split("\n")) { if (/^\s*--/.test(whole)) continue; const line = whole.replace(/([\s,;(])--.*$/, "$1"); one += `${line}\n`; if (/;\s*$/.test(line) && (!/^\s*create\s+trigger/i.test(one) || /\bend\s*;\s*$/i.test(one))) { list.push(one.trim()); one = ""; } }
  return [...list, one.trim()].filter((x) => /[^;\s]/.test(x));
}
process.on("SIGINT", () => { down(); process.exit(130); });
try { await run(); console.log("Ensayo completo."); } catch (e) { console.error("FALLA", String(e.stack ?? e).slice(0, 1500), String(e.stderr ?? "").slice(0, 800)); process.exitCode = 1; } finally { await mf?.dispose(); down(); }
