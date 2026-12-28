// Run: node --test tests/direct-chat/editar-primero-d1.test.mjs
// A client corrects their own request, saved first in D1 (docs/infra/publicaciones-primero-d1.md, section 8): the real route, the tables as their migrations make
// them with 855, 859, 900 and 901 on an in-memory Postgres, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { migration, read, uid } from "./_d1-primero.mjs";
import { ANA, BETO, CLOSED, DIRECT, LUIS, OPEN, WRITE, age, app, call, drain, many, minute, on, pending, rpc, s, send, set, sql, start, sync, tells, wait } from "./_propuestas.mjs";

beforeEach(() => start());
const SAYS = { categoryId: "electricidad", description: 'Cambiar un "breaker" ñ 🙂', provinciaId: "sj", cantonId: "sj-escazu" }, edit = (who, id = OPEN, x = {}) => call(who, "requests", "PATCH", { id, action: "edit", ...SAYS, ...x }), close = (who, id = OPEN) => call(who, "requests", "PATCH", { id, status: "cancelled" });
const WORDS = "category_id,title,description,provincia_id,canton_id,status", source = async (id = OPEN) => (await many(`select ${WORDS} from projects where id='${id}'`))[0], here = (id = OPEN) => ({ ...globalThis.__d1.sql.prepare(`select ${WORDS} from projects where id=?`).get(id) });
const first = async (go) => { s.asked.length = 0; const r = await go(); return [r.status, s.asked.includes("area_apply")]; };
const same = async () => { const cols = Object.keys(app.TABLES.projects), sort = (l) => l.map((r) => JSON.stringify(cols.map((c) => [c, r[c] ?? null]))).sort(); assert.deepEqual(sort(globalThis.__d1.sql.prepare("select * from projects").all().map((r) => app.decodeRow("projects", r))), sort((await many(`select jsonb_build_object(${cols.map((c) => `'${c}',t.${c}`)}) j from projects t`)).map((r) => r.j))); assert.deepEqual(pending(), []); assert.deepEqual(tells(), []); };

test("the same answers, rows and audit off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" }); globalThis.__audit.length = 0; const out = [], did = [];
    for (const [who, id, x] of [[ANA, OPEN], [ANA, OPEN, { description: "", provinciaId: "", cantonId: 5 }], [ANA, OPEN, { categoryId: " " }], [LUIS, DIRECT, { description: " " }], [LUIS, DIRECT], [LUIS, OPEN], [null, OPEN], [ANA, uid(99)], [ANA, CLOSED], [ANA, OPEN.toUpperCase()]]) { s.asked.length = 0; const r = await edit(who, id, x); out.push([r.status, r.error]); did.push(s.asked.includes("area_apply")); }
    all[mode] = [out, await many(`select id,${WORDS} from projects order by id`), globalThis.__audit]; assert.deepEqual(did, did.map((_, i) => mode === "first" && [0, 1, 4, 8, 9].includes(i)), mode); if (mode !== "off") await same();
  }
  assert.deepEqual(all.off[0].map((r) => r[0]), [200, 200, 400, 400, 200, 403, 401, 403, 200, 200]); assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

test("the board is brought up to date at once", async () => {
  await on(); process.env.BOARDS_D1_SYNC = "1"; const st = globalThis.__d1.sql.prepare("insert into copy_state(v,area,k) values(?,'tableros',?) on conflict do update set v=excluded.v"); for (const [k, v] of Object.entries({ schema: "1", complete: "1", scope: "all", source: "demo.supabase.co", fresh_at: String(Date.now()), hold: "0" })) st.run(v, k); try { s.asked.length = 0; assert.equal((await edit(ANA)).status, 200); assert.ok(s.asked.length > 2 && s.asked[0].endsWith("profiles") && s.asked[1] === "area_apply", s.asked.join()); } finally { delete process.env.BOARDS_D1_SYNC; }
});

test("editing asks Supabase twice instead of five times, one of them whether the account is open", async () => {
  const count = async (write) => { await start(); await on({ write }); s.asked.length = 0; await edit(ANA); return s.asked; }; assert.equal((await count(false)).length, 5); assert.deepEqual((await count(true)).map((x) => x.replace(/^.*:/, "")), ["profiles", "area_apply"]);
});

test("another account does not edit it, also while it is on its way", async () => {
  await on(); const was = await source(); s.down = true; assert.equal((await edit(ANA)).status, 200); const mine = here(); for (const who of [LUIS, BETO, null]) assert.ok([401, 403].includes((await edit(who, OPEN, { description: "otra cosa" })).status)); assert.deepEqual(here(), mine); assert.deepEqual(await source(), was);
});

test("Supabase does not answer: it is saved here and arrives once; closed or edited again meanwhile, the last one stays", async () => {
  await on(); s.down = true; assert.equal((await edit(ANA)).status, 200); assert.equal(here().category_id, "electricidad"); assert.equal((await source()).category_id, "plomeria"); wait(); await minute(); assert.equal(tells().length, 1); s.down = false; wait(); await Promise.all([minute(), minute()]); assert.deepEqual({ ...await source() }, here()); await same();
  // Edited again while the first one waits: the usual way, and the old one does not come back.
  await start(); await on(); s.down = true; await edit(ANA); assert.equal((await edit(ANA, OPEN, { description: "La última" })).status, 200); s.down = false; wait(); await minute(); assert.equal((await source()).description, "La última"); await same();
  await start(); await on(); s.down = true; await edit(ANA); s.down = false; age(); assert.equal((await close(ANA)).status, 200); assert.deepEqual([(await source()).status, (await source()).category_id], ["cancelled", "electricidad"]); wait(); await minute(); await same();
  // Closed at once, while nobody else may send the edit yet: it arrives after the closing, and neither is lost.
  await start(); await on(); s.down = true; await edit(ANA); s.down = false; assert.equal((await close(ANA)).status, 200); assert.equal(pending().length, 1); assert.equal((await source()).status, "cancelled"); wait(); await minute(); assert.deepEqual([(await source()).status, (await source()).category_id], ["cancelled", "electricidad"]); await same();
});

test("a correction refused later: its client hears it once; not when it arrived or they saved it again", async () => {
  const no = `create or replace function no() returns trigger language plpgsql as $$begin raise exception 'no' using errcode='42501';end$$;create trigger no before update on projects for each row execute function no()`, heard = () => globalThis.__notices.map((n) => [n[1], n[2].split(":").slice(0, 2).join(":")]);
  await on(); s.down = true; assert.equal((await edit(ANA)).status, 200); s.down = false; await sql(no); wait(); globalThis.__noNotices = true; await minute(); assert.equal(tells().length, 1); globalThis.__noNotices = false; wait(); await minute(); wait(); await minute(); assert.deepEqual(heard(), [[ANA, "no-se-guardo:editar"]]); assert.deepEqual(tells(), []); assert.ok(!JSON.stringify(globalThis.__notices).includes("breaker"));
  // Somebody else who tries to save it does not silence it.
  await start(); await on(); s.down = true; await edit(ANA); s.down = false; await sql(no); age(); assert.notEqual((await edit(LUIS, OPEN, { description: "De otra persona" })).status, 200); wait(); await minute(); assert.deepEqual(heard(), [[ANA, "no-se-guardo:editar"]]);
  await start(); await on(); s.down = true; await edit(ANA); s.down = false; await sql(no); await drain(Date.now() + 1e6); await sql("drop trigger no on projects"); process.env[WRITE] = "0"; assert.equal((await edit(ANA, OPEN, { description: "La última" })).status, 200); process.env[WRITE] = "1"; wait(); await minute(); assert.deepEqual([heard(), tells()], [[], []]);
  await start(); await on(); s.down = true; await edit(ANA); s.down = false; wait(); await minute(); assert.deepEqual([heard(), tells()], [[], []]);
});

test("two at once: one text stays whole, the same on both sides", async () => {
  await on(); const r = await Promise.all([edit(ANA, OPEN, { description: "uno", categoryId: "a" }), edit(ANA, OPEN, { description: "dos", categoryId: "b" }), edit(ANA, OPEN, { description: "uno", categoryId: "a" })]); assert.deepEqual(r.map((x) => x.status), [200, 200, 200]); const { category_id, description } = await source(); assert.ok(["a uno", "b dos"].includes(`${category_id} ${description}`)); wait(); await minute(); await same();
});

test("D1 does not answer, or answers late: it is saved in Supabase", async () => {
  await on(); globalThis.__d1.down = true; assert.equal((await edit(ANA)).status, 200); globalThis.__d1.down = false; assert.equal((await source()).category_id, "electricidad");
  await start(); await on(); const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { await batch(l); throw new Error("cut"); }; assert.equal((await edit(ANA)).status, 200); globalThis.__d1.batch = batch; assert.equal((await source()).category_id, "electricidad"); await sql(`update projects set title='Del equipo',updated_at=now()+interval '1 second' where id='${OPEN}'`); wait(); await drain(Date.now() + 1e6); await minute(); assert.equal((await source()).title, "Del equipo"); await same();
});

test("a closing never takes the words, and only an edit does", async () => {
  await on(); await sql(`update projects set title='Del equipo' where id='${OPEN}'`); assert.deepEqual(await first(() => close(ANA)), [200, true]); assert.equal((await source()).title, "Del equipo"); await same();
  // Nor with the note of an old edit still there.
  await start(); await on(); await edit(ANA); globalThis.__d1.sql.prepare("insert into proposal_tells(id,project_id,professional_id,data,at,next) values(?,?,'','{\"at\":\"2020\"}',0,9e15)").run(`editar:${OPEN}`, OPEN); await sql(`update projects set title='Del equipo' where id='${OPEN}'`); await close(ANA); assert.equal((await source()).title, "Del equipo");
});

test("Supabase does not take it: it stays as it was on both sides, with the usual answer", async () => {
  for (const code of ["42501", "23503"]) { await start(); await on(); const was = await source(); await sql(`create or replace function no() returns trigger language plpgsql as $$begin raise exception 'no' using errcode='${code}';end$$;drop trigger if exists no on projects;create trigger no before update on projects for each row execute function no()`); assert.deepEqual(await first(() => edit(ANA)), [500, true], code); assert.deepEqual(await source(), was); assert.deepEqual(here(), { ...was });
    // The same again is known: the usual way answers.
    assert.deepEqual(await first(() => edit(ANA)), [500, false], code); }
  await sql("drop trigger no on projects"); assert.equal((await edit(ANA)).status, 200); await same();
  // Given to another account or deleted meanwhile.
  await start(); await on(); s.slow = { before: () => sql(`update projects set client_id='${LUIS}' where id='${OPEN}'`) }; assert.equal((await edit(ANA)).status, 403); assert.equal((await source()).category_id, "plomeria"); await same();
  await start(); await on(); s.slow = { before: () => sql(`delete from projects where id='${OPEN}'`) }; assert.equal((await edit(ANA)).status, 403); await same();
});

test("any doubt goes the usual way", async () => {
  for (const [k, bad] of [["complete", "0"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000], ["leads", "0"]]) { await start(); await on(); set(k, bad); assert.deepEqual(await first(() => edit(ANA)), [200, false], k); }
  for (const x of ["updated_at='x'", `client_id='${LUIS}'`]) { await start(); await on(); const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.sql.exec(`update projects set ${x} where id='${OPEN}'`); return batch(l); }; assert.deepEqual(await first(() => edit(ANA)), [200, false], x); }
  await start(); await on(); s.down = true; await send(BETO); assert.equal((await edit(ANA)).status, 200); assert.ok(!tells().some((t) => t.id.startsWith("editar:"))); assert.equal((await source()).category_id, "electricidad"); s.down = false; assert.equal((await source()).category_id, "electricidad");
  await start(); await on(); globalThis.__d1.sql.exec(`update projects set client_id='${LUIS}' where id='${OPEN}'`); assert.deepEqual(await first(() => edit(ANA)), [200, false], "whose it is, by the database"); assert.equal((await edit(LUIS)).status, 403);
  await start(); await on(); const other = globalThis.__d1.sql.prepare("insert into copy_state(v,area,k) values(?,'sanciones',?) on conflict do update set v=excluded.v"); for (const [k, v] of Object.entries({ schema: "1", complete: "1", scope: "all", source: "demo.supabase.co", fresh_at: String(Date.now()), hold: "0" })) other.run(v, k); Object.assign(process.env, { SANCTIONS_D1_SYNC: "1", SANCTIONS_D1_READ: "1" });
  try { globalThis.__d1.sql.exec(`insert into sanction_stops values('${OPEN}',9e15)`); assert.deepEqual(await first(() => edit(ANA)), [200, false]); assert.deepEqual(await first(() => edit(LUIS, DIRECT)), [200, true]); } finally { delete process.env.SANCTIONS_D1_SYNC; delete process.env.SANCTIONS_D1_READ; }
});

test("901 by itself, and undoing it", async () => {
  await on(); const row = (x) => ({ id: OPEN, client_id: ANA, status: "open", category_id: "z", title: "z", description: "z", provincia_id: null, canton_id: null, updated_at: new Date(Date.now() + 1000).toISOString(), ...x }), apply = async (x) => { await rpc("area_apply", { p_tables: ["projects"], p_writes: [{ k: "a", t: "projects", key: [OPEN], row: row(x) }], p_until: new Date(Date.now() + 9000).toISOString() }); return (await source()).title; }, was = (await source()).title;
  for (const x of [{}, { carried: null }, { carried: { act: "cerrar" } }, { carried: { act: "editar" }, client_id: LUIS }, { carried: { act: "editar" }, updated_at: "2020-01-01T00:00:00Z" }]) assert.equal(await apply(x), was, JSON.stringify(x)); assert.equal(await apply({ carried: { act: "editar" }, status: "cancelled", archived_by_client: true }), "z"); assert.equal((await source()).status, "open", "never the state");
  await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/901_edited_requests_from_d1.sql")); assert.ok(migration("900").includes((await many("select prosrc from pg_proc where proname='apply_projects'"))[0].prosrc)); await s.pg.exec("set role service_role"); assert.deepEqual(await first(() => edit(ANA)), [200, true]); assert.equal((await source()).category_id, "electricidad");
});

test("going back loses nothing, and off D1 is not touched", async () => {
  await on(); s.down = true; await edit(ANA); s.down = false; set("schema", "apagada"); await drain(Date.now() + 1e6); assert.equal((await source()).category_id, "electricidad"); await start(); await on(); s.down = true; await edit(ANA); s.down = false; process.env[WRITE] = "0"; await drain(Date.now() + 1e6); assert.equal((await source()).category_id, "electricidad");
  await start(); await edit(ANA); assert.equal(globalThis.__d1.queries, 0); assert.ok(sync);
});
