// Migration 892 over the real definitions of its tables: what is of an account leaves with it, and only that (docs/infra/cuenta-eliminada.md, section 5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createTable, KEYS, left, M892, seed, TABLES, UNDO892 } from "./_pro-account.mjs";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, A = id(1), B = id(2), M = id(3), OTHER = Object.entries(KEYS).flatMap(([c, ts]) => c === "person_id" ? [] : ts);
async function site() {
  const pg = new PGlite(), q = (s, v) => pg.query(s, v);
  await pg.exec("create role anon;create role authenticated;create role service_role;create table profiles(id uuid primary key);create table pro_appointment_requests(id uuid primary key,owner_id uuid not null references profiles on delete cascade)");
  for (const t of [...TABLES, "pro_work_message_reads"]) await pg.exec(createTable(t));
  // The two rules as they are today, and one of those that only stop a direct change.
  await pg.exec(UNDO892);
  await pg.exec(`create trigger a before update or delete on pro_edition_actions for each row execute function pro_edition_history_immutable();create trigger a before update or delete on pro_work_file_comparison_events for each row execute function pro_work_file_comparison_events_guard();
   create function no() returns trigger language plpgsql as $$begin raise exception 'immutable' using errcode='23514';end $$;create trigger a before update or delete on pro_overview_layout_history for each row when(pg_trigger_depth()=0) execute function no();`);
  const person = (...ids) => q("insert into profiles select unnest($1::uuid[]) on conflict do nothing", [ids]), gone = (p) => q("delete from profiles where id=$1", [p]);
  return { pg, q, person, gone };
}

test("what an account left behind is erased once, and the next ones leave nothing", async () => {
  const { pg, q, person, gone } = await site();
  await person(A, B, M); await seed(q, A); await seed(q, B); await seed(q, B, M);
  await q("insert into pro_appointment_requests values($1,$2),($3,$4)", [id(10), A, id(11), B]); await q("insert into pro_work_message_reads(request_id,side,last_read_at) values($1,'pro',now()),($2,'pro',now())", [id(10), id(11)]);
  const reads = async () => (await q("select request_id r from pro_work_message_reads")).rows.map((r) => r.r);
  await gone(A); assert.equal(Object.keys(await left(q, A)).length, OTHER.length + 4, "today every one of them stays"); assert.equal((await reads()).length, 2);
  const kept = await left(q, B);
  await pg.exec(M892); assert.deepEqual(await left(q, A), {}); assert.deepEqual(await left(q, B), kept); assert.deepEqual(await reads(), [id(11)]);
  await pg.exec(M892); assert.deepEqual(await left(q, B), kept);
  // Somebody of the team: what is only hers goes; the records of the business stay with it.
  await gone(M); const m = await left(q, M); assert.deepEqual(Object.keys(m).filter((k) => /person_id/.test(k)), []);
  const own = await left(q, B); for (const t of OTHER) if (!KEYS.actor_id.includes(t)) assert.ok(own[Object.keys(kept).find((k) => k.startsWith(`${t}.`))], t);
  // And the histories still refuse to be changed by hand.
  for (const t of ["pro_edition_actions", "pro_work_file_comparison_events", "pro_overview_layout_history"]) { await assert.rejects(q(`delete from ${t}`), /mmutable/, t); await assert.rejects(q(`update ${t} set at=now()`), /mmutable/, t); }
  await assert.rejects(q("insert into pro_owner_extras(owner_id,kind,key,data) values($1,'statuses','x','{}')", [A]), { code: "23503" });
  await gone(B); assert.deepEqual(await left(q, B), {}); assert.deepEqual(await reads(), []);
  for (const t of TABLES) assert.equal((await q(`select count(*)::int n from ${t}`)).rows[0].n, 0, t);
  await pg.exec(UNDO892); await person(A); await seed(q, A); await gone(A); assert.ok(Object.keys(await left(q, A)).length);
  await pg.close();
});
