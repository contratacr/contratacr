// Rehearsal of the first part that goes to production (docs/infra/produccion-por-partes.md), only on this computer:
//   node scripts/cambio/primera-parte.mjs [--from=supabase_db_contratacr-local] [--sueltas=<folder>] [--break=numero]
// A copy of the local base is taken back to what production has (scripts/ci/partes-produccion.json) with the undo files, and there: the site of today, the part, comparing, switching on and going back.
// `--sueltas`: where the files of production that this copy of the repository does not have yet are. `--break`: a visit that nobody made, to see it stop.
// As in ensayo.mjs: the local stack is only read, with pg_dump; everything else is made for this run and deleted at the end; it takes no address, no key and no env file, and prints no row.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { readFiles, readParts } from "../ci/partes-produccion.mjs";

const odd = process.argv.slice(2).filter((a) => !/^--(from=[\w.-]+|sueltas=.+|break=numero)$/.test(a)); if (odd.length) throw new Error(`I do not know ${odd.join(" ").replace(/=.*/, "=…")}`);
// After refusing: the step of CI that checks it has no packages.
const { Miniflare, convertV4MiniflareOptions } = await import("miniflare"), { openSite } = await import("./_sitio.mjs");
for (const k of Object.keys(process.env)) if (/SUPABASE|CLOUDFLARE|DATABASE_URL|_D1|BREVO|RESEND|FIREBASE|^META_|^PRO_|^DIR_/.test(k)) delete process.env[k];
const arg = (k, or) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? or, root = resolve(import.meta.dirname, "../.."), FROM = arg("from", "supabase_db_contratacr-local"), MORE = arg("sueltas", "");
const DB = "cambio-parte-db", REST = "cambio-parte-rest", NET = "cambio-parte", SECRET = "ensayo-local-".repeat(4), [REST_PORT, PORT] = [55985, 55984]; if (FROM === DB) throw new Error("--from: the container of a local Postgres");
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 29, stdio: ["pipe", "pipe", "pipe"] }).trim(), quiet = (f) => { try { return f(); } catch { return null; } };
const down = () => { for (const n of [REST, DB]) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["network", "rm", NET])); };
const until = async (f) => { for (let i = 0; i < 120; i++) { try { if (await f()) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 500)); } throw new Error("did not start"); };
const psql = (q, user = "supabase_admin") => docker(["exec", "-i", "-e", "PGPASSWORD=ensayo", DB, "psql", "-X", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q), sql = (q) => psql(q), rows = (q) => JSON.parse(sql(`select coalesce(json_agg(x),'[]') from(${q}) x`));
let at = "Preparar"; const step = async (what, f) => { at = what; const t = Date.now(), said = await f(); console.log(`ok  ${what} · ${((Date.now() - t) / 1000).toFixed(1)} s${said ? ` · ${said}` : ""}`); };
const parts = readParts(), part = parts.partes[0], pad = (n) => String(n).padStart(3, "0");
/** Every function, table, column, rule, index, trigger and permission of the application, and the areas of the copies. */
const shape = () => sql(`select 'f '||p.oid::regprocedure||md5(pg_get_functiondef(p.oid))||coalesce((select string_agg(a::text,',' order by a::text) from unnest(p.proacl) a),'') from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind<>'a' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
 union all select 'c '||c.relname||'.'||a.attname||format_type(a.atttypid,a.atttypmod)||a.attnotnull||coalesce((select string_agg(x::text,',' order by x::text) from unnest(c.relacl) x),'') from pg_attribute a join pg_class c on c.oid=a.attrelid where c.relnamespace='public'::regnamespace and c.relkind in('r','v','m') and a.attnum>0 and not a.attisdropped
 union all select 'r '||conrelid::regclass||conname||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace union all select 'i '||indexdef from pg_indexes where schemaname='public'
 union all select 't '||pg_get_triggerdef(oid) from pg_trigger where not tgisinternal union all select 'a '||to_jsonb(a)::text from public.area_sync_tables a order by 1`).split("\n");
const differ = (a, b) => { const [x, y] = [new Set(a), new Set(b)]; return [...a.filter((l) => !y.has(l)).map((l) => `- ${l}`), ...b.filter((l) => !x.has(l)).map((l) => `+ ${l}`)]; };

let mf, site;
async function run() {
  down(); docker(["network", "create", NET]);
  await step("Copiar la base local", async () => {
    docker(["run", "-d", "--name", DB, "--network", NET, "--memory", "3g", "-e", "POSTGRES_PASSWORD=ensayo", "public.ecr.aws/supabase/postgres:15.8.1.085"]);
    await until(() => docker(["exec", "-e", "PGPASSWORD=ensayo", DB, "psql", "-U", "supabase_admin", "-h", "127.0.0.1", "-d", "postgres", "-Atc", "select 1"]) === "1"); await new Promise((r) => setTimeout(r, 3_000));
    sql("drop schema if exists auth,storage,graphql_public,realtime,supabase_functions cascade;do $$ declare r text;begin foreach r in array array['supabase_realtime_admin','supabase_functions_admin'] loop if to_regrole(r) is null then execute 'create role '||r;end if;end loop;end $$");
    execFileSync("bash", ["-c", `docker exec ${FROM} pg_dump -U postgres -Fc postgres | docker exec -i -e PGPASSWORD=ensayo ${DB} pg_restore -U supabase_admin -d postgres --clean --if-exists >/dev/null 2>&1; test "\${PIPESTATUS[0]}" = 0`]);
    return `${sql("select count(*) from public.profiles")} cuentas, ${sql("select count(*) from public.dir_places")} negocios`;
  });
  await step("Llevarla a lo que tiene producción", async () => {
    const has = new Set(rows("select version from supabase_migrations.schema_migrations").map((r) => Number(r.version))), undo = `${root}/docs/infra/rollback/`, back = [...has].filter((n) => n > parts.hasta && !parts.sueltas.includes(n)).sort((a, b) => b - a);
    for (const n of back) psql(readFileSync(undo + readdirSync(undo).find((f) => f.startsWith(`${pad(n)}_`)), "utf8"), "postgres");
    const missing = []; for (const n of parts.sueltas.filter((x) => !has.has(x))) {
      const file = [`${root}/supabase/migrations`, MORE].filter((d) => d && existsSync(d)).flatMap((d) => readdirSync(d).filter((f) => f.startsWith(`${pad(n)}_`)).map((f) => join(d, f)))[0];
      if (file) psql(readFileSync(file, "utf8"), "postgres"); else missing.push(n);
    }
    // Nothing that a later file makes is there.
    const later = readFiles(parts.hasta, `${root}/supabase/migrations`).filter((f) => !parts.sueltas.includes(f.n)).flatMap((f) => [...f.text.replace(/^\s*--.*$/gm, "").matchAll(/create (?:function|view|table) (?:public\.)?(\w+)/gi)].map((m) => m[1].toLowerCase()));
    assert.deepEqual(rows(`select x.n from unnest(array[${later.map((n) => `'${n}'`)}]) x(n) where to_regclass('public.'||x.n) is not null or exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname=x.n)`), []);
    sql("alter role authenticator with login password 'ensayo'"); return `regresos: ${back.join(" ") || "ninguno"}; sueltas: ${parts.sueltas.filter((n) => !missing.includes(n)).join(" ")}${missing.length ? `; sin su archivo aquí: ${missing.join(" ")}` : ""}`;
  });

  docker(["run", "-d", "--name", REST, "--network", NET, "-p", `127.0.0.1:${REST_PORT}:3000`, "-e", `PGRST_DB_URI=postgres://authenticator:ensayo@${DB}:5432/postgres`, "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon", "-e", `PGRST_JWT_SECRET=${SECRET}`, "public.ecr.aws/supabase/postgrest:v16.5"]);
  await until(async () => (await fetch(`http://127.0.0.1:${REST_PORT}/`)).status < 500);
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "x", modules: true, script: "export default{fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: { DATOS: "parte-datos", DIRECTORIO: "parte-directorio" } }] }));
  const db = await mf.getD1Database("DATOS"), ask = async (q, ...v) => (await db.prepare(q).bind(...v).all()).results, value = async (t, k) => (await ask(`select v from ${t} where k=?1`, k))[0]?.v, put = (t, k, v) => db.prepare(`update ${t} set v=?2 where k=?1`).bind(k, v).run();
  site = await openSite({ root, rest: REST_PORT, storage: REST_PORT, port: PORT, secret: SECRET, datos: db, directorio: await mf.getD1Database("DIRECTORIO") });

  // One business that somebody manages, one listing, and two accounts. What the local base may not have is made here.
  sql(`set session_replication_role=replica;update public.dir_places set status='published' where id=(select id from public.dir_places order by slug limit 1);
   insert into public.dir_place_managers(id,place_id,user_id,role,granted_by) select gen_random_uuid(),(select id from public.dir_places order by slug limit 1),p.id,'manager',p.id from public.profiles p where p.role<>'admin' and p.is_disabled is not true order by p.id limit 1 on conflict do nothing`);
  const [{ id: place, slug }] = rows("select id,slug from public.dir_places order by slug limit 1"), [owner, other] = rows(`select id,email from public.profiles where role<>'admin' and is_disabled is not true order by id limit 2`).map((p) => ({ ...p, since: "2026-01-01T00:00:00Z" }));
  assert.equal(sql(`select count(*) from public.dir_place_managers where place_id='${place}' and user_id='${owner.id}' and status='active'`), "1");
  const jar = (who, device) => ({ ...who, cookie: `ccr_dir_device=${device}${who?.id ? "; sb-127-auth-token=x" : ""}` });
  const visit = async (metric, device, who) => { const r = await site.call(jar(who, device), "POST", `/api/lugar/${slug}/actividad`, { metric }); assert.equal(r.status, 200, JSON.stringify(r.body)); await site.settle(); return r.body; };
  const counted = () => Number(sql(`select coalesce(sum(count),0) from public.dir_place_activity_daily where place_id='${place}'`)), seen = () => Number(sql(`select count(*) from public.dir_place_activity_seen where place_id='${place}'`));
  const calls = async (f) => { const before = site.state.asked; await f(); return site.state.asked - before; }, waiting = async () => (await ask("select count(*) n from visit_queue"))[0].n;
  /** What the cron of the main Worker does each minute; `later`: after how many minutes. */
  const cron = (later = 0) => site.libs.visitas.drainVisits(db, site.libs.origen.supabaseRpc(process.env), site.libs.origen.sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL), process.env, null, () => Date.now() + later * 60_000);
  /** A day of visits: 12 devices, each one twice, 3 contacts, and the business itself. 15 count. */
  const day = async () => { const people = Array.from({ length: 12 }, () => randomUUID()); for (const p of [...people, ...people]) await visit("view", p); for (const p of people.slice(0, 3)) await visit("whatsapp", p); await visit("view", randomUUID(), owner); await visit("view", randomUUID(), other); };
  const DAY = 16;
  const phone = (who, token = "t".repeat(40), more = {}) => site.call(who, "POST", "/api/push/register", { token, platform: "android", deviceId: "ensayo", appVersion: "1.0.13", locale: "es", ...more }), phones = () => rows("select user_id u,is_active a,last_seen_at s from public.user_push_tokens where token like 'ttt%'");

  const usual = async () => { const n = counted(); await day(); assert.equal(counted() - n, DAY); for (const who of [owner, owner, other]) assert.equal((await phone(who)).status, 200); assert.deepEqual(phones().filter((p) => p.a).map((p) => p.u), [other.id]); };
  await step("El sitio de hoy sobre lo que tiene producción, todo apagado", async () => {
    let n = 0; for (const who of [null, owner, other]) for (const p of ["/api/directorio/search", "/api/marketplace/results", `/api/lugar/${slug}/resenas`, ...(who ? ["/api/saved", "/api/listas", "/api/notifications", "/api/projects", "/api/quotes", "/api/support", "/api/mis-mensajes", "/api/mis-reservas", "/api/direct-chat", "/api/negocio"] : [])]) { const r = await site.call(who, "GET", p); n++; assert.ok(r.status < 500, `${p}: ${r.status}`); }
    await usual(); return `${n} lecturas sin error; visitas y teléfonos se anotan como siempre`;
  });
  const before = shape();
  await step("Con las variables puestas y sin nada aplicado", async () => { process.env.VISITS_D1_WRITE = process.env.PHONE_SEEN_D1 = "1"; const { warn } = console; console.warn = () => {}; assert.equal(await cron(), 0); await usual(); console.warn = warn; process.env.VISITS_D1_WRITE = process.env.PHONE_SEEN_D1 = ""; return "todo sigue contándose en Supabase"; });

  await step(`Aplicar la parte "${part.nombre}" en Supabase`, async () => {
    const dir = `${root}/supabase/migrations/`; for (const n of part.sql) psql(readFileSync(dir + readdirSync(dir).find((f) => f.startsWith(`${pad(n)}_`)), "utf8"), "postgres");
    const now = differ(before, shape()); assert.equal(now.length, 1, now.join("\n")); assert.match(now[0], /^\+ f visits_apply\(/);
    await usual(); const key = (role) => { const r = quiet(() => sql(`set role ${role};select public.visits_apply('[]',now()+interval '1 minute',false)`)); return r !== null; }; assert.deepEqual(["anon", "authenticated", "service_role"].map(key), [false, false, true]);
    return "una función nueva, solo de la llave de servicio, y nada más cambia";
  });
  await until(async () => { process.env.NODE_ENV = "production"; try { await site.libs.origen.supabaseRpc(process.env)("visits_apply", { p_visits: [], p_until: new Date(Date.now() + 60_000).toISOString(), p_write: false }); return true; } catch { return false; } });
  await step("Crear las tablas en D1", async () => {
    const dir = `${root}/cloudflare/d1/datos/migrations/`, files = readdirSync(dir).sort(); for (const f of files) await db.batch(statements(readFileSync(dir + f, "utf8")).map((x) => db.prepare(x)));
    assert.deepEqual([await value("visit_state", "mode"), await value("visit_state", "ready"), await value("phone_seen_state", "scope")], ["off", "0", "off"]); return `${files.length} archivos, todo en apagado`;
  });
  await step("Poner las variables", async () => { process.env.VISITS_D1_WRITE = process.env.PHONE_SEEN_D1 = "1"; await cron(); assert.equal(await value("visit_state", "ready"), "1"); await usual(); assert.equal(await waiting(), 0); return "ready en 1; todavía nada cambia"; });

  const numbers = async () => Object.fromEntries((await ask("select k,cast(v as integer) n from visit_state where k in('same','other','gone')")).map((r) => [r.k, r.n]));
  await step("Comparar", async () => {
    await put("visit_state", "mode", "compare"); const n = counted(); await day(); assert.equal(counted() - n, DAY, "Supabase counts as always");
    if (arg("break", "")) await db.prepare("insert into visit_queue select 'de-nadie|c',at,kind,item,metric,replace(visitor,substr(visitor,1,8),'00000000'),actor,day,1 from visit_queue limit 1").run();
    await cron(11); assert.equal(await waiting(), 0); const r = await numbers(); assert.deepEqual([r.other, r.gone], [0, 0], `other ${r.other}, gone ${r.gone}`); assert.ok(r.same > DAY); assert.equal(counted() - n, DAY, "comparing adds nothing"); return `${r.same} iguales, 0 distintas`;
  });
  await step("Encender las visitas", async () => {
    await put("visit_state", "mode", "on"); const n = counted(), k = seen(), asked = await calls(day); assert.equal(asked, 0); assert.equal(counted(), n); const left = await waiting();
    assert.equal(await calls(() => cron()), 0, "not yet"); assert.equal(await calls(() => cron(11)), 1); assert.equal(await waiting(), 0); assert.equal(counted() - n, DAY); assert.equal(seen() - k, DAY); return `${left} esperaron en D1, 1 viaje, ${DAY} contadas; la del propio negocio, no`;
  });
  await step("Con Supabase caído no se pierde ninguna", async () => {
    const n = counted(), { error } = console; await day(); site.state.cut = true; console.error = () => {}; await cron(11); console.error = error; assert.ok(await waiting() > 0); site.state.cut = false; await put("visit_state", "lease", "0"); await cron(11); assert.equal(await waiting(), 0); assert.equal(counted() - n, DAY); return `${DAY} llegaron después`;
  });
  await step("Encender los teléfonos una vez al día", async () => {
    await put("phone_seen_state", "scope", "on"); sql("delete from public.user_push_tokens where token like 'ttt%'"); await db.prepare("delete from phone_seen").run();
    const first = await calls(() => phone(owner)), again = await calls(async () => { for (let i = 0; i < 5; i++) assert.equal((await phone(owner)).status, 200); }); assert.ok(first > 0); assert.equal(phones().length, 1);
    // Another account in the same phone, another version, and coming back.
    await phone(other); assert.deepEqual(phones().filter((p) => p.a).map((p) => p.u), [other.id]); await phone(owner); assert.deepEqual(phones().filter((p) => p.a).map((p) => p.u), [owner.id]); assert.ok(await calls(() => phone(owner, undefined, { appVersion: "1.0.14" })) >= first);
    assert.equal((await site.call(owner, "DELETE", "/api/push/register", { token: "t".repeat(40) })).status, 200); assert.equal(phones().filter((p) => p.a).length, 0); await phone(owner); assert.equal(phones().filter((p) => p.a).length, 1, "after signing out it is recorded again");
    return `primer arranque ${first} viajes, los otros cinco ${again}`;
  });

  await step("Regresar sin desplegar", async () => {
    await put("visit_state", "mode", "on"); const n = counted(); await day(); await put("visit_state", "mode", "off"); await put("phone_seen_state", "scope", "off"); await cron(); assert.equal(await waiting(), 0, "nothing is held"); assert.equal(counted() - n, DAY); await usual(); assert.equal(await waiting(), 0); return "dos cambios en D1; la cola se vacía sola en un minuto";
  });
  await step("Quitar las variables y deshacer el SQL", async () => {
    process.env.VISITS_D1_WRITE = "0"; await cron(); assert.equal(await value("visit_state", "ready"), "0"); process.env.VISITS_D1_WRITE = process.env.PHONE_SEEN_D1 = "";
    const undo = `${root}/docs/infra/rollback/`; for (const n of [...part.sql].reverse()) psql(readFileSync(undo + readdirSync(undo).find((f) => f.startsWith(`${pad(n)}_`)), "utf8"), "postgres");
    assert.deepEqual(differ(before, shape()), []); await usual(); return "la base queda como antes de la parte";
  });
}
/** The statements of a file of D1: a trigger has some of its own inside. */
function statements(text) {
  const list = []; let one = "";
  for (const whole of text.split("\n")) { if (/^\s*--/.test(whole)) continue; const line = whole.replace(/([\s,;(])--.*$/, "$1"); one += `${line}\n`; if (/;\s*$/.test(line) && (!/^\s*create\s+trigger/i.test(one) || /\bend\s*;\s*$/i.test(one))) { list.push(one.trim()); one = ""; } }
  return [...list, one.trim()].filter((x) => /[^;\s]/.test(x));
}
process.on("SIGINT", () => { down(); process.exit(130); });
try { await run(); console.log("Ensayo completo."); } catch (e) { console.error(`SE DETUVO en: ${at}`); console.error(String(e.stack ?? e).slice(0, 5000), String(e.stderr ?? "").slice(0, 800)); process.exitCode = 1; } finally { quiet(() => site?.close()); await mf?.dispose().catch(() => {}); down(); }
process.exit();
