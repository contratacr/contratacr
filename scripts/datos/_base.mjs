// A Postgres and a PostgREST of its own for scripts/datos (names `datos-ensayo-*`, two ports from 55100 on), deleted at the end. Its tables, functions and PERMISSIONS are the ones of the migrations, applied
// one by one: the local stack has the permissions more open. From it only what is of Supabase is read (auth, storage), with pg_dump and without rows.
// Everybody is invented, the key too. It takes no address, no key and no env file: it cannot reach a hosted database.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { ANA, EVA, LUIS } from "../../tests/datos/_llamadas.mjs";
import { PG } from "../../tests/datos/_prueba.sql.mjs";
import { ajenas } from "../../tests/datos/_siembra.mjs";

// Each checkout has its own: two of them at once do not take down each other's.
const root = resolve(import.meta.dirname, "../.."), MARCA = createHash("sha256").update(root).digest(), PUERTO = 55_100 + (MARCA.readUInt16BE(0) % 400) * 2, NET = `datos-ensayo-${MARCA.toString("hex").slice(4, 10)}`, DB = `${NET}-db`, REST = `${NET}-rest`, FROM = "supabase_db_contratacr-local", SECRET = "ensayo-local-ensayo-local-ensayo-local";
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 29, stdio: ["pipe", "pipe", "pipe"] }).trim(), quiet = (f) => { try { return f(); } catch { return null; } };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f) => { for (let i = 0; i < 120; i++) { try { if (await f()) return; } catch { /* not yet */ } await pause(500); } throw new Error("did not start"); };
export const apaga = () => { for (const n of [REST, DB]) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["network", "rm", NET])); };
export const sql = (q, user = "postgres") => docker(["exec", "-i", "-e", "PGPASSWORD=ensayo", DB, "psql", "-X", "-U", user, "-h", "127.0.0.1", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q);
const part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
export const ficha = (c) => { const head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ exp: Math.floor(Date.now() / 1000) + 7_200, ...c })}`; return `${head}.${createHmac("sha256", SECRET).update(head).digest("base64url")}`; };
export const DB_DEL_ENSAYO = DB;
export const URL_REST = `http://127.0.0.1:${PUERTO}`, SERVICIO = ficha({ role: "service_role" }), ANON = ficha({ role: "anon" });

export async function enciende() { try { return await prende(); } catch (e) { apaga(); throw e; } }
async function prende() {
  apaga(); docker(["network", "create", NET]); docker(["run", "-d", "--name", DB, "--network", NET, "--memory", "2g", "-e", "POSTGRES_PASSWORD=ensayo", "public.ecr.aws/supabase/postgres:15.8.1.085"]);
  await until(() => docker(["exec", "-e", "PGPASSWORD=ensayo", DB, "psql", "-U", "supabase_admin", "-h", "127.0.0.1", "-d", "postgres", "-Atc", "select 1"]) === "1"); await pause(3_000);
  sql("drop schema if exists auth,storage,graphql_public,realtime,supabase_functions cascade;do $$ declare r text;begin foreach r in array array['supabase_realtime_admin','supabase_functions_admin'] loop if to_regrole(r) is null then execute 'create role '||r;end if;end loop;end $$", "supabase_admin");
  const migs = readdirSync(join(root, "supabase/migrations")).filter((f) => /^\d+.*\.sql$/.test(f)).sort((x, y) => parseInt(x, 10) - parseInt(y, 10) || (x < y ? -1 : 1)), text = (f) => readFileSync(join(root, "supabase/migrations", f), "utf8"), antes = migs.filter((f) => parseInt(f, 10) < 987);
  // Applying them all takes a minute: what they leave is kept until one of them changes.
  const kept = join(tmpdir(), `datos-ensayo-${createHash("sha256").update(antes.map((f) => f + text(f)).join("\0")).digest("hex").slice(0, 24)}.dump`);
  const restore = (from) => execFileSync("bash", ["-c", `${from} | docker exec -i -e PGPASSWORD=ensayo ${DB} pg_restore -U supabase_admin -d postgres --clean --if-exists >/dev/null 2>&1; test "\${PIPESTATUS[0]}" = 0`]);
  if (existsSync(kept)) {
    // The image gives everything new to everybody; the permissions have to be the ones that were kept.
    for (const who of ["postgres", "supabase_admin"]) for (const what of ["tables", "functions", "sequences"]) sql(`alter default privileges for role ${who} in schema public revoke all on ${what} from anon,authenticated,service_role`, "supabase_admin");
    restore(`cat '${kept}'`);
  } else {
    restore(`docker exec ${FROM} pg_dump -U postgres -Fc --schema-only -N public postgres`);
    // One needs to be a single transaction (its temporary table), and others cannot be one.
    for (const f of antes) { const q = text(f); try { sql(/on commit drop/i.test(q) && !/^\s*begin\s*;/im.test(q) ? `begin;${q}\n;commit;` : q); } catch (e) { throw new Error(`${f}: ${String(e.stderr ?? e.message).slice(0, 400)}`); } }
    const half = `${kept}.${process.pid}`, fd = openSync(half, "w"); try { execFileSync("docker", ["exec", "-e", "PGPASSWORD=ensayo", DB, "pg_dump", "-U", "supabase_admin", "-h", "127.0.0.1", "-Fc", "--schema-only", "postgres"], { stdio: ["ignore", fd, "pipe"] }); } finally { closeSync(fd); } renameSync(half, kept);
    // From the beginning with it: without the rows that the migrations put, and the same way every time.
    return prende();
  }
  sql("alter role authenticator with login password 'ensayo'", "supabase_admin");
  // With the user of the migrations, who is not a superuser either on a hosted project.
  sql(text("987_data_door.sql")); sql(PG);
  // Waiting for its night, and needed before the promotions and the jobs are turned on: with it a session does not read the number of a publication.
  sql(readFileSync(join(root, "docs/infra/por-aplicar/802_publication_contact_column.sql"), "utf8"));
  // The ones of the areas that came later.
  for (const f of migs) if (parseInt(f, 10) > 987 && /public\.datos_tablas/.test(text(f))) sql(text(f));
  if (sql("select usesuper from pg_user where usename=current_user") !== "f") throw new Error("the user of the migrations is a superuser here: nothing would be proved");
  const rows = (table, all) => `insert into ${table}(${Object.keys(all[0])}) overriding system value select ${Object.keys(all[0])} from jsonb_populate_recordset(null::${table},'${JSON.stringify(all).replaceAll("'", "''")}');`;
  // Two areas may say different columns of the same table: each kind of row in its own insert, so that the defaults are of Postgres.
  const all = (table, some) => [...Map.groupBy(some, (r) => Object.keys(r).sort().join()).values()].map((g) => iguales(table, g)).join("");
  const iguales = (table, some) => { const names = sql(`select string_agg(quote_ident(column_name)||' '||'x',',') from information_schema.columns where table_schema='public' and table_name='${table}' and is_nullable='NO' and column_default is null and is_generated='NEVER'`).split(",").map((x) => x.split(" ")[0]).filter((c) => c && !(c in some[0])); return rows(`public.${table}`, some.map((r) => ({ ...r, ...Object.fromEntries(names.map((c) => [c, FILL[c] ?? "x"])) }))); };
  const seed = await ajenas();
  // Only what must be there; the rules of those tables are not what is tried. The ones of an area are.
  const DE_UN_AREA = new Set(sql("select string_agg(tabla,',') from public.datos_tablas").split(","));
  sql(`do $$ declare r record;begin for r in select conrelid::regclass t,conname from pg_constraint where contype='c' and conrelid =any(array[${Object.keys(seed).filter((t) => !DE_UN_AREA.has(t)).map((t) => `'public.${t}'::regclass`)}]) loop execute format('alter table %s drop constraint %I',r.t,r.conname);end loop;end $$;set session_replication_role=replica;insert into auth.users(id,email) values('${ANA}','ana@ensayo.invalid'),('${LUIS}','luis@ensayo.invalid'),('${EVA}','eva@ensayo.invalid');insert into auth.users(id,email) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'persona'||n||'@ensayo.invalid' from generate_series(4,9) n;insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),'${EVA}','totp','verified',now(),now());${Object.entries(seed).map(([t, r]) => all(t, r)).join("")}`, "supabase_admin");
  const env = (o) => Object.entries(o).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  docker(["run", "-d", "--name", REST, "--network", NET, "-p", `127.0.0.1:${PUERTO + 1}:3000`, "--memory", "300m", ...env({ PGRST_DB_URI: `postgres://authenticator:ensayo@${DB}:5432/postgres`, PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: SECRET, PGRST_DB_PRE_REQUEST: "public.enforce_session_mfa", PGRST_DB_MAX_ROWS: "1000", PGRST_DB_POOL: "20" }), "public.ecr.aws/supabase/postgrest:v16.5"]);
  // The API answers without /rest/v1; `corta` leaves the site without Supabase.
  const puerta = { corta: false }, server = createServer((q, s) => { if (puerta.corta) { q.resume(); s.writeHead(503).end("{}"); return; } const p = request({ host: "127.0.0.1", port: PUERTO + 1, method: q.method, path: q.url.replace("/rest/v1", ""), headers: q.headers }, (r) => { s.writeHead(r.statusCode, r.headers); r.pipe(s); }); p.on("error", () => s.destroy()); q.pipe(p); });
  await new Promise((ok) => server.listen(PUERTO, "127.0.0.1", ok)); await until(async () => (await fetch(`${URL_REST}/rest/v1/zz_padre?limit=1`, { headers: { authorization: `Bearer ${SERVICIO}` } })).ok);
  return { puerta, cierra: () => { server.closeAllConnections?.(); server.close(); apaga(); } };
}
const FILL = { path_es: "/x", path_en: "/x", currency: "CRC", country_code: "CR", schema_type: "x", icon: "x", sort: 1 };
export const clientePg = (token) => createClient(URL_REST, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { authorization: `Bearer ${token}` } } });
export const CLIENTES = () => ({ sitio: clientePg(SERVICIO), anon: clientePg(ANON), ...Object.fromEntries([["ana", ANA], ["luis", LUIS], ["eva", EVA]].map(([n, sub]) => [n, clientePg(ficha({ role: "authenticated", sub, aal: "aal1" }))])) });


/** What each table of these areas says that each one may touch, against the GRANTs of the migrations, column by column. What is different. */
export function permisosDistintos(areas) {
  const out = [];
  for (const a of areas) for (const t of a.tablas) for (const rol of ["anon", "authenticated", "service_role"]) for (const que of ["select", "insert", "update", "delete"]) {
    const name = `public.${t.alla ?? t.nombre}`, says = (t.permisos ? t.permisos[rol]?.[que] : rol === "service_role") ?? false, cols = Object.keys(t.columnas);
    const may = que === "delete" ? (sql(`select has_table_privilege('${rol}','${name}','delete')`) === "t" ? cols : []) : sql(`select coalesce(string_agg(a.attname,','),'') from pg_attribute a where attrelid='${name}'::regclass and attnum>0 and not attisdropped and has_column_privilege('${rol}',a.attrelid,a.attnum,'${que}')`).split(",").filter(Boolean);
    const mine = says === true ? cols : says || []; if (JSON.stringify([...mine].sort()) !== JSON.stringify(may.filter((c) => cols.includes(c)).sort())) out.push(`${name} ${rol} ${que}: el motor dice ${JSON.stringify(says)} y las migraciones ${may.length === cols.length ? "todas" : may.join(",") || "ninguna"}`);
  }
  return out;
}
