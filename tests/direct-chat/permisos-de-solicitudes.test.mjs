// Run: node --test tests/direct-chat/permisos-de-solicitudes.test.mjs
// 941 and 942 over the grants and the policies of 010, 175 and 650, on an in-memory Postgres: what the session of an account reads and writes of a request.
// Without 845 to 940, as in production. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migration, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, P_LUIS] = [1, 2, 12].map(uid), REQ = uid(101), pg = new PGlite(), undo = (n) => readFileSync(`docs/infra/rollback/${n}.sql`, "utf8");
after(() => pg.close());
const part = (n, re) => { const m = migration(n).match(re); assert.ok(m, `${n} ${re}`); return m.join("\n"); };
await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;grant usage on schema auth to public;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.who',true),'')::uuid $$;create function uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
 create table profiles(id uuid primary key);create table professionals(id uuid primary key,profile_id uuid);grant select on professionals to authenticated;
 ${part("011", /CREATE TABLE IF NOT EXISTS public\.projects \([\s\S]*?\n\);/)}
 ${part("024", /ALTER TABLE public\.projects[\s\S]*?;/g)}
 alter table projects enable row level security;alter table projects add client_identity_status text,add archived_by_client boolean,add for_someone_else boolean,add beneficiary_is_minor boolean,add client_phone_snapshot text;
 ${part("010", /CREATE POLICY "Clients can (?:insert|view|update)[\s\S]*?;/g)}
 grant all on projects to anon,authenticated,service_role;`);
await pg.exec(migration("175"));
await pg.exec(`${part("650", /alter table public\.projects\n[\s\S]*?;/)}${part("650", /grant select[\s\S]*?;/)}${part("650", /drop policy if exists "Open projects[\s\S]*?\n {2}\);/)}
 insert into profiles values('${ANA}'),('${LUIS}');insert into professionals values('${P_LUIS}','${LUIS}');
 insert into projects(id,client_id,title,description,status,photo_urls,guided_answers) values('${REQ}','${ANA}','Fuga','Texto','open','{https://x/1.jpg}','{"issue":"leak"}')`);

/** What a session gets: the rows, or the code of the refusal. */
const as = async (who, sql) => { await pg.exec(`set app.who='${who ?? ""}';set role ${who ? "authenticated" : "anon"}`); try { const r = await pg.query(sql); return r.rows.length || r.affectedRows || 0; } catch (e) { return e.code; } finally { await pg.exec("reset role"); } };
const NEW = `insert into projects(client_id,title,description) values('${ANA}','x','y')`, PUBLIC = "select id,title,status,contact_mode,accepted_professional_id from projects", DENIED = "42501";

test("the photos and the answers are not read with a session; the rest is read as before; undone and applied again", async () => {
  for (const who of [ANA, LUIS]) assert.equal(await as(who, "select photo_urls,guided_answers from projects"), 1);
  for (let i = 0; i < 2; i++) {
    await pg.exec(migration("941"));
    for (const who of [ANA, LUIS, null]) for (const c of ["photo_urls", "guided_answers", "client_phone_snapshot", "*"]) assert.equal(await as(who, `select ${c} from projects`), DENIED, `${who} ${c}`);
    for (const who of [ANA, LUIS]) assert.equal(await as(who, PUBLIC), 1);
    assert.equal(await as(ANA, NEW), 1, "941 alone does not touch writing"); await pg.exec("delete from projects where title='x'");
    if (!i) { await pg.exec(undo("941_request_details")); assert.equal(await as(LUIS, "select photo_urls,guided_answers from projects"), 1); }
  }
});

test("a request is written only by the service; undone and applied again", async () => {
  for (let i = 0; i < 2; i++) {
    await pg.exec(migration("942"));
    for (const who of [ANA, LUIS, null]) for (const sql of [NEW, `update projects set title='z' where id='${REQ}'`, `update projects set status='in_progress',accepted_professional_id='${P_LUIS}'`, `delete from projects where id='${REQ}'`]) assert.equal(await as(who, sql), DENIED, `${who} ${sql}`);
    for (const who of [ANA, LUIS]) assert.equal(await as(who, PUBLIC), 1);
    await pg.exec(`set role service_role;${NEW};update projects set title='x2' where title='x';delete from projects where title='x2';reset role`);
    if (!i) { await pg.exec(undo("942_requests_by_the_site")); assert.equal(await as(ANA, NEW), 1); assert.equal(await as(ANA, "update projects set description='y2' where title='x'"), 1); await pg.exec("delete from projects where title='x'"); }
  }
});

test("the site never writes a request with the session of the person, and always as whoever is signed in", () => {
  const route = readFileSync("src/app/api/projects/route.ts", "utf8");
  assert.doesNotMatch(route, /supabase\s*\.from\("projects"\)/);
  assert.match(route, /const baseProject = \{\s*client_id: uid,/);
});
