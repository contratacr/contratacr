// Rehearsal of a night of docs/infra/encender-en-produccion-por-noches.md, only on this computer:
//   node scripts/cambio/noche.mjs --areas=catalogo,resenas [--con=copias,avisos] [--sql=846] [--from=supabase_db_contratacr-local] [--sueltas=<folder>] [--break=copia]
//   node scripts/cambio/noche.mjs --areas=todas [--con=...]     only which copies can be made with the SQL that production has, and with those parts
// A copy of the local base is taken back to what production has (scripts/ci/partes-produccion.json), and there: the first copy, the comparison row by row, what each account reads with the
// copies off and on, a change, and going back without a deploy. `--con`: parts that would already be applied; `--sql`: single files, by their number. `--break`: a row that is not the same, to see it stop.
// As in primera-parte.mjs: the local stack is only read, with pg_dump; everything else is made for this run and deleted at the end; it takes no address, no key and no env file, and prints no row.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { readParts } from "../ci/partes-produccion.mjs";

const odd = process.argv.slice(2).filter((a) => !/^--(areas=[a-z,]+|con=[a-z,]+|sql=[\d,]+|from=[\w.-]+|sueltas=.+|break=copia)$/.test(a)); if (odd.length) throw new Error(`I do not know ${odd.join(" ").replace(/=.*/, "=…")}`);
const arg = (k, or) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? or, root = resolve(import.meta.dirname, "../.."), FROM = arg("from", "supabase_db_contratacr-local"), MORE = arg("sueltas", ""), ASKED = arg("areas", "").split(",").filter(Boolean), WITH = arg("con", "").split(",").filter(Boolean);
const parts = readParts(); if (!ASKED.length) throw new Error("--areas"); for (const p of WITH) if (!parts.partes.some((x) => x.nombre === p)) throw new Error("--con: a part of partes-produccion.json");
// After refusing: the step of CI that checks it has no packages.
const { build } = await import("esbuild"), { Miniflare, convertV4MiniflareOptions } = await import("miniflare"), { openSite } = await import("./_sitio.mjs"), { readAsEveryone, readPages } = await import("./_pruebas.mjs"), { tableComparer } = await import("../data-d1/_tabla.mjs");
for (const k of Object.keys(process.env)) if (/SUPABASE|CLOUDFLARE|DATABASE_URL|_D1|BREVO|RESEND|FIREBASE|^META_|^PRO_|^DIR_/.test(k)) delete process.env[k];
const DB = "cambio-noche-db", REST = "cambio-noche-rest", NET = "cambio-noche", SECRET = "ensayo-local-".repeat(4), [REST_PORT, PORT] = [55975, 55974]; if (FROM === DB) throw new Error("--from: the container of a local Postgres");
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 29, stdio: ["pipe", "pipe", "pipe"] }).trim(), quiet = (f) => { try { return f(); } catch { return null; } };
const down = () => { for (const n of [REST, DB]) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["network", "rm", NET])); };
const until = async (f) => { for (let i = 0; i < 120; i++) { try { if (await f()) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 500)); } throw new Error("did not start"); };
const psql = (q, user = "supabase_admin") => docker(["exec", "-i", "-e", "PGPASSWORD=ensayo", DB, "psql", "-X", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q), sql = (q) => psql(q), rows = (q) => JSON.parse(sql(`select coalesce(json_agg(x),'[]') from(${q}) x`));
let at = "Preparar"; const step = async (what, f) => { at = what; const t = Date.now(), said = await f(); console.log(`ok  ${what} · ${((Date.now() - t) / 1000).toFixed(1)} s${said ? ` · ${said}` : ""}`); };
const pad = (n) => String(n).padStart(3, "0"), statements = (text) => { const list = []; let one = ""; for (const whole of text.split("\n")) { if (/^\s*--/.test(whole)) continue; one += `${whole.replace(/([\s,;(])--.*$/, "$1")}\n`; if (/;\s*$/.test(one) && (!/^\s*create\s+trigger/i.test(one) || /\bend\s*;\s*$/i.test(one))) { list.push(one.trim()); one = ""; } } return [...list, one.trim()].filter((x) => /[^;\s]/.test(x)); };

let mf, site;
async function run() {
  const out = await build({ stdin: { contents: "export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {answerFromCopy} from './src/lib/data-d1/read';export {supabaseRpc,sourceHost} from './src/lib/directory/d1/sync';", resolveDir: root, loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", target: "es2022", logLevel: "error" });
  const code = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`), { AREAS, AREA_NAMES, TABLES } = code, only = ASKED[0] === "todas";
  const night = only ? AREA_NAMES : ASKED; for (const a of night) { assert.ok(AREAS[a], "--areas: there is no such area"); if (!only) for (const x of AREAS[a].needs ?? []) assert.ok(night.includes(x), `${a} needs ${x}`); }

  down(); docker(["network", "create", NET]);
  await step("Copiar la base local", async () => {
    docker(["run", "-d", "--name", DB, "--network", NET, "--memory", "3g", "-e", "POSTGRES_PASSWORD=ensayo", "public.ecr.aws/supabase/postgres:15.8.1.085"]);
    await until(() => docker(["exec", "-e", "PGPASSWORD=ensayo", DB, "psql", "-U", "supabase_admin", "-h", "127.0.0.1", "-d", "postgres", "-Atc", "select 1"]) === "1"); await new Promise((r) => setTimeout(r, 3_000));
    sql("drop schema if exists auth,storage,graphql_public,realtime,supabase_functions cascade;do $$ declare r text;begin foreach r in array array['supabase_realtime_admin','supabase_functions_admin'] loop if to_regrole(r) is null then execute 'create role '||r;end if;end loop;end $$");
    execFileSync("bash", ["-c", `docker exec ${FROM} pg_dump -U postgres -Fc postgres | docker exec -i -e PGPASSWORD=ensayo ${DB} pg_restore -U supabase_admin -d postgres --clean --if-exists >/dev/null 2>&1; test "\${PIPESTATUS[0]}" = 0`]);
    return `${sql("select count(*) from public.profiles")} cuentas, ${sql("select count(*) from public.dir_places")} negocios`;
  });
  await step(`Llevarla a lo que tiene producción${WITH.length ? ` y a "${WITH.join('", "')}"` : ""}`, async () => {
    const keep = [...parts.sueltas, ...parts.partes.filter((p) => [...parts.aplicadas, ...WITH].includes(p.nombre)).flatMap((p) => p.sql), ...arg("sql", "").split(",").filter(Boolean).map(Number)], undo = `${root}/docs/infra/rollback/`, missing = [];
    const has = new Set(rows("select version from supabase_migrations.schema_migrations").map((r) => Number(r.version))), back = [...has].filter((n) => n > parts.hasta && !keep.includes(n)).sort((a, b) => b - a);
    for (const n of back) psql(readFileSync(undo + readdirSync(undo).find((f) => f.startsWith(`${pad(n)}_`)), "utf8"), "postgres");
    for (const n of keep.filter((x) => !has.has(x)).sort((a, b) => a - b)) {
      const file = [`${root}/supabase/migrations`, MORE].filter((d) => d && existsSync(d)).flatMap((d) => readdirSync(d).filter((f) => f.startsWith(`${pad(n)}_`)).map((f) => join(d, f)))[0];
      if (file) psql(readFileSync(file, "utf8"), "postgres"); else missing.push(n);
    }
    sql("alter role authenticator with login password 'ensayo'"); return `${back.length} regresos${missing.length ? `; sin su archivo aquí: ${missing.join(" ")}` : ""}`;
  });
  // So that the pages have something: published, and one that somebody manages, only in this copy.
  if (sql("select count(*) from public.dir_places where status='published'") === "0") sql("set session_replication_role=replica;update public.dir_places set status='published' where status='hidden'");
  sql(`set session_replication_role=replica;insert into public.dir_place_managers(id,place_id,user_id,role,granted_by) select gen_random_uuid(),(select id from public.dir_places where status='published' order by slug limit 1),p.id,'manager',p.id from public.profiles p where p.role<>'admin' and p.is_disabled is not true order by p.id limit 1 on conflict do nothing`);

  // Several notices of the same moment, at the end of a page of 20: which ones enter is said by neither of the two.
  sql("set session_replication_role=replica;update public.notifications n set created_at=n.created_at+x.i*interval '1 microsecond' from (select id,row_number() over(partition by user_id,created_at order by id)-1 i from public.notifications) x where x.id=n.id and x.i>0");

  docker(["run", "-d", "--name", REST, "--network", NET, "-p", `127.0.0.1:${REST_PORT}:3000`, "-e", `PGRST_DB_URI=postgres://authenticator:ensayo@${DB}:5432/postgres`, "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon", "-e", `PGRST_JWT_SECRET=${SECRET}`, "public.ecr.aws/supabase/postgrest:v16.5"]);
  await until(async () => (await fetch(`http://127.0.0.1:${REST_PORT}/`)).status < 500);
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "x", modules: true, script: "export default{fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: { DATOS: "noche-datos", DIRECTORIO: "noche-directorio" } }] }));
  const db = await mf.getD1Database("DATOS"), ask = async (q, ...v) => (await db.prepare(q).bind(...v).all()).results;
  await step("Crear las tablas en D1, como ya están en producción", async () => { const dir = `${root}/cloudflare/d1/datos/migrations/`, files = readdirSync(dir).sort(); for (const f of files) await db.batch(statements(readFileSync(dir + f, "utf8")).map((x) => db.prepare(x))); return `${files.length} archivos`; });
  site = await openSite({ root, rest: REST_PORT, storage: REST_PORT, port: PORT, secret: SECRET, datos: db, directorio: await mf.getD1Database("DIRECTORIO") });
  process.env.NODE_ENV = "production"; const rpc = code.supabaseRpc(process.env), SOURCE = code.sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL);
  await until(async () => { await rpc("area_sync_pending", { p_areas: ["catalogo"] }); return true; });

  // Each run is a minute after the one before, as in the cron.
  let minute = 0; const { compareTable, lines } = tableComparer(code, { wait: false }), query = async (q) => (await db.prepare(q).all()).results;
  const copy = async (a) => { for (let i = 0; i < 60; i++) { const from = Date.now() + ++minute * 60_000, t = Date.now(), r = await code.syncArea(db, rpc, a, SOURCE, () => from + Date.now() - t); if (r.reason) throw new Error(r.reason); if (r.complete && i) return; } throw new Error("it does not finish"); };
  const compare = async (areas) => { const wrong = [], n = { filas: 0 }; for (const a of areas) for (const t of AREAS[a].tables) { const x = await compareTable(rpc, query, a, t); n.filas += x.source; if (x.missing + x.different + x.extra + x.sumsOff.length) { wrong.push(t); console.log(`   ${t}\n${lines(a, x, 5).join("\n")}`); } } return [wrong, n.filas]; };
  if (only) {
    // Which ones go already, and which wait for a part.
    const go = [], stay = []; const { error } = console; console.error = () => {};
    for (const a of night) { const t = Date.now(), before = site.state.asked; try { await copy(a); const [wrong, n] = await compare([a]); if (wrong.length) throw new Error(`distintas: ${wrong}`); go.push([a, n, site.state.asked - before, Date.now() - t]); } catch (e) { stay.push([a, String(e.message).replace(/\s+/g, " ").slice(0, 140)]); } }
    console.error = error; console.log(`\nSe copian ya (${go.length}): área · filas · llamadas · ms\n${go.map((x) => `  ${x.join(" · ")}`).join("\n")}\nEsperan SQL (${stay.length})\n${stay.map((x) => `  ${x.join(" · ")}`).join("\n")}`); return;
  }
  const set = (on) => { for (const a of night) process.env[AREAS[a].sync] = process.env[AREAS[a].read] = on ? "1" : "0"; }, fresh = () => db.prepare("update copy_state set v=?1 where k='fresh_at' and area in(select value from json_each(?2))").bind(String(Date.now()), JSON.stringify(night)).run();
  await step("Primera copia", async () => { const said = []; for (const a of night) { const t = Date.now(), before = site.state.asked; await copy(a).catch((e) => { throw new Error(`${a}: ${e.message}`); }); said.push(`${a} ${site.state.asked - before} llamadas en ${Date.now() - t} ms`); } return said.join(", "); });
  if (arg("break")) await db.prepare(`update ${AREAS[night[0]].tables[0]} set name='Otro',_h='otra' where _k=(select min(_k) from ${AREAS[night[0]].tables[0]})`).run();
  await step("Comparar fila por fila", async () => { const [wrong, n] = await compare(night); assert.deepEqual(wrong, [], "tables that differ"); return `${night.reduce((x, a) => x + AREAS[a].tables.length, 0)} tablas, ${n} filas, 0 diferencias`; });
  await step("El reloj de cada minuto, con las variables puestas", async () => {
    set(true); const said = [], also = AREA_NAMES.filter((a) => !night.includes(a) && night.some((x) => AREAS[x].sync === AREAS[a].sync)); // with the same variable, and without their SQL: they wait in D1
    await db.prepare("update copy_state set v='apagada' where k='schema' and area in(select value from json_each(?1))").bind(JSON.stringify(also)).run(); const { error } = console; console.error = (...x) => said.push(x.join(" ")); try { await code.runAreaCopySync({ ...process.env, DATOS_D1: db }); } finally { console.error = error; }
    const old = (await ask("select area,v from copy_state where k='complete' and v<>'1' and area in(select value from json_each(?1))", JSON.stringify(night))).map((r) => r.area); assert.deepEqual([old, said], [[], []]); return also.length ? `en espera, con su variable puesta: ${also}` : "sin quejas";
  });
  const everyone = async () => { await fresh(); const r = await readAsEveryone({ site, rows, set: (on) => set(on), copied: new Set(night.includes("solicitudes") ? Object.keys(TABLES.projects) : rows("select column_name c from information_schema.columns where table_schema='public' and table_name='projects'").map((r) => r.c)) }); if (r.wrong.length) throw new Error(`${r.wrong.length} distintas:\n   ${r.wrong.slice(0, 30).join("\n   ")}`); return r.says; };
  await step("Lo que lee cada cuenta, y nadie, con las copias apagadas y encendidas", everyone);
  await step("Lo que leen las páginas, con la función de la base y con la copia", async () => { set(true); await fresh(); const r = await readPages({ site, rows, rpc, areas: night }); if (r.wrong.length) throw new Error(`distintas:\n   ${r.wrong.slice(0, 30).join("\n   ")}`); return r.says; });
  await step("Un cambio en Supabase llega a la copia", async () => {
    const table = AREAS[night[0]].tables.find((t) => t !== "dir_verticals" && rows(`select column_name c from information_schema.columns where table_schema='public' and table_name='${t}' and column_name='name'`).length); if (!table) return "sin una tabla con nombre";
    sql(`update public.${table} set name=name||' (ensayo)' where ctid=(select ctid from public.${table} limit 1)`); await copy(night[0]); const n = (await ask(`select count(*) n from ${table} where name like '% (ensayo)'`))[0].n; assert.equal(n, 1); return table;
  });
  await step("Regresar sin desplegar", async () => {
    set(true); await fresh(); const slug = sql("select slug from public.dir_places where status='published' order by slug limit 1"), path = `/api/lugar/${slug}/resenas`, one = async () => { const b = site.state.asked, r = await site.call(null, "GET", path); assert.equal(r.status, 200); return site.state.asked - b; };
    const on = await one(); await db.prepare("update copy_state set v='apagada' where k='schema' and area in(select value from json_each(?1))").bind(JSON.stringify(night)).run(); await new Promise((r) => setTimeout(r, 31_000)); const off = await one(); await db.prepare("update copy_state set v='1' where k='schema' and area in(select value from json_each(?1))").bind(JSON.stringify(night)).run();
    return `reseñas de un negocio: ${on} pedidos a Supabase con la copia, ${off} al apagarla en D1`;
  });
  set(false);
}
process.on("SIGINT", () => { down(); process.exit(130); });
try { await run(); console.log("Ensayo completo."); } catch (e) { console.error(`SE DETUVO en: ${at}`); console.error(String(e.stack ?? e).slice(0, 5000), String(e.stderr ?? "").slice(0, 800)); process.exitCode = 1; } finally { quiet(() => site?.close()); await mf?.dispose().catch(() => {}); down(); }
process.exit();
