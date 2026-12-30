// Run: node --test tests/direct-chat/sanciones-d1.test.mjs
// Sanctions in what D1 saves first (docs/infra/sanciones-d1.md): the tables, the trigger and the function of 261 as shipped, 813, 848 and 856 on an in-memory
// Postgres, the routes that moderate and those of the proposals, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test, { before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, client, migration, part, read, sorted, uid } from "./_d1-primero.mjs";
import { ANA, BETO, CARLA, FILES, OPEN, P_BETO, P_CARLA, P_SUSP, SUSP, app, base, call, choose, drain, inD1, many, more, on as copyRequests, pending, rows, rpc, s, send, set as setRequests, sql, start, state, status, whoAsks } from "./_propuestas.mjs";

const V = ["SANCTIONS_D1_SYNC", "SANCTIONS_D1_READ"], ADMIN = uid(9), REASON = "Motivo privado de la sanción"; more.switches.push(...V);
more.source = `;export * as moderation from './src/app/api/admin/moderacion/route';export * as ban from './src/app/api/admin/providers/[id]/moderate/route';export * as reviews from './src/app/api/admin/reviews/route';export * as sanctions from './src/lib/moderation/sanciones-copia';`;
Object.assign(more.stubs, {
  "@/lib/moderation/admin": "export const privateHeaders={},moderationAccess=async()=>globalThis.__who?.id===globalThis.__admin?{db:globalThis.__db}:null,getModerationAdmin=async()=>null;",
  "@/lib/cache/professional-revision": "export const invalidateProfessionalCache=async()=>{},professionalRevision=async()=>'1';", "@/lib/support/soporte-primero": "", "@/lib/support-notify": "export const notifyModerationDecision=async()=>{};", "next/cache": "export const revalidatePath=()=>{},revalidateTag=()=>{},unstable_cache=(f)=>f;",
  "@/lib/admin/read-all-rows": "export const readAllAdminRows=async()=>[],readAdminRowsByIds=async()=>[];",
}); globalThis.__admin = ADMIN;
let withSanctions, without;
before(async () => {
  const pg = new PGlite({ loadDataDir: base.after }), m = migration("261"), table = (n) => part(m, new RegExp(`create table public\\.${n} \\([\\s\\S]*?\\n\\);`)), fn = (n) => part(m, new RegExp(`create function public\\.${n}\\([\\s\\S]*?\\$\\$;`));
  await pg.exec(`create schema auth;create function auth.uid() returns uuid language sql as $$select '${ADMIN}'::uuid$$;create function admin_chat_authorized() returns boolean language sql as 'select true';
   create table reports(id uuid primary key,target_type text,target_id uuid,professional_id uuid,subject_user_id uuid,status text,decision text,decision_reason text,decided_by uuid,updated_at timestamptz,resolved_at timestamptz,resolution text);create table employer_profiles(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,client_id uuid,moderation_status text,moderation_reason text,moderated_at timestamptz,moderated_by uuid);alter table professionals add banned_reason text,add banned_at timestamptz;`);
  for (const t of ["moderation_actions", "moderation_holds", "moderation_photo_holds", "admin_staff_permissions"]) await pg.exec(table(t));
  await pg.exec(`${fn("admin_can_moderate")}${fn("enforce_moderation_write")}${fn("moderate_content")}create trigger moderation_projects before insert or update on projects for each row execute function enforce_moderation_write();create trigger moderation_professionals before insert or update on professionals for each row execute function enforce_moderation_write();
   insert into profiles(id,role,full_name) values('${ADMIN}','admin','Equipo');insert into admin_staff_permissions(user_id,moderation) values('${ADMIN}',true);`);
  for (const [n, how] of [["813", "create"], ["848", "create or replace"]]) await pg.exec(part(migration(n), new RegExp(`${how} function public\\.area_sync_pending[\\s\\S]*?\\nend \\$\\$;`)));
  await pg.exec("grant all on all tables in schema public to service_role;grant usage on schema auth to service_role;"); without = await pg.dumpDataDir("none"); await pg.exec(migration("856")); withSanctions = await pg.dumpDataDir("none"); await pg.close();
});
beforeEach(() => start(withSanctions));

const d1 = () => globalThis.__d1.sql, set = (k, v) => d1().prepare("update copy_state set v=? where area='sanciones' and k=?").run(String(v), k), scope = (v) => set("scope", v), marks = () => d1().prepare("select * from sanction_stops order by id").all();
const copySanctions = (at = Date.now()) => app.syncArea(globalThis.__d1, rpc, "sanciones", HOST, () => at);
const on = async () => { await copyRequests(); V.forEach((k) => { process.env[k] = "1"; }); for (let i = 0; i < 5 && !(await copySanctions(Date.now() + i * 60_000)).complete; i++); set("fresh_at", Date.now()); scope("all"); s.asked.length = 0; };
const moderate = (kind, id, action, who = ADMIN, x = {}) => call(who, "moderation", "POST", { kind, id, action, reason: REASON, ...x });
const ban = (id, action) => whoAsks.run({ id: ADMIN }, async () => (await app.ban.POST(new Request("https://site.test/x", { method: "POST", headers: { origin: "https://site.test" }, body: JSON.stringify({ action, reason: REASON }) }), { params: Promise.resolve({ id }) })).status);
/** Whether D1 took it (Supabase is asked to repeat it) or the usual way did. */
const first = async (go) => { s.asked.length = 0; const r = await go(); return [r.status, s.asked.includes("area_apply")]; };
const VIEWS = ["sanctioned_accounts", "held_content"], same = async (m) => { for (const t of VIEWS) assert.deepEqual(sorted(d1().prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r))), sorted((await many(`select to_jsonb(t) j from ${t} t`)).map((r) => r.j)), `${t} ${m}`); };

test("a sanction and its end are seen at once: from the click D1 accepts nothing, and Supabase answers as always", async () => {
  const expected = {};
  for (const mode of ["off", "on"]) {
    const out = expected[mode] = []; const note = async (go) => { const [st, d] = await first(go); out.push(st); return d; };
    await start(withSanctions); if (mode === "on") await on(); const { proposalId } = await send(BETO), c = (await send(CARLA)).proposalId, free = mode === "on";
    assert.equal(await note(() => send(BETO, OPEN, { price: 7 })), free);
    // The client.
    assert.equal((await moderate("account", ANA, "restrict")).status, 200); if (free) set("fresh_at", Date.now()); assert.equal(await note(() => choose(ANA, proposalId)), false); assert.equal((await status()).status, "open"); if (free) assert.equal(d1().prepare("select status from projects where id=?").get(OPEN).status, "open");
    assert.equal((await moderate("account", ANA, "unrestrict")).status, 200);
    // What they published.
    assert.equal((await moderate("project", OPEN, "hide")).status, 200); assert.equal(await note(() => choose(ANA, proposalId)), false); assert.equal((await moderate("project", OPEN, "restore")).status, 200);
    // The professional, by the two doors.
    assert.equal(await ban(P_BETO, "ban"), 200); assert.equal(await note(() => send(BETO, OPEN, { price: 8 })), false); assert.equal(await ban(P_BETO, "unban"), 200);
    assert.equal((await moderate("professional", P_BETO, "hide")).status, 200); assert.equal(await note(() => send(BETO, OPEN, { price: 9 })), false); assert.equal((await moderate("professional", P_BETO, "restore")).status, 200);
    assert.equal(await note(() => send(BETO, OPEN, { price: 10 })), false); if (free) { d1().exec("delete from sanction_stops"); set("fresh_at", Date.now()); }
    assert.equal(await note(() => send(BETO, OPEN, { price: 11 })), free); assert.equal(await note(() => choose(ANA, c)), free); assert.equal((await status()).pro, P_CARLA);
    if (free) { await copySanctions(); await same(mode); }
  }
  assert.deepEqual(expected.on, expected.off); assert.deepEqual(expected.off, [200, 500, 500, 403, 403, 200, 200, 200]);
});

test("the mark is there before the sanction, and lasts until the copy has it", async () => {
  await on(); let seen; const { rpc: real } = globalThis.__db; globalThis.__db.rpc = async (n, a) => { if (n === "moderate_content") seen = marks().map((m) => m.id); return real(n, a); };
  await moderate("account", ANA, "restrict"); assert.deepEqual(seen, [ANA]); await ban(P_BETO, "ban"); assert.deepEqual(seen, [ANA, BETO, P_BETO].sort()); await call(ADMIN, "reviews", "PATCH", { id: uid(70), action: "hide", reason: REASON }); assert.ok(seen.includes(uid(70))); assert.ok(marks().every((m) => m.until > Date.now() + 9 * 60_000));
  assert.ok(app.sanctions.MARCA_MS > app.sanctions.EDAD_MS * 2); const was = marks().length; await moderate("account", ANA, "warn"); assert.equal(marks().length, was);
  // Whatever way the number was written; and the copy is brought up to date with the sanction, without waiting for the minute.
  await start(withSanctions); await on(); assert.equal((await moderate("project", OPEN.toUpperCase(), "hide")).status, 200); assert.deepEqual(marks().map((m) => m.id), [OPEN]); await same("after moderating");
  await app.sanctions.marcarSancion(globalThis.__db, "job", "ABCDEF01-0000-4000-8000-000000000000"); assert.ok(marks().some((m) => m.id.startsWith("abcdef01")));
  // The copy did not get it (the refresh failed): the mark decides alone.
  await start(withSanctions); await on(); const { proposalId } = await send(BETO); s.down = true; await app.sanctions.marcarSancion(globalThis.__db, "account", ANA); s.down = false; assert.equal(d1().prepare("select count(*) n from sanctioned_accounts where id=?").get(ANA).n, 0); set("fresh_at", Date.now()); assert.deepEqual(await first(() => choose(ANA, proposalId)), [200, false]);
});

test("D1 does not confirm the mark, or it is not known whose the profile is: the sanction is not saved, and it is said", async () => {
  await on(); globalThis.__d1.down = true; assert.equal((await moderate("account", ANA, "restrict")).status, 503); assert.equal(await ban(P_BETO, "ban"), 503); assert.equal((await call(ADMIN, "reviews", "PATCH", { id: uid(70), action: "hide", reason: REASON })).status, 503); assert.ok(!s.asked.includes("moderate_content")); globalThis.__d1.down = false;
  const { from } = globalThis.__db; globalThis.__db.from = (t) => (t === "professionals" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) } : from(t)); assert.equal(await ban(P_BETO, "ban"), 503); globalThis.__db.from = from; assert.equal(await ban(P_BETO, "ban"), 200);
  // Off, or without the Worker or 0042, moderating never depends on D1.
  await start(withSanctions); globalThis.__d1.down = true; assert.equal((await moderate("account", ANA, "restrict")).status, 200); assert.deepEqual(marks(), []);
  await start(withSanctions, FILES.filter((f) => !f.startsWith("0042"))); V.forEach((k) => { process.env[k] = "1"; }); assert.equal((await moderate("account", ANA, "restrict")).status, 200);
});

test("given outside of the site it is seen in a minute, three at the most", async () => {
  await on(); const { proposalId } = await send(BETO); assert.deepEqual(marks(), []);
  await sql(`insert into moderation_restrictions values('${ANA}','x',now()+interval '2 days',now(),'${ADMIN}')`); await copySanctions(); set("fresh_at", Date.now()); assert.deepEqual(await first(() => choose(ANA, proposalId)), [500, false]);
  // The copy stopped: after three minutes nothing is accepted by D1.
  await sql("delete from moderation_restrictions"); await copySanctions(); set("fresh_at", Date.now() - app.sanctions.EDAD_MS - 1000); assert.deepEqual(await first(() => send(BETO, OPEN, { price: 3 })), [200, false]); set("fresh_at", Date.now()); assert.deepEqual(await first(() => send(BETO, OPEN, { price: 4 })), [200, true]);
});

test("any doubt goes the usual way", async () => {
  await on(); let price = 10; const free = async (yes, m) => assert.deepEqual(await first(() => send(BETO, OPEN, { price: ++price })), [200, yes], m); await free(true, "clean");
  for (const [k, bad, good] of [["schema", "2", "1"], ["source", "other.supabase.co", HOST], ["complete", "0", "1"], ["hold", "5", "0"], ["scope", "off", "all"], ["scope", "", "all"], ["fresh_at", Date.now() - 181_000, Date.now()]]) { set(k, bad); await free(false, k); set(k, good); await free(true, k); }
  const put = (id, until, banned) => { d1().prepare("delete from sanctioned_accounts where id=?").run(BETO); if (id) d1().prepare("insert into sanctioned_accounts values(?,'',0,0,?,?,?)").run(`["${id}"]`, id, until, banned); };
  const at = (seconds) => new Date(Date.now() + seconds * 1000).toISOString().replace("Z", "+00:00");
  for (const [until, banned, yes] of [[at(3600), 0, false], [at(-1), 0, false], [at(-120), 0, true], ["infinity", 0, false], [null, 1, false], [at(-120), 1, false], [null, 0, false]]) { put(BETO, until, banned); await free(yes, `${until} ${banned}`); } put();
  // A sanction of somebody else, or on something else, is of nobody here.
  d1().exec(`insert into sanctioned_accounts values('["o"]','',0,0,'${CARLA}',null,1);insert into held_content values('["o"]','',0,0,'job','${OPEN}'),('["p"]','',0,0,'project','${uid(500)}');insert into sanction_stops values('${CARLA}',9e15),('${BETO}',1)`); await free(true, "others");
  d1().exec(`insert into held_content values('["q"]','',0,0,'project','${OPEN}')`); await free(false, "held"); d1().exec("delete from held_content"); d1().prepare("insert or replace into sanction_stops values(?,9e15)").run(OPEN); await free(false, "content mark");
  delete process.env[V[1]]; await free(true, "off: as without this"); process.env[V[1]] = "1"; process.env.NEXT_PUBLIC_SUPABASE_URL = "x'y"; assert.equal(app.sanctions.sinSancion("?1"), " and 0"); process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${HOST}`;
});

test("the copy only says who and until when: never a reason, and only the service reads it", async () => {
  await on(); await sql(`insert into moderation_restrictions values('${ANA}','${REASON}',now()+interval '1 day',now(),'${ADMIN}');insert into moderation_holds values('project','${OPEN}','${ANA}','{"allow_direct_contact":true}','${REASON}',true),('project','${uid(103)}','${ANA}','{}','${REASON}',false)`); await copySanctions(); await same("sql");
  assert.deepEqual(d1().prepare("select id,banned from sanctioned_accounts order by id").all().map((r) => [r.id, r.banned]), [[ANA, 0], [SUSP, 1]]); assert.deepEqual(d1().prepare("select kind,id from held_content").all().map((r) => [r.kind, r.id]), [["project", OPEN]]);
  const dump = JSON.stringify([...VIEWS, "sanction_stops"].map((t) => d1().prepare(`select * from ${t}`).all())); assert.ok(!dump.includes(REASON) && !dump.includes(ADMIN) && !dump.includes("allow_direct"));
  for (const t of VIEWS) { const spec = Object.keys(app.TABLES[t]).sort(); assert.deepEqual((await many("select column_name c from information_schema.columns where table_name=$1", [t])).map((r) => r.c).sort(), spec); assert.deepEqual(d1().prepare("select name from pragma_table_info(?)").all(t).map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), spec); assert.deepEqual((await many("select distinct grantee g from information_schema.role_table_grants where table_name=$1 and grantee<>'postgres'", [t])).map((r) => r.g), ["service_role"]); }
  // Whoever is refused gets the same answer as anyone whose request cannot be saved.
  const { proposalId } = await send(CARLA), r = await choose(ANA, proposalId); assert.ok(!JSON.stringify(r).includes(REASON)); assert.equal((await moderate("account", CARLA, "restrict", BETO)).status, 403); assert.ok(!marks().some((m) => m.id === CARLA));
  // One file looks at the copy, and it can only answer yes.
  const files = execFileSync("grep", ["-rlE", "sanctioned_accounts|held_content|sanction_stops", "src"], { encoding: "utf8" }).trim().split("\n").sort(); assert.deepEqual(files, ["src/lib/data-d1/areas.ts", "src/lib/data-d1/tables.ts", "src/lib/moderation/sanciones-copia.ts"]);
  const text = readFileSync("src/lib/moderation/sanciones-copia.ts", "utf8"); assert.ok(!/\.(all|first)\(|\.first</.test(text));
  // Every route that moderates leaves its mark.
  const routes = execFileSync("grep", ["-rl", "moderate_content\"", "src/app"], { encoding: "utf8" }).trim().split("\n"); assert.equal(routes.length, 3); for (const f of routes) assert.match(read(f), /await marcarSancion\(/);
});

test("saved in D1 and sanctioned before reaching Supabase: Supabase refuses it, and it leaves D1", async () => {
  await on(); const { proposalId } = await send(CARLA); s.slow = { before: () => sql(`insert into moderation_restrictions values('${ANA}','x',now()+interval '1 day',now(),'${ADMIN}')`) }; assert.equal((await choose(ANA, proposalId)).status, 500); assert.equal((await status()).status, "open"); assert.deepEqual(pending(), []); assert.equal(d1().prepare("select status from projects where id=?").get(OPEN).status, "open"); assert.deepEqual((await rows()).map((r) => r.status), ["pending"]);
});

test("856: a sanction without its note is not saved, twice is refused, undoing it leaves nothing, and without it nothing changes", async () => {
  await on(); await sql("alter table area_sync_log add constraint no check(area<>'sanciones') not valid"); assert.equal((await moderate("account", ANA, "restrict")).status, 409); assert.equal(Number((await many("select count(*) n from moderation_restrictions"))[0].n), 0); await sql("alter table area_sync_log drop constraint no");
  // A new, a changed and a deleted profile.
  await sql(`insert into profiles(id) values('${uid(6)}');insert into professionals(id,profile_id,is_banned) values('${uid(16)}','${uid(6)}',true)`); await copySanctions(); await same("insert"); await sql(`delete from professionals where id='${uid(16)}'`); await copySanctions(); await same("delete"); await sql(`update moderation_restrictions set expires_at=now();delete from profiles where id='${SUSP}'`); await copySanctions(); await same("gone"); assert.deepEqual(d1().prepare("select * from sanctioned_accounts").all(), []);
  await s.pg.exec("reset role"); await assert.rejects(s.pg.exec(migration("856"))); await s.pg.exec("rollback"); await s.pg.exec(read("docs/infra/rollback/856_sanction_copies.sql")); await s.pg.exec("set role service_role");
  assert.deepEqual((await many("select (select count(*) from pg_trigger where tgname like 'area_sync_sanction%')::int t,(select count(*) from pg_class where relname in('sanctioned_accounts','held_content'))::int v,(select count(*) from area_sync_tables where area='sanciones')::int a,(select count(*) from area_sync_state where area='sanciones')::int s"))[0], { t: 0, v: 0, a: 0, s: 0 });
  await start(without); await copyRequests(); V.forEach((k) => { process.env[k] = "1"; }); scope("all"); await copySanctions(); assert.deepEqual(await first(() => send(BETO)), [200, false]); assert.equal((await moderate("account", ANA, "restrict")).status, 200);
});

test("the deployment carries the variables, and it is on its list", () => {
  for (const v of V) assert.match(read(".github/workflows/cloudflare-compatibility.yml"), new RegExp(`${v}: \\$\\{\\{ vars\\.${v} \\}\\}`)); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"SANCTIONS"/); assert.match(read("scripts/data-d1/compare.mjs"), /"856_sanction_copies"[\s\S]*"0042_sanctions"/);
});
