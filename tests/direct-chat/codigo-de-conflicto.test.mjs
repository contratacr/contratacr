// Run: node --test tests/direct-chat/codigo-de-conflicto.test.mjs
// "The data changed, reload" (docs/infra/codigo-de-conflicto.md): what the server clients do with both codes, migration 842 and its undo on an in-memory
// Postgres (PGlite), and the check that keeps the old code out of new migrations. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { build } from "esbuild";
import { findOldCode, oldCodeLines } from "../../scripts/ci/verify-conflict-code.mjs";

const load = async (entry) => {
  const out = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
};
const { boundedSupabaseFetch, createSupabaseBreaker, supabaseBreakerState } = await load("src/lib/supabase/bounded-fetch.ts");
const sqlOf = (name) => readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => join(d, name)).find(existsSync), "utf8");

async function rpc(status, body, headers = {}) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  try {
    const db = createClient("https://demo.supabase.co", "key", { auth: { persistSession: false }, global: { fetch: boundedSupabaseFetch(1000, createSupabaseBreaker()) }, db: { retry: false } });
    return await db.rpc("anything", {});
  } finally { globalThis.fetch = real; }
}

test("the application reads the new code and the old one as the same conflict", async () => {
  const error = { code: "PT409", message: "List changed", details: "d", hint: "dir_claim_closed" };
  const now = await rpc(409, error, { "content-length": "3" }), before = await rpc(500, { ...error, code: "40001" });
  assert.deepEqual({ ...now.error }, { ...error, code: "40001" });
  assert.deepEqual({ ...before.error }, { ...now.error });
  assert.equal(now.status, 409);
  assert.equal(supabaseBreakerState(), "closed");
});

test("other answers stay as they were", async () => {
  for (const code of ["23505", "23503"]) assert.equal((await rpc(409, { code, message: "m", details: null, hint: null })).error.code, code);
  assert.equal((await rpc(400, { code: "P0001", message: "PT409", details: null, hint: null })).error.code, "P0001");
  assert.deepEqual((await rpc(200, { code: "PT409" })).data, { code: "PT409" });
  assert.equal((await rpc(409, "not json")).error.message, "not json");
});

const FUNCTIONS = `
create role reader;create role maker;grant maker to current_user;grant create on schema public to maker;
create function public.changes(p_text text default 'a;''b',p_list integer[] default '{1,2}') returns text language plpgsql stable security definer set search_path to '' set statement_timeout to '3s' as $$
begin -- 40001 in a comment stays
 if p_text='x' then raise exception 'Changed' using errcode='40001',hint='h';end if;
 raise exception 'Changed 40001' using hint='k', errcode = '40001';
end $$;
comment on function public.changes(text,integer[]) is 'a note';
revoke all on function public.changes(text,integer[]) from public;grant execute on function public.changes(text,integer[]) to reader;
alter function public.changes(text,integer[]) owner to maker;
create function public.reads(p_state text) returns text language sql immutable as $$select case when p_state='40001' then 'conflict' else 'error' end$$;
create function public.other() returns void language plpgsql as $$begin raise exception 'n' using errcode='22023';end$$;
create schema elsewhere;create function elsewhere.theirs() returns void language plpgsql as $$begin raise exception 'n' using errcode='40001';end$$;`;
const ALL = `select p.oid::regprocedure::text name,p.prosrc body,to_jsonb(p)-'prosrc'-'proargdefaults' rest,pg_get_function_arguments(p.oid) args,obj_description(p.oid,'pg_proc') note
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','elsewhere') order by 1`;
const codeOf = (db, sql) => db.query(sql).then(() => null, (e) => e.code);

test("842 changes the code and nothing else, may be repeated, and its undo leaves everything as it was", async () => {
  const db = new PGlite(), up = sqlOf("842_conflict_code.sql"), down = readFileSync("docs/infra/rollback/842_conflict_code.sql", "utf8");
  await db.exec(FUNCTIONS);
  const all = async () => (await db.query(ALL)).rows, before = await all();
  assert.equal(await codeOf(db, "select public.changes()"), "40001");
  await db.exec(up);
  const after = await all();
  assert.deepEqual(after.map(({ body: _b, ...r }) => r), before.map(({ body: _b, ...r }) => r));
  assert.deepEqual(after.map((f) => f.body), before.map((f) => (f.name.startsWith("elsewhere") ? f.body : f.body.replaceAll("'40001'", "'PT409'"))));
  assert.match(after.find((f) => f.name.startsWith("changes")).body, /-- 40001 in a comment stays/);
  assert.equal(await codeOf(db, "select public.changes()"), "PT409");
  assert.equal((await db.query("select public.reads('PT409') r")).rows[0].r, "conflict");
  await db.exec(up);
  assert.deepEqual(await all(), after);
  await db.exec(down);
  assert.deepEqual(await all(), before);
  await db.close();
});

test("842 applies nothing when a function uses the code in a way it does not know", async () => {
  const db = new PGlite();
  await db.exec(FUNCTIONS + "create function public.unknown_use() returns text language sql as $$select '40001'$$;");
  const before = (await db.query(ALL)).rows;
  await assert.rejects(db.exec(sqlOf("842_conflict_code.sql")), /unknown_use/);
  await db.exec("rollback");
  assert.deepEqual((await db.query(ALL)).rows, before);
  await db.close();
});

test("a migration after 842 cannot use the old code", () => {
  assert.deepEqual(findOldCode(process.cwd()), []);
  assert.deepEqual(oldCodeLines("-- 40001 in a comment\n/* '40001'\n */ raise exception 'a -- b' using errcode='40001';\nwhen SERIALIZATION_FAILURE then\nselect 40001,'PT409';"), [3, 4]);
  const root = mkdtempSync(join(tmpdir(), "conflict-"));
  for (const d of ["supabase/migrations", "docs/infra/por-aplicar"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "supabase/migrations/841_old.sql"), "errcode='40001'");
  writeFileSync(join(root, "supabase/migrations/843_new.sql"), "\nerrcode='40001'");
  writeFileSync(join(root, "docs/infra/por-aplicar/900_wait.sql"), "errcode='PT409'");
  assert.deepEqual(findOldCode(root), ["supabase/migrations/843_new.sql:2"]);
});
