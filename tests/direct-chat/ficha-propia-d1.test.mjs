// Run: node --test tests/direct-chat/ficha-propia-d1.test.mjs
// Whether the own account and professional rows changed, from D1 (docs/infra/ficha-propia-d1.md): 808, 813, 848 and 918 as shipped on an in-memory Postgres, the
// real D1 tables on SQLite, the real copy and the real routes. Only the door of the session is invented here: `open` is what gateway.ts says of an account it
// confirmed in D1; the real door is in sesion-en-d1.test.mjs, and the browser in cuenta-sin-repetir.test.mjs. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { readFileSync, readdirSync, statSync } from "node:fs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, read, uid } from "./_d1-primero.mjs";

const ANA = uid(1), LUIS = uid(2), PRO = uid(80), V = ["OWN_ROWS_D1_SYNC", "OWN_ROWS_D1_READ"];
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};
const app = await bundler({ "@/lib/session/gateway": "export const knownPerson=async()=>{globalThis.__doors.push('known');const p=globalThis.__person;return p&&(p.open?{id:p.id,open:true}:{id:p.id,live:{id:p.id}});};export const livePerson=async()=>{globalThis.__doors.push('live');return globalThis.__person&&{id:globalThis.__person.id};};export const readingPerson=knownPerson,knownSession=async()=>null;",
  "@/lib/direct-chat/hilo-objeto": "export const cambiandoHilosDe=(a,b,w)=>w();", "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__later.push(p);};" })(`export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';
 export * as cuenta from './src/app/api/me/profile/route';export * as ficha from './src/app/api/me/professional/route';`);

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,email text,full_name text,phone text,cedula text,avatar_url text,confirmaciones_de_lectura boolean,is_disabled boolean not null default false);
   create table professionals(id uuid primary key,profile_id uuid unique not null references profiles(id) on delete cascade,business_name text,verification_status text,whatsapp text,bio text);`);
  const done = new Set(); for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(app.AREAS, area)) if (!done.has(t)) { done.add(t); await pg.exec(`create table ${t}(${Object.keys(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`); }
  await pg.exec(migration("808")); await pg.exec(part(migration("813"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/)); await pg.exec(migration("848"));
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("918")); await pg.exec(`grant all on profiles,professionals to service_role;
   insert into profiles(id,email,full_name,phone,cedula) values('${ANA}','ana@correo.cr','Ana Mora','88887777','101110111'),('${LUIS}','luis@correo.cr','Luis Rojas','86665555','202220222');
   insert into professionals(id,profile_id,business_name,verification_status,whatsapp) values('${PRO}','${LUIS}','Taller Luis','pending','86665555');`);
  const dump = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dump };
})();

// After D1 fails nobody asks it for a while: each test begins later than that.
const realNow = Date.now; let later = 0; Date.now = () => realNow() + later;
let s; const many = async (sql, args) => (await s.pg.query(sql, args)).rows, rpc = async (name, a) => { const r = await client(s, "cron", null).rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
const sql = (text, ...args) => globalThis.__d1.sql.prepare(text), set = (k, v) => sql("insert into copy_state(area,k,v) values('propia',?,?) on conflict(area,k) do update set v=excluded.v").run(k, String(v)), state = (k) => sql("select v from copy_state where area='propia' and k=?").get(k)?.v;
/** get_my_profile and get_my_professional (047, 780): the row of the person of the session. */
const session = () => ({ ...client(s, "db", null), rpc: (name) => {
  const table = { get_my_profile: ["profiles", "id"], get_my_professional: ["professionals", "profile_id"] }[name], q = { maybeSingle: () => q, then: (ok, no) => (async () => { s.asked.push(`db:${name}`); if (s.down) return { data: null, error: { message: "down" } }; return { data: (await many(`select to_jsonb(t) j from ${table[0]} t where ${table[1]}=$1`, [globalThis.__person.id]))[0]?.j ?? null, error: null }; })().then(ok, no) };
  return q;
} });
const start = async (dir = base.after, files = ["0001_areas", "0061_own_rows"]) => {
  later += 600_000; await s?.pg.close(); s = { pg: new PGlite({ loadDataDir: dir }), asked: [] }; await s.pg.exec("set timezone='UTC'"); globalThis.__d1 = d1(files); globalThis.__db = client(s, "cron", null); globalThis.__session = session; globalThis.__person = null; globalThis.__doors = []; globalThis.__later = [];
  for (const v of V) delete process.env[v];
};
const minute = async () => assert.equal((await app.syncArea(globalThis.__d1, rpc, "propia", HOST)).reason, undefined);
const on = async (scope = "all") => {
  process.env[V[0]] = "1"; for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "propia", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  process.env[V[1]] = "1"; set("fresh_at", Date.now()); set("scope", scope); s.asked.length = 0;
};
const as = (id, open = true) => { globalThis.__person = id && { id, open }; };
const get = async (route, query = "", rev) => { s.asked.length = globalThis.__doors.length = 0; const r = await app[route].GET(new Request(`https://site.test/api/me/x?${query}${rev ? `&rev=${rev}` : ""}`)); return { status: r.status, ...(await r.json()) }; };
const whole = (rev) => get("ficha", "campos=cuenta", rev), patch = async (route, body) => (await app[route].PATCH(new Request("https://site.test/api/me/x", { method: "PATCH", headers: { origin: "https://site.test", "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(body) }))).status;
const LOS_DOS = [["client", ANA], ["professional", LUIS]], ROWS = ["db:get_my_professional", "db:get_my_profile"];
beforeEach(() => start()); after(() => s.pg.close());

test("nothing of what the rows say is in D1, and the three lists of columns are the same", async () => {
  await on(); assert.deepEqual(Object.keys(app.TABLES.own_row_stamps), ["id", "rev"]); assert.deepEqual((await many("select column_name c from information_schema.columns where table_name='own_row_stamps' order by 1")).map((r) => r.c), ["id", "rev"]);
  const kept = sql("select * from own_row_stamps").all(); assert.equal(kept.length, 2); for (const r of kept) assert.match(r.rev, /^[0-9a-f]{32}$/); const all = JSON.stringify(kept); for (const x of ["correo", "8888", "8666", "101110111", "Ana", "Taller"]) assert.ok(!all.includes(x), x);
  assert.notEqual(kept[0].rev, kept[1].rev, "written by the same transaction, two accounts do not share it");
});

test("off, in every way of being off: the same answers and questions as today", async () => {
  for (const [, id] of LOS_DOS) {
    await start(); as(id); const today = [await whole(), await get("cuenta"), await get("ficha")]; assert.ok(!today.some((r) => "rev" in r)); assert.equal(globalThis.__d1.queries, 0, "D1 is not touched");
    for (const how of [() => {}, () => { process.env[V[0]] = "1"; }, () => { process.env[V[1]] = "1"; delete process.env[V[0]]; }]) { how(); assert.deepEqual([await whole("a".repeat(32)), await get("cuenta"), await get("ficha")], today); assert.deepEqual(globalThis.__doors, ["live"]); assert.equal(globalThis.__d1.queries, 0); }
    await on("off"); const r = await whole(sql("select rev from own_row_stamps where id=?").get(id).rev); assert.deepEqual(r, today[0]); assert.deepEqual(s.asked.sort(), ROWS);
  }
});

test("on: read once, and nothing is asked while it does not change, for the two kinds of account", async () => {
  await on(); for (const [kind, id] of LOS_DOS) {
    as(id); const first = await whole(); assert.deepEqual(s.asked.sort(), ROWS); assert.equal(first.profile.id, id); assert.equal(first.professional?.id ?? null, kind === "client" ? null : PRO);
    for (const r of [await whole(first.rev), await get("cuenta", "", first.rev), await get("ficha", "", first.rev)]) { assert.deepEqual(r, { status: 200, igual: true }, kind); assert.deepEqual(s.asked, []); assert.deepEqual(globalThis.__doors, ["known"]); }
    assert.notEqual((await whole("f".repeat(32))).igual, true);
  }
  // Supabase down: whoever already has them is not told of a failure.
  as(ANA); const { rev } = await whole(); s.down = true; assert.equal((await whole(rev)).igual, true); assert.equal((await whole()).status, 503);
});

test("whoever saves sees it in the next question, also on another device; and a second reading costs nothing", async () => {
  await on(); for (const [, id] of LOS_DOS) for (const values of [{ full_name: "Otro Nombre" }, { phone: "87776666" }, { avatar_url: "https://foto/x" }, { confirmaciones_de_lectura: false }]) {
    as(id); const { rev } = await whole(); assert.equal(await patch("cuenta", { values }), 200); const r = await whole(rev); assert.equal(r.igual, undefined); for (const [k, v] of Object.entries(values)) assert.equal(r.profile[k], v); assert.notEqual(r.rev, rev); assert.equal((await whole(r.rev)).igual, true);
  }
  as(LUIS); for (const values of [{ business_name: "Taller Nuevo" }, { whatsapp: "85554444" }, { bio: "x" }]) { const { rev } = await whole(); assert.equal(await patch("ficha", { id: PRO, values }), 200); const r = await whole(rev); for (const [k, v] of Object.entries(values)) assert.equal(r.professional[k], v); assert.equal((await whole(r.rev)).igual, true); }
});

test("a change that cannot be copied leaves the answer to Supabase", async () => {
  await on(); as(LUIS); const { rev } = await whole(), real = globalThis.__db.rpc; globalThis.__db.rpc = async () => ({ data: null, error: { message: "down" } });
  assert.equal(await patch("ficha", { id: PRO, values: { bio: "nueva" } }), 200); globalThis.__db.rpc = real; assert.notEqual(state("hold"), "0"); const r = await whole(rev); assert.equal(r.professional.bio, "nueva"); assert.equal("rev" in r, false); await minute(); assert.notEqual((await whole(rev)).igual, true); assert.equal((await whole((await whole()).rev)).igual, true);
});

test("the rows are never older than their mark: changed between the two, the next question gives them again", async () => {
  await on(); as(ANA); const batch = globalThis.__d1.batch; let once = true; globalThis.__d1.batch = async (l) => { const r = await batch(l); if (once) { once = false; await s.pg.exec(`update profiles set full_name='En medio' where id='${ANA}'`); } return r; };
  const r = await whole(); globalThis.__d1.batch = batch; assert.equal(r.profile.full_name, "En medio"); await minute(); const next = await whole(r.rev); assert.equal(next.igual, undefined); assert.equal(next.profile.full_name, "En medio");
});

test("every change of any path makes another mark, and one account does not move the other", async () => {
  await on(); const marks = () => Object.fromEntries(sql("select id,rev from own_row_stamps").all().map((r) => [r.id, r.rev]));
  for (const [what, id, q] of [["phone", ANA, `update profiles set phone='1' where id='${ANA}'`], ["the same value again", ANA, `update profiles set phone='1' where id='${ANA}'`], ["verified", LUIS, `update professionals set verification_status='verified' where id='${PRO}'`], ["now a professional", ANA, `insert into professionals(id,profile_id) values('${uid(81)}','${ANA}')`], ["not any more", ANA, `delete from professionals where id='${uid(81)}'`]]) {
    const was = marks(); await s.pg.exec(q); await minute(); const now = marks(), other = id === ANA ? LUIS : ANA; assert.notEqual(now[id], was[id], what); assert.equal(now[other], was[other], what);
    assert.deepEqual(Object.entries(now).sort(), (await many("select id,rev from own_row_stamps")).map((r) => [r.id, r.rev]).sort(), what);
  }
  await s.pg.exec(`insert into profiles(id) values('${uid(5)}')`); await minute(); assert.ok(marks()[uid(5)]); await s.pg.exec(`delete from profiles where id='${LUIS}'`); await minute(); assert.equal(marks()[LUIS], undefined, "a deleted account");
});

test("another account, nobody, one that D1 did not confirm open: never told that nothing changed", async () => {
  await on(); const rev = (id) => sql("select rev from own_row_stamps where id=?").get(id).rev; as(ANA); let r = await get("ficha", `campos=cuenta&id=${LUIS}&userId=${LUIS}`, rev(LUIS)); assert.equal(r.igual, undefined); assert.equal(r.profile.id, ANA); assert.equal(r.professional, null); r = await get("cuenta", "", rev(LUIS)); assert.equal(r.profile.id, ANA);
  as(null); for (const x of [await whole(rev(ANA)), await get("cuenta", "", rev(ANA)), await get("ficha", "", rev(ANA))]) { assert.equal(x.status, 401); assert.equal(x.igual, undefined); } assert.deepEqual(s.asked, []);
  as(ANA, false); r = await whole(rev(ANA)); assert.equal(r.profile.id, ANA); assert.equal("rev" in r, false); assert.deepEqual(globalThis.__doors, ["known"], "confirmed once, as today"); assert.deepEqual(s.asked.sort(), ROWS);
  // The accounts server says no while D1 still said yes: nothing is given.
  as(ANA); await whole(); const mine = globalThis.__person; Object.defineProperty(globalThis, "__person", { configurable: true, get: () => (globalThis.__doors.includes("live") ? null : mine), set() {} }); r = await whole("0".repeat(32)); delete globalThis.__person; assert.equal(r.status, 401); assert.equal(r.profile, undefined);
});

test("old, held, incomplete, of another database, unknown, slow or down, and without 0061: Supabase answers", async () => {
  await on(); as(LUIS); const { rev } = await whole(), falls = async (m) => { const r = await whole(rev); assert.equal(r.igual, undefined, m); assert.equal(r.professional.id, PRO, m); assert.deepEqual(s.asked.sort(), ROWS, m); };
  set("fresh_at", Date.now() - 200_000); await falls("3 minutes"); set("fresh_at", Date.now()); assert.equal((await whole(rev)).igual, true); set("hold", Date.now() + 1e6); await falls("held"); set("hold", 0); set("complete", 0); await falls("incomplete"); set("complete", 1); set("source", "x"); await falls("source"); set("source", HOST); set("scope", "off"); await falls("off, at once"); set("scope", "all"); assert.equal((await whole(rev)).igual, true);
  const batch = globalThis.__d1.batch; globalThis.__d1.batch = async (l) => { await new Promise((ok) => setTimeout(ok, 1200)); return batch(l); }; const t = realNow(); await falls("slow"); assert.ok(realNow() - t < 1100); await new Promise((ok) => setTimeout(ok, 600)); /* the slow one ends here */ globalThis.__d1.batch = batch;
  sql("delete from own_row_stamps where id=?").run(LUIS); await falls("unknown"); globalThis.__d1.down = true; await falls("down");
  await start(base.after, ["0001_areas"]); for (const v of V) process.env[v] = "1"; as(LUIS); await falls("without 0061");
});

test("comparing: Supabase answers, and it is counted whether the mark was right, without saying whose", async () => {
  await on("compare"); as(ANA); const first = await whole(), again = await whole(first.rev), n = async (what) => { await Promise.all(globalThis.__later.splice(0)); return sql("select n from own_row_checks where what=?").get(what)?.n ?? 0; }; assert.deepEqual(again, first); assert.ok(first.rev); assert.equal(await n("igual"), 1);
  await s.pg.exec(`update profiles set phone='2' where id='${ANA}'`); const r = await whole(first.rev); assert.equal(r.profile.phone, "2"); const waiting = Promise.all(globalThis.__later.splice(0)); await minute(); await waiting; assert.equal(await n("tarde"), 1);
  await s.pg.exec("alter table profiles disable trigger area_sync_own_change"); await s.pg.exec(`update profiles set phone='3' where id='${ANA}'`); const { rev } = await whole(); await n("igual"); await whole(rev); assert.equal(await n("distinta"), 1); assert.deepEqual(Object.keys(sql("select * from own_row_checks").get()).sort(), ["day", "n", "what"]);
});

test("a note that fails does not stop somebody from registering, and stops a change that would not be seen", async () => {
  await on(); await s.pg.exec("alter table area_sync_log add constraint broken check(area<>'propia')"); await s.pg.exec(`insert into profiles(id) values('${uid(6)}')`); await assert.rejects(s.pg.exec(`update profiles set phone='z' where id='${ANA}'`), /broken/); await assert.rejects(s.pg.exec(`update professionals set bio='z' where id='${PRO}'`), /broken/);
});

test("only the service reads the view; without its variable nothing is noted; undoing 918 leaves it all as it was", async () => {
  await s.pg.exec(`update profiles set phone='9' where id='${ANA}'`); assert.equal(Number((await many("select count(*) n from area_sync_log where area='propia'"))[0].n), 0);
  for (const role of ["anon", "authenticated"]) assert.deepEqual((await many(`select has_table_privilege('${role}','own_row_stamps','select') a,has_function_privilege('${role}','area_sync_note_own()','execute') b`))[0], { a: false, b: false });
  assert.deepEqual((await many("select has_table_privilege('service_role','own_row_stamps','select') a,has_table_privilege('service_role','own_row_stamps','update') b"))[0], { a: true, b: false });
  const shape = () => many("select p.oid::regprocedure::text n,md5(prosrc) h,coalesce(proacl::text,'') a from pg_proc p where pronamespace='public'::regnamespace union all select tgrelid::regclass||'.'||tgname,'','' from pg_trigger where not tgisinternal union all select viewname,'','' from pg_views where schemaname='public' union all select 'area '||area,'','' from area_sync_state union all select 'table '||tbl,'','' from area_sync_tables order by 1");
  await s.pg.exec(read("docs/infra/rollback/918_own_row_stamps.sql")); const undone = await shape(); await start(base.before); assert.deepEqual(undone, await shape());
  globalThis.__d1.sql.exec(read("docs/infra/rollback/d1_0061_own_rows.sql")); assert.equal(sql("select count(*) n from copy_state where area='propia'").get().n, 0);
});

test("every place that writes these rows refreshes the mark, and the switches travel in the deploy", () => {
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } }; walk("src");
  const text = (f) => readFileSync(f, "utf8"), writers = files.filter((f) => /from\(\s*["'](?:profiles|professionals)["']\s*\)\s*\.(?:update|upsert|insert|delete)\(/.test(text(f))).sort();
  // Seen in the copy of the minute: what the team corrects on other people's rows, an address that is set free, and where an account came from (no screen shows it).
  const minute = ["src/app/api/attribution/claim/route.ts", "src/app/api/admin/categories/route.ts", "src/lib/auth/reconcile-profile-email.ts", "src/lib/moderation/foto-de-caso.ts"];
  // Whoever calls these does it.
  const caller = { "src/lib/asistente/flujos/cuenta/servidor.ts": "refrescarPerfiles", "src/lib/asistente/tools/crear/configurar_perfil.ts": "refrescarPerfiles", "src/lib/verification/account-identity.ts": null, "src/lib/verification/profile-name.ts": null };
  assert.ok(writers.length > 15); for (const f of writers) if (!minute.includes(f)) { if (f in caller) { if (caller[f]) assert.match(text(f), new RegExp(caller[f]), f); } else assert.match(text(f), /["']propia["']/, `${f}: a new place must refresh "propia" (docs/infra/ficha-propia-d1.md)`); }
  assert.match(text("src/lib/asistente/tools/crear/_comun.ts"), /refreshAreas\([^)]*'propia'\)/);
  for (const f of files.filter((x) => /syncOfficialProfileName\(|syncProfessionalVerificationFromAccount\(/.test(text(x)) && !(x in caller))) assert.match(text(f), /["']propia["']/, f);
  for (const f of ["horario-de-atencion", "pro/appointment-schedule", "pro/company-portfolio"]) assert.match(text(`src/app/api/${f}/route.ts`), /["']propia["']/, f);
  for (const v of V) assert.ok(read(".github/workflows/cloudflare-compatibility.yml").includes(`${v}: \${{ vars.${v} }}`)); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"OWN_ROWS"/);
  // Loaded only with its variables.
  assert.deepEqual(files.filter((f) => /own-stamp"/.test(text(f))), ["src/lib/session/own-rows.ts"]); assert.match(text("src/lib/session/own-rows.ts"), /await import\("@\/lib\/session\/own-stamp"\)/);
});
