// Rehearsal of the night of the change (docs/infra/salida-de-supabase.md, section 9), only on this computer:
//   node scripts/cambio/ensayo.mjs [--from=supabase_db_contratacr-local] [--extra=20000] [--applied=936,…] [--detail] [--break=copia|buscador|cuentas|archivos]
// It stops by itself at the first thing that is not as it must be, and says in which step. `--break`: something wrong on purpose, to see it stop.
// The local stack is only read, once, with pg_dump. Its files are copied once, without writing in them. Everything else is made for this run and deleted at the end: a Postgres, a PostgREST and a
// storage in Docker (names `cambio-ensayo-*`, ports 55994 to 55996) and a local D1 and R2 (workerd). It takes no address, no key and no env file: it cannot reach a hosted database. It prints quantities and names of
// tables, never a row. `--applied`: SQL that somebody ran by hand in the local stack, which has it without noting it. `--extra`: rows that are added to the events, half before the first copy and half after it, so that the speed means something.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

const arg = (k, or) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? or;
const root = resolve(import.meta.dirname, "../.."), FROM = arg("from", "supabase_db_contratacr-local"), EXTRA = Number(arg("extra", 20_000));
const [DB, REST_NAME, FILES] = ["cambio-ensayo-db", "cambio-ensayo-rest", "cambio-ensayo-files"], NET = "cambio-ensayo", REST = "http://127.0.0.1:55995", SOURCE = "127.0.0.1", SECRET = "ensayo-local-".repeat(4);
if (!/^[a-zA-Z0-9_.-]+$/.test(FROM) || FROM === DB || !Number.isInteger(EXTRA)) throw new Error("--from: the container of a local Postgres; --extra: a number");
refuse();
const BREAK = arg("break", ""); if (!["", "copia", "buscador", "cuentas", "archivos"].includes(BREAK)) throw new Error("--break: copia, buscador, cuentas or archivos");
// After refusing: the step of CI that checks it has no packages.
const { build } = await import("esbuild"), { Miniflare, convertV4MiniflareOptions } = await import("miniflare"), { tableComparer } = await import("../data-d1/_tabla.mjs");
const { compareDirectory, compareProfessionals, readAsEveryone, writeByArea } = await import("./_pruebas.mjs"), { breakable, openFiles } = await import("./_archivos.mjs"), { openSite } = await import("./_sitio.mjs");
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 29, stdio: ["pipe", "pipe", "pipe"] }).trim();
const quiet = (f) => { try { return f(); } catch { return null; } }, pause = (ms) => new Promise((r) => setTimeout(r, ms));
const down = () => { for (const n of [FILES, REST_NAME, DB]) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["volume", "rm", FILES])); quiet(() => docker(["network", "rm", NET])); };
const until = async (f) => { for (let i = 0; i < 120; i++) { try { if (await f()) return; } catch { /* not yet */ } await pause(500); } throw new Error("did not start"); };
// Only for the database of this run.
const psql = (name, q, user = "supabase_admin") => docker(["exec", "-i", "-e", "PGPASSWORD=ensayo", name, "psql", "-X", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q);
const sql = (q) => psql(DB, q), rows = (q) => JSON.parse(sql(`select coalesce(json_agg(x),'[]') from(${q}) x`));

const times = [], secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
// `hand`: what somebody does that night in that step, besides starting it.
let at = "Preparar"; async function step(what, f, hand = "") { at = what; const t = Date.now(), detail = await f(), ms = Date.now() - t; times.push([what, ms, detail ?? "", hand]); console.log(`ok  ${what} · ${secs(ms)}${detail ? ` · ${detail}` : ""}`); }
const table = (head, body) => console.log(`\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${body.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`);

let mf; const closing = [];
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
    const has = new Set([...rows("select version from supabase_migrations.schema_migrations").map((r) => r.version), ...arg("applied", "").split(",")]), dir = `${root}/supabase/migrations/`, left = readdirSync(dir).filter((f) => f.endsWith(".sql") && !has.has(f.split("_")[0]) && Number(f.split("_")[0]) >= 800).sort();
    for (const f of left) try { psql(DB, readFileSync(dir + f, "utf8"), "postgres"); } catch (e) { throw new Error(`${f}: ${String(e.stderr ?? e.message).slice(0, 300)}`); }
    sql("alter role authenticator with login password 'ensayo'"); return `${left.length} archivos${left.length ? `: ${left.map((f) => f.split("_")[0]).join(", ")}` : ""}`;
  });
  const more = (n) => { if (n) sql(`insert into public.interaction_events(id,event_type,source,visitor_hash,created_at) select gen_random_uuid(),'profile_view','profile',md5(i::text)||md5(i::text),now()-i*interval '1 second' from generate_series(1,${n}) i`); };
  more(Math.floor(EXTRA / 2));
  // The sample of the local base may have every business hidden: published only in this copy, so that the search has something.
  if (sql("select count(*) from public.dir_places where status='published'") === "0") sql("set session_replication_role=replica;update public.dir_places set status='published' where status='hidden'");
  // And what the short tests need, one of each for a client and a professional: a business that they manage, with a review to answer, and a quote to answer.
  sql(`set session_replication_role=replica;
   with who as(select distinct on(p.role) p.id,row_number() over(order by p.role) n from public.profiles p where p.role in('client','professional') and p.is_disabled is not true order by p.role,p.id),
    place as(select d.id,row_number() over(order by (select count(*) from public.dir_reviews r where r.place_id=d.id and r.moderation_status='published' and r.owner_reply is null) desc,d.id) n from public.dir_places d where d.status='published' and not exists(select 1 from public.dir_place_managers m where m.place_id=d.id and m.status='active')),
    made as(insert into public.dir_place_managers(id,place_id,user_id,role,granted_by) select gen_random_uuid(),place.id,who.id,'manager',who.id from who join place using(n) returning place_id) update public.dir_places set claim_status='claimed' where id in(select place_id from made);
   update public.quotes set client_id=(select id from public.profiles where role='client' and is_disabled is not true order by id limit 1) where id=(select q.id from public.quotes q where q.status='sent' and q.client_id is null and q.deleted_at is null order by q.id limit 1)`);

  const part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url"), head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 7_200 })}`, key = `${head}.${createHmac("sha256", SECRET).update(head).digest("base64url")}`;
  docker(["run", "-d", "--name", REST_NAME, "--network", NET, "-p", "127.0.0.1:55995:3000", "-e", `PGRST_DB_URI=postgres://authenticator:ensayo@${DB}:5432/postgres`, "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon", "-e", `PGRST_JWT_SECRET=${SECRET}`, "public.ecr.aws/supabase/postgrest:v16.5"]);
  // The storage: the version of the local stack, with a copy of its files (with their attributes: the type of each one is there).
  sql("alter role supabase_storage_admin with login password 'ensayo'");
  docker(["run", "--rm", "--entrypoint", "bash", "-v", `${FROM.replace("_db_", "_storage_")}:/from:ro`, "-v", `${FILES}:/to`, "public.ecr.aws/supabase/postgres:15.8.1.085", "-c", "cp -a /from/. /to/"]);
  docker(["run", "-d", "--name", FILES, "--network", NET, "-p", "127.0.0.1:55996:5000", "-v", `${FILES}:/mnt`, ...Object.entries({ ANON_KEY: key, SERVICE_KEY: key, AUTH_JWT_SECRET: SECRET, DATABASE_URL: `postgres://supabase_storage_admin:ensayo@${DB}:5432/postgres`, FILE_SIZE_LIMIT: 20_971_520,
    STORAGE_BACKEND: "file", FILE_STORAGE_BACKEND_PATH: "/mnt", TENANT_ID: "stub", STORAGE_S3_REGION: "local", GLOBAL_S3_BUCKET: "stub", ENABLE_IMAGE_TRANSFORMATION: "false" }).flatMap(([k, v]) => ["-e", `${k}=${v}`]), docker(["inspect", "-f", "{{.Config.Image}}", FROM.replace("_db_", "_storage_")])]);
  await until(async () => (await fetch("http://127.0.0.1:55996/bucket", { headers: { authorization: `Bearer ${key}` } })).ok);
  // The application's own caller; the path of the API is the one of PostgREST by itself.
  let calls = 0, cut = false; const doFetch = (url, o) => { calls++; if (cut) throw new Error("Supabase does not answer"); return fetch(String(url).replace("/rest/v1", ""), o); };
  const rpc = code.supabaseRpc({ NEXT_PUBLIC_SUPABASE_URL: REST, SUPABASE_SERVICE_ROLE_KEY: key }, doFetch);
  await until(async () => (await fetch(`${REST}/provincias?limit=1`, { headers: { authorization: `Bearer ${key}` } })).ok);

  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "x", modules: true, script: "export default{fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: { DATOS: "ensayo-datos", DIRECTORIO: "ensayo-directorio" }, r2Buckets: { ARCHIVOS: "ensayo-archivos", FOTOS: "ensayo-fotos" } }] }));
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
    return `${load.size} áreas, ${calls} llamadas; eventos, ${Math.round(Number(sql("select count(*) from public.interaction_events")) / (load.get("actividad")[0] / 1000))} filas por segundo`;
  });
  // What people do between that copy and the night.
  more(Math.ceil(EXTRA / 2)); sql("update public.notifications set read=not read where id in(select id from public.notifications order by id limit 100);update public.projects set updated_at=clock_timestamp() where id in(select id from public.projects order by id limit 20);update public.dir_places set status='hidden' where id in(select id from public.dir_places where status='published' order by id limit 5)");

  // ── The night ──
  const r2 = await mf.getR2Bucket("ARCHIVOS"), local = breakable(r2);
  let site; await step("Preparar el sitio con el código de hoy", async () => { site = await openSite({ root, rest: 55995, storage: 55996, port: 55994, secret: SECRET, datos: db, directorio: dir, archivos: local.r2, fotos: await mf.getR2Bucket("FOTOS") }); closing.push(site.close); return "rutas y lecturas de verdad, sin servidor"; });
  // Days before too, once each upload is already written in both; here because the copier goes through the door of the site.
  const files = openFiles({ site, rows, sql, r2, local, voices: await mf.getR2Bucket("FOTOS") });
  await step("Días antes: escribir los archivos en los dos lados, copiarlos y comparar", files.copy);
  await step("Archivos con errores puestos a propósito: se encuentran y se corrigen", files.wrong);
  const gate = (flag, cookie, pathname = "/es/empleos") => site.libs.mantenimiento.decideMaintenance({ flag, secret: "paso-del-ensayo", pathname, cookie, query: null });
  await step("Poner mantenimiento y vaciar las colas de D1", async () => {
    assert.deepEqual([gate("1"), gate("1", "otra"), gate("1", "paso-del-ensayo"), gate("1", undefined, "/api/health"), gate("1", undefined, "/api/projects")], ["block", "block", "pass", "pass", "block"]);
    const [{ n }] = await ask("select count(*) n from pending_writes"); assert.equal(n, 0); return "nadie entra, el equipo sí; 0 en cola";
  }, "`MAINTENANCE=1` en los tres Workers, y ver la pantalla desde un teléfono");
  await step("Última copia: solo lo que cambió", async () => { calls = 0; for (const [, f] of copyOthers) await f(); for (const a of order) await copyArea(a)(); return `${calls} llamadas`; });

  const report = new Map(), { compareTable, lines } = tableComparer(code, { wait: false }), query = async (q) => (await db.prepare(q).all()).results;
  /** The comparator of that night (scripts/data-d1/compare.mjs --areas=todas), row by row and with the sums. How many tables differ. */
  async function compare(area, show = false) {
    const r = { filas: 0, sums: 0, tables: 0 }, bad = [];
    for (const t of AREAS[area].tables) { const x = await compareTable(rpc, query, area, t); r.tables++; r.filas += x.source; r.sums += x.sums; if (x.missing + x.different + x.extra + x.sumsOff.length) { bad.push(t); if (show) console.log(`   ${t}\n${lines(area, x, 10).join("\n")}`); } }
    report.set(area, r); return bad;
  }
  const columns = new Map(rows("select table_name t,json_agg(column_name) c from information_schema.columns where table_schema='public' group by 1").map((r) => [r.t, r.c]));
  const all = async () => { const wrong = []; for (const a of order) wrong.push(...await compare(a, true)); return wrong; }, total = (k) => [...report.values()].reduce((n, r) => n + r[k], 0);
  const right = ({ wrong, says }) => { const same = new Map(); for (const w of wrong) same.set(w, (same.get(w) ?? 0) + 1); if (wrong.length) throw new Error(`${wrong.length} que no son como deben:\n   ${[...same].slice(0, 60).map(([w, n]) => (n > 1 ? `${w} · ${n} veces` : w)).join("\n   ")}`); return says; };
  if (BREAK === "copia") await db.prepare("update interaction_events set source='otra cosa' where _k=(select min(_k) from interaction_events)").run();
  await step("Comparar todas las áreas (`compare.mjs --areas=todas`)", async () => {
    assert.deepEqual(await all(), [], "tables that differ"); return `${total("tables")} tablas, ${total("filas")} filas, ${total("sums")} sumas, 0 diferencias`;
  }, "leer el resultado; con una diferencia no se sigue");
  if (BREAK === "buscador") await dir.prepare("update place set name='Otro nombre' where rowid=(select min(rowid) from place)").run().catch(() => dir.prepare("delete from place where slug=(select min(slug) from place)").run());
  await step("Comparar el directorio", async () => {
    const places = Number(sql("select count(*) from public.dir_places where status='published'")), n = await dir.prepare("select count(*) n from place").first("n"); assert.equal(n, places); return `${n} negocios; ${right(await compareDirectory({ site, rows, rpc, dir }))}`;
  }, "leer el resultado");
  await step("Comparar los profesionales", async () => right(await compareProfessionals({ site, rows })), "leer el resultado");
  await step("Un error puesto a propósito: se encuentra y se corrige", async () => {
    const [{ _k }] = await ask("select _k from interaction_events limit 1"); await db.prepare("update interaction_events set source='otra cosa',_h='' where _k=?1").bind(_k).run(); assert.deepEqual(await compare("actividad"), ["interaction_events"]);
    await db.prepare("update copy_state set v='0' where area='actividad' and k='complete'").run(); await copyArea("actividad")(); assert.deepEqual(await compare("actividad"), []); return "1 fila";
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
  const READS = [...order.flatMap((a) => [AREAS[a].sync, AREAS[a].read]), "DIRECTORY_D1_SYNC", "DIRECTORY_D1_READ", "PROFESSIONALS_D1_SYNC", "PROFESSIONALS_D1_READ"], set = (on) => READS.forEach((k) => { process.env[k] = on ? "1" : "0"; });
  // One account that is closed and one that is not of whoever asks are always needed; the local base may not have the first.
  if (sql("select count(*) from public.profiles where is_disabled and role<>'admin'") === "0") { sql("update public.profiles set is_disabled=true where id=(select p.id from public.profiles p where p.role='client' and not exists(select 1 from public.projects j where j.client_id=p.id) and not exists(select 1 from public.quotes q where q.client_id=p.id) and not exists(select 1 from public.dir_place_managers m where m.user_id=p.id) order by p.id limit 1)"); for (const [, f] of copyOthers) await f(); for (const a of order) await copyArea(a)(); await db.prepare("update copy_state set v=?1 where k='fresh_at'").bind(String(Date.now())).run(); }
  if (BREAK === "cuentas") await db.prepare("update notifications set user_id=(select max(user_id) from notifications),_h=''").run();
  await step("Pruebas cortas: lo que lee cada cuenta, propio y ajeno", async () => { const r = right(await readAsEveryone({ site, rows, set, copied: new Set(Object.keys(TABLES.projects)) })); set(true); return r; }, "con dos cuentas de prueba, cliente y profesional, y una tercera: Mi panel, Mensajes, un negocio y una búsqueda, en el teléfono");
  const LEDS = order.filter((a) => LED[a]);
  await step("Encender que D1 guarde primero", async () => {
    for (const a of LEDS) for (const k of [AREAS[a].write, ...(AREAS[a].also ?? [])]) env[k] = "1"; await code.first.drainFirst(db, rpc, SOURCE, env);
    const lead = (await ask("select area from copy_state where k='leads' and v='1'")).map((r) => r.area); assert.deepEqual(LEDS.filter((a) => !lead.includes(a)), []); return LEDS.join(", ");
  }, "`D1_SWITCHES` y desplegar los tres Workers");
  for (const k of Object.keys(env)) process.env[k] = env[k]; await db.prepare("update copy_state set v='1' where area in('ficha','respuestas','horarios','preguntas','estados') and v in('0','off') and k not in('schema','complete','fresh_at','lease','hold','walk_on','walk_run','walk_done_at','leads','scope')").run();
  const send = async () => { await db.prepare("update pending_writes set lease=0,next_at=0").run(); await code.first.drainFirst(db, rpc, SOURCE, env); };
  await step("Pruebas cortas: un cambio en cada área, con las dos cuentas y con otra", async () => { return right(await writeByArea({ site, rows, sql, send, areas: LEDS })); }, "las mismas cuentas: publicar una prueba, contestar, guardar, y borrarla");
  if (BREAK === "archivos") await files.breakOne();
  await step("Archivos: comparar otra vez por cantidad y huella", () => (BREAK === "archivos" ? files.check() : files.last()), "leer el resultado; `extra` no es 0 si algo se borró sin pasar por el sitio");
  await step("Archivos: encender la lectura de R2, con Supabase de respaldo", files.on, "`FILES_R2_READ` en los tres Workers");
  await step("Pruebas cortas: ver, subir y borrar archivos, con las dos cuentas y con otra", files.use, "las mismas cuentas: una foto y un PDF en Mensajes y en Soporte, un CV, y abrir con la otra cuenta la dirección copiada");
  await step("Abrir", async () => { assert.deepEqual([gate(undefined), gate("0"), gate(undefined, undefined, "/api/projects")], ["pass", "pass", "pass"]); return "entra todo el mundo"; }, "quitar `MAINTENANCE` y desplegar; desde aquí, volver ya no es solo cambiar variables");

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
  }, "un `update` en D1; después, las variables en `0` y desplegar");
  await step("Regresar: archivos de Supabase, y todo apagado", files.back, "quitar `FILES_R2_READ` y dejar `FILES_R2_WRITE`");
  await step("Después de regresar, los dos lados siguen iguales", async () => { for (const [, f] of copyOthers) await f(); for (const a of order) await copyArea(a)(); assert.deepEqual(await all(), []); return `${total("filas")} filas, 0 diferencias`; });
  await step("Después de regresar, el sitio sin D1 contesta lo mismo", async () => { for (const a of LEDS) process.env[AREAS[a].write] = "0"; await db.prepare("update copy_state set v=?1 where k='fresh_at'").bind(String(Date.now())).run(); const r = right(await readAsEveryone({ site, rows, set, copied: new Set(Object.keys(TABLES.projects)) })); set(false); return r; }, "las mismas pruebas cortas");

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
  table(["Paso", "Tiempo", "Resultado", "A mano esa noche"], times.map(([a, ms, d, h]) => [a, secs(ms), d, h || "—"]));
}
/** The hosted projects are never rehearsed on. Production has its own mark, and with it this only says what is done by hand: the rehearsal has no way to reach it. */
function refuse() {
  const PRODUCTION = "kskueodxaksxvjrysouw", said = process.argv.slice(2).join(" "), env = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_URL, process.env.DATABASE_URL].filter(Boolean).join(" ");
  const known = /^--(from=.*|extra=\d+|detail|applied=[\d,]+|break=\w+|production)$/, odd = process.argv.slice(2).filter((a) => !known.test(a)); if (odd.length) throw new Error(`I do not know ${odd.join(" ").replace(/=.*/, "=…")}`);
  if (said.includes(PRODUCTION) || env.includes(PRODUCTION) || /supabase\.(co|com)/.test(said)) throw new Error("This rehearsal does not run against production nor any hosted database.");
  if (process.argv.includes("--production")) throw new Error("With --production nothing runs yet: that night is by hand, step by step (docs/infra/salida-de-supabase.md, section 9).");
  for (const k of Object.keys(process.env)) if (/SUPABASE|CLOUDFLARE|DATABASE_URL|_D1_|BREVO|RESEND|FIREBASE|^META_|^PRO_|^DIR_/.test(k)) delete process.env[k];
}
/** The statements of a file of D1: a trigger has some of its own inside. */
function statements(text) {
  const list = []; let one = "";
  for (const whole of text.split("\n")) { if (/^\s*--/.test(whole)) continue; const line = whole.replace(/([\s,;(])--.*$/, "$1"); one += `${line}\n`; if (/;\s*$/.test(line) && (!/^\s*create\s+trigger/i.test(one) || /\bend\s*;\s*$/i.test(one))) { list.push(one.trim()); one = ""; } }
  return [...list, one.trim()].filter((x) => /[^;\s]/.test(x));
}
process.on("SIGINT", () => { down(); process.exit(130); });
try { await run(); console.log("Ensayo completo."); } catch (e) { console.error(`SE DETUVO en: ${at}`); if (times.length) console.error(`Antes, bien: ${times.map(([w]) => w).join(" · ")}`); console.error(String(e.stack ?? e.message ?? e).slice(0, 9000), String(e.stderr ?? "").slice(0, 800)); process.exitCode = 1; } finally { for (const f of closing) f(); await mf?.dispose(); down(); }
// Nothing of the application keeps this open.
process.exit();
