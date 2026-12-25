import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

// Every canton the site offers must exist in the database: projects and professionals point at it with a foreign key.
const sql = (n) => readFileSync(n, "utf8");
const offered = [...sql("src/lib/data/cr-geography.ts").matchAll(/\{ id: "([a-z]+-[a-z0-9]+)", name: "([^"]+)", provinceId: "([a-z]+)"/g)].map(([, id, name, p]) => ({ id, name, p }));
const seeded = [...sql("supabase/migrations/005_repair_all.sql").matchAll(/\('([a-z]+-[a-z0-9]+)',\s*'([^']+)',\s*'([a-z]+)'\)/g)].map(([, id, name, p]) => ({ id, name, p }));

test("the database has every canton of the site, with its name, and 827 can be repeated and undone", async () => {
  assert.equal(offered.length, 84);
  const pg = new PGlite();
  await pg.exec("create table cantones(id text primary key,name text not null,provincia_id text not null);create table projects(id int,canton_id text references cantones(id));create table professionals(id int,canton_id text references cantones(id));");
  for (const c of seeded) await pg.query("insert into cantones values($1,$2,$3) on conflict do nothing", [c.id, c.name, c.p]);
  await assert.rejects(pg.exec("insert into projects values(1,'pu-mv')"));
  await pg.exec("insert into projects values(1,'sj-tu2');insert into professionals values(1,'pu-pa2')");
  const up = sql("supabase/migrations/827_missing_cantons.sql"); await pg.exec(up); await pg.exec(up);
  const now = new Map((await pg.query("select * from cantones")).rows.map((r) => [r.id, r]));
  for (const c of offered) assert.deepEqual([now.get(c.id)?.name, now.get(c.id)?.provincia_id], [c.name, c.p], c.id);
  assert.equal((await pg.query("select canton_id from projects")).rows[0].canton_id, "sj-tu");
  assert.equal((await pg.query("select canton_id from professionals")).rows[0].canton_id, "pu-pa");
  await pg.exec("insert into projects values(2,'pu-mv')");
  await pg.exec(sql("docs/infra/rollback/827_missing_cantons.sql"));
  assert.deepEqual((await pg.query("select id from cantones where id in('sj-tu','al-rc','pu-pa','pu-mv','pu-pj') order by id")).rows.map((r) => r.id), ["pu-mv", "pu-pa", "sj-tu"]);
});
