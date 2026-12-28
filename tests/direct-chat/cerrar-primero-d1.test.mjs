// Run: node --test tests/direct-chat/cerrar-primero-d1.test.mjs
// A client closes or archives their own request, saved first in D1 (docs/infra/publicaciones-primero-d1.md, section 7): the real routes, the tables as their
// migrations make them with 855, 859 and 900 on an in-memory Postgres, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { migration, read, uid } from "./_d1-primero.mjs";
import { ANA, BETO, CARLA, CLOSED, DIRECT, FOR_CARLA, LUIS, OF_BETO, OPEN, P_BETO, P_CARLA, SUSP, WRITE, age, app, call, choose, drain, firstKey, inD1, many, minute, on, pending, rpc, s, send, set, sql, start, state, sync, tells, wait } from "./_propuestas.mjs";

beforeEach(() => start());
const change = (who, id, x) => call(who, "requests", "PATCH", { id, ...x }), close = (who, id = OPEN) => change(who, id, { status: "cancelled" }), archive = (who, id = OPEN) => change(who, id, { action: "archive" }), open = (who, id = OPEN) => change(who, id, { status: "open" });
const inSource = async (id = OPEN) => (await many(`select status,archived_by_client a from projects where id='${id}'`))[0], here = (id = OPEN) => { const r = globalThis.__d1.sql.prepare("select status,archived_by_client a from projects where id=?").get(id); return r && { status: r.status, a: r.a === 1 }; };
const first = async (go) => { s.asked.length = 0; const r = await go(); return [r.status, s.asked.includes("area_apply")]; };
/** The copy has the requests as the source has them. */
const same = async () => { const cols = Object.keys(app.TABLES.projects), sort = (l) => l.map((r) => JSON.stringify(cols.map((c) => [c, r[c] ?? null]))).sort(); assert.deepEqual(sort(globalThis.__d1.sql.prepare("select * from projects").all().map((r) => app.decodeRow("projects", r))), sort((await many(`select jsonb_build_object(${cols.map((c) => `'${c}',t.${c}`)}) j from projects t`)).map((r) => r.j))); assert.deepEqual(pending(), []); assert.deepEqual(tells(), []); };
/** The rule of the sanctions, by itself. */
const refuse = () => sql("create or replace function no() returns trigger language plpgsql as $$begin raise exception 'no' using errcode='42501';end$$;create trigger no before update on projects for each row execute function no()"), allow = () => sql("drop trigger no on projects");

test("the same answers, rows, notices and audit off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); firstKey(); await send(BETO); await send(CARLA); await send(CARLA, FOR_CARLA); if (mode !== "off") await on({ write: mode === "first" }); Object.assign(globalThis, { __notices: [], __audit: [], __limits: [] });
    const out = [], did = []; for (const [f, who, id] of [[archive, ANA, OPEN], [close, LUIS, OPEN], [close, null, OPEN], [close, ANA, OPEN], [close, ANA, OPEN], [archive, LUIS, OPEN], [archive, ANA, OPEN], [close, ANA, FOR_CARLA], [archive, ANA, CLOSED], [close, LUIS, DIRECT], [close, ANA, uid(99)], [archive, ANA, uid(99)], [close, SUSP, OPEN]]) { const [st, d] = await first(() => f(who, id)); out.push(st); did.push(d); }
    // The one that was given to somebody.
    await open(ANA); await choose(ANA, (await many(`select id from proposals where project_id='${OPEN}' and professional_id='${P_BETO}'`))[0].id); out.push((await close(ANA)).status);
    const told = globalThis.__notices.map(([t, u, k]) => [t, u, k.replace(/20\d\d-.*$/, "at")]).sort();
    all[mode] = [out, told, globalThis.__audit, globalThis.__limits.map((l) => l.join()).filter((l) => l.includes("cerrada")), await many("select id,status,archived_by_client,accepted_professional_id from projects order by id"), await many("select project_id,professional_id,status from proposals order by 1,2")];
    assert.deepEqual(did, did.map((_, i) => mode === "first" && [3, 6, 7, 8, 9].includes(i)), mode); if (mode !== "off") await same();
  }
  assert.deepEqual(all.off[0], [409, 403, 401, 200, 200, 403, 200, 200, 200, 200, 403, 403, 403, 200]); assert.equal(all.off[1].filter((n) => n[0] === "project_cancelled").length, 4); assert.equal(all.off[3].length, 3);
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

test("whoever waited for an answer hears it once, with the same words", async () => {
  const heard = async (write) => { await start(); await send(BETO); if (write !== null) await on({ write }); const real = []; globalThis.__notices = { push: (...n) => real.push(...n), length: 0 }; await sql(`update projects set updated_at='2026-12-01T10:00:00.123456Z' where id='${OPEN}'`); if (write !== null) await sync(); await close(ANA); return real; };
  const off = await heard(null); assert.deepEqual(off, [["project_cancelled", BETO, `solicitud:${OPEN}:cerrada:2026-12-01T10:00:00.123456+00:00`]]); assert.deepEqual(await heard(true), off);
});

test("closing asks Supabase less", async () => {
  const count = async (write, go) => { await start(); await send(BETO); await on({ write }); if (go === archive) await close(ANA); s.asked.length = 0; assert.equal((await go(ANA)).status, 200); return s.asked.filter((a) => !a.endsWith(":publication_rules")).length; };
  // One of them, in both, is whether the account is open. The switch of the e-mails (936), once a minute, is not counted.
  assert.deepEqual([await count(false, close), await count(true, close)], [7, 4]); assert.deepEqual([await count(false, archive), await count(true, archive)], [4, 2]);
});

test("another account neither closes nor archives, also while it is on its way", async () => {
  await on(); for (const who of [LUIS, BETO, CARLA, null]) { assert.ok([401, 403].includes((await close(who)).status)); assert.ok([401, 403].includes((await archive(who, CLOSED)).status)); } assert.equal((await inSource()).status, "open"); assert.deepEqual(here(), { status: "open", a: false });
  s.down = true; assert.equal((await close(ANA)).status, 200); for (const who of [LUIS, BETO, null]) assert.notEqual((await archive(who)).status, 200); assert.deepEqual(here(), { status: "cancelled", a: false });
});

test("Supabase does not answer: it is closed here, whoever waited hears it when it is there, and archiving waits for it", async () => {
  await on(); await send(BETO); globalThis.__notices.length = 0; s.down = true; assert.equal((await close(ANA)).status, 200); assert.equal(here().status, "cancelled"); assert.equal((await inSource()).status, "open"); assert.deepEqual(globalThis.__notices, []);
  assert.equal((await archive(ANA)).status, 503); assert.deepEqual(here(), { status: "cancelled", a: false }); assert.equal(pending().length, 1); assert.equal(tells().length, 1); wait(); await minute(); assert.equal(tells().length, 1);
  // Nobody sends a proposal to it meanwhile, nor publishes it again ahead of it.
  assert.notEqual((await send(CARLA)).status, 200); assert.equal((await open(ANA)).status, 503); assert.equal((await call(ANA, "requests", "DELETE", null, `?id=${OPEN}`)).status, 503);
  s.down = false; wait(); await Promise.all([minute(), minute()]); assert.deepEqual(await inSource(), { status: "cancelled", a: false }); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_cancelled", BETO]]); await same(); assert.deepEqual(await first(() => archive(ANA)), [200, true]); assert.deepEqual(await inSource(), { status: "cancelled", a: true }); await same();
});

test("twice at once and a repeat: closed once, told once, counted once", async () => {
  await send(BETO); await on(); const r = await Promise.all([close(ANA), close(ANA)]); assert.deepEqual(r.map((x) => x.status), [200, 200]); assert.equal(new Set(globalThis.__notices.filter((n) => n[0] === "project_cancelled").map(String)).size, 1); await close(ANA); await same();
  // Published and closed again is another closing.
  await open(ANA); await close(ANA); assert.equal(new Set(globalThis.__notices.filter((n) => n[0] === "project_cancelled").map(String)).size, 2); await same();
});

test("D1 does not answer, or answers late: it closes in Supabase all the same", async () => {
  await send(BETO); await on(); globalThis.__d1.down = true; assert.equal((await close(ANA)).status, 200); globalThis.__d1.down = false; assert.equal((await inSource()).status, "cancelled"); assert.equal(globalThis.__notices.filter((n) => n[0] === "project_cancelled").length, 1);
  await start(); await send(BETO); await on(); const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { await batch(l); throw new Error("cut"); }; assert.equal((await close(ANA)).status, 200); globalThis.__d1.batch = batch; assert.equal((await inSource()).status, "cancelled"); wait(); await drain(Date.now() + 1e6); await minute();
  assert.equal(new Set(globalThis.__notices.filter((n) => n[0] === "project_cancelled").map(String)).size, 1); assert.deepEqual(pending(), []); assert.deepEqual(tells(), []);
});

test("Supabase does not take it: it stays as it was on both sides, with the usual answer; whoever closed it hears it only when nobody waits any more", async () => {
  await send(BETO); await on(); globalThis.__notices.length = 0; await refuse(); assert.deepEqual(await first(() => close(ANA)), [500, true]); assert.deepEqual(here(), { status: "open", a: false }); assert.deepEqual(globalThis.__notices, []); assert.deepEqual(tells(), []); assert.deepEqual(await first(() => archive(ANA, CLOSED)), [500, true]); assert.deepEqual(here(CLOSED), { status: "cancelled", a: false });
  // Allowed again, the same action closes it.
  await allow(); assert.equal((await close(ANA)).status, 200); await same();
  // Refused when nobody waits any more.
  await start(); await send(BETO); await on(); globalThis.__notices.length = 0; s.down = true; await close(ANA); s.down = false; await refuse(); wait(); await minute(); assert.equal(here().status, "open"); assert.deepEqual(tells(), []); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_cancelled", ANA]]); assert.match(globalThis.__notices[0][2], /^no-se-guardo:cerrar:/); wait(); await minute(); assert.equal(globalThis.__notices.length, 1);
  // Deleted meanwhile.
  await start(); await on(); s.down = true; await close(ANA); s.down = false; await sql(`delete from projects where id='${OPEN}'`); wait(); await minute(); assert.equal(here(), undefined); assert.deepEqual(tells(), []); assert.deepEqual(globalThis.__notices, []);
});

test("closed here and refused later: told once and only to its client, also when the notice fails at first; not when they publish it again", async () => {
  const refused = async () => { await start(); await send(BETO); await on(); globalThis.__notices.length = 0; s.down = true; assert.equal((await close(ANA)).status, 200); s.down = false; await refuse(); wait(); }, heard = () => globalThis.__notices.map((n) => n[1]);
  // The notice cannot be given, or Supabase does not say how it is: the next minute.
  await refused(); globalThis.__noNotices = true; await minute(); assert.equal(tells().length, 1); globalThis.__noNotices = false; wait(); await Promise.all([minute(), minute()]); assert.deepEqual(heard(), [ANA]); assert.deepEqual(tells(), []);
  // The same closing asked again is not accepted ahead of Supabase a second time: it answers there and then.
  s.down = true; assert.notEqual((await close(ANA)).status, 200); s.down = false; await allow(); assert.equal((await close(ANA)).status, 200); wait(); await minute(); assert.deepEqual(heard(), [ANA, BETO]); await same();
  // Another account that asks to publish it does not silence it; its client does, and is answered then.
  for (const who of [LUIS, BETO, null]) { await refused(); assert.notEqual((await open(who)).status, 200); wait(); await minute(); assert.deepEqual(heard(), [ANA]); }
  await refused(); assert.equal((await open(ANA)).status, 409); assert.deepEqual(tells(), []); wait(); await minute(); assert.deepEqual(heard(), []);
  // Given to somebody meanwhile, or closed there by another way.
  await refused(); await allow(); await sql(`update projects set status='completed' where id='${OPEN}'`); await refuse(); await minute(); assert.deepEqual(heard(), []); assert.deepEqual(tells(), []);
  // A note from before this change.
  await start(); await on(); globalThis.__d1.sql.exec(`insert into proposal_tells values('cerrar:${OPEN}:x','${OPEN}','','{"title":"T","revision":"x"}',0,0,0)`); await minute(); assert.deepEqual([tells(), heard()], [[], []]);
});

test("with something of that request on its way, or a copy that is not to be believed, it goes the usual way", async () => {
  await on(); s.down = true; await send(BETO); s.down = false; age(); assert.equal((await close(ANA)).status, 200); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_cancelled", BETO]]);
  for (const [k, bad] of [["complete", "0"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000], ["leads", "0"]]) { await start(); await on(); set(k, bad); assert.deepEqual(await first(() => close(ANA)), [200, false], k); }
  // It changed between looking and saving.
  for (const x of ["updated_at='x'", `client_id='${LUIS}'`]) { await start(); await on(); const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.sql.exec(`update projects set ${x} where id='${OPEN}'`); return batch(l); }; assert.equal((await first(() => close(ANA)))[1], false, x); }
});

test("asked to one professional who had not answered: they hear it; archived again, or with a sanction, it goes the usual way", async () => {
  await on(); await close(ANA, FOR_CARLA); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_cancelled", CARLA]]); assert.deepEqual(await first(() => archive(ANA, FOR_CARLA)), [200, true]); assert.deepEqual(await first(() => archive(ANA, FOR_CARLA)), [200, false]);
  // The copy of the sanctions (0042): whoever has one, or the request.
  const other = globalThis.__d1.sql.prepare("insert into copy_state(v,area,k) values(?,'sanciones',?) on conflict do update set v=excluded.v"); for (const [k, v] of Object.entries({ schema: "1", complete: "1", scope: "all", source: "demo.supabase.co", fresh_at: String(Date.now()), hold: "0" })) other.run(v, k); Object.assign(process.env, { SANCTIONS_D1_SYNC: "1", SANCTIONS_D1_READ: "1" });
  try { globalThis.__d1.sql.exec(`insert into sanction_stops values('${OPEN}',9e15)`); assert.deepEqual(await first(() => close(ANA)), [200, false]); assert.deepEqual(await first(() => close(LUIS, DIRECT)), [200, true]); } finally { delete process.env.SANCTIONS_D1_SYNC; delete process.env.SANCTIONS_D1_READ; }
});

test("beyond the limit it closes, and nobody is told; the notice that fails is given by the minute", async () => {
  await send(BETO); await on(); globalThis.__notices.length = 0; globalThis.__full = true; assert.deepEqual(await first(() => close(ANA)), [200, true]); assert.deepEqual(globalThis.__notices, []); await same();
  await start(); await send(BETO); await on(); globalThis.__notices.length = 0; globalThis.__noNotices = true; assert.equal((await close(ANA)).status, 200); assert.equal(tells().length, 1); globalThis.__noNotices = false; wait(); await minute(); assert.equal(globalThis.__notices.length, 1); await same();
  // Published again before it was told: nothing to tell.
  await start(); await send(BETO); await on(); globalThis.__notices.length = 0; globalThis.__noNotices = true; await close(ANA); await open(ANA); globalThis.__noNotices = false; wait(); await minute(); assert.deepEqual(globalThis.__notices, []); assert.deepEqual(tells(), []);
});

test("900 by itself: only its client, only out of sight, and the choice as before", async () => {
  await on(); const row = (id, client_id, x) => ({ id, client_id, status: "cancelled", updated_at: "2026-12-26T10:00:00+00:00", archived_by_client: false, ...x }), apply = async (id, client, x) => (await rpc("area_apply", { p_tables: ["projects"], p_writes: [{ k: "a", t: "projects", key: [id], row: row(id, client, x) }], p_until: new Date(Date.now() + 9000).toISOString() })).results[0].ok, seen = (await many(`select updated_at::text u from projects where id='${CLOSED}'`))[0].u.replace(" ", "t");
  await apply(OPEN, LUIS); assert.equal((await inSource()).status, "open"); await apply(CLOSED, LUIS, { archived_by_client: true, carried: { act: "archivar", seen: seen } }); assert.equal((await inSource(CLOSED)).a, false);
  for (const status of ["open", "completed"]) { await apply(CLOSED, ANA, { status, archived_by_client: true }); assert.deepEqual(await inSource(CLOSED), { status: "cancelled", a: false }); } await apply(OPEN, ANA, { status: "open", archived_by_client: true }); await apply(OPEN, ANA, { status: "completed" }); assert.deepEqual(await inSource(), { status: "open", a: false }); await apply(OPEN, ANA, { status: "in_progress", accepted_professional_id: P_CARLA }); assert.equal((await inSource()).status, "open");
  await sql(`update projects set status='completed' where id='${OF_BETO}'`); await apply(OF_BETO, BETO); assert.equal((await inSource(OF_BETO)).status, "completed"); assert.equal(await apply(uid(99), ANA), false);
  // A closing takes only that, an edit nothing of the state, and archiving only what they saw.
  await apply(OPEN, ANA, { carried: { act: "editar" } }); await apply(OPEN, ANA, { archived_by_client: true, carried: { act: "archivar", seen } }); assert.deepEqual(await inSource(), { status: "open", a: false });
  await apply(OPEN, ANA, { archived_by_client: true, carried: { act: "cerrar" } }); assert.deepEqual(await inSource(), { status: "cancelled", a: false });
  for (const old of ["2020-01-01t00:00:00+00:00", "", null, "null"]) { await apply(CLOSED, ANA, { archived_by_client: true, carried: { act: "archivar", seen: old } }); assert.equal((await inSource(CLOSED)).a, false, String(old)); } await apply(CLOSED, ANA, { archived_by_client: true, carried: { act: "archivar", seen } }); assert.deepEqual(await inSource(CLOSED), { status: "cancelled", a: true });
  for (const f of ["apply_projects", "apply_job_posts"]) for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(many(`select ${f}('["${OPEN}"]','{}')`), /permission denied/); } await s.pg.exec("reset role");
  await s.pg.exec(read("docs/infra/rollback/900_closing_from_d1.sql")); assert.ok(migration("855").includes((await many("select prosrc from pg_proc where proname='apply_projects'"))[0].prosrc)); assert.equal((await many("select count(*)::int n from pg_proc where proname='apply_job_posts'"))[0].n, 0);
  // Without 900, closing goes the usual way.
  await s.pg.exec("set role service_role"); await sql(`update projects set status='open' where id='${OPEN}'`); await sync(); assert.deepEqual(await first(() => close(ANA)), [200, true]); assert.equal((await inSource()).status, "cancelled");
});

test("going back, and an account that is deleted: nothing is lost and nothing comes back", async () => {
  await on(); s.down = true; await close(ANA); s.down = false; set("schema", "apagada"); await drain(Date.now() + 1e6); assert.equal((await inSource()).status, "cancelled"); assert.equal(state("leads"), "0"); assert.deepEqual(await first(() => archive(ANA)), [200, false]);
  await start(); await on(); s.down = true; await close(ANA); s.down = false; process.env[WRITE] = "0"; age(); assert.equal((await archive(ANA)).status, 200); assert.deepEqual(await inSource(), { status: "cancelled", a: true });
  await start(); await on(); await send(BETO); globalThis.__notices.length = 0; s.down = true; await close(ANA); s.down = false; age(); const again = await app.olvidarPropuestas(globalThis.__db, ANA); assert.deepEqual(pending(), []); await sql(`delete from profiles where id='${ANA}'`); await sync(); await again(); wait(); await minute(); assert.deepEqual([tells(), globalThis.__notices, inD1()], [[], [], []]);
  await start(); await close(ANA); await archive(ANA); assert.equal(globalThis.__d1.queries, 0);
});

// From the review of the 26th: another tab publishes the request again while this one is on its way to Supabase.
async function meanwhile(id, other) {
  let reached, release, armed = true, o; const at = new Promise((r) => (reached = r)), gate = new Promise((r) => (release = r)), db = globalThis.__db;
  globalThis.__db = new Proxy(db, { get: (t, k) => k !== "from" ? (typeof t[k] === "function" ? t[k].bind(t) : t[k]) : (table) => {
    const real = t.from(table); if (!armed || table !== "projects") return real; armed = false;
    const wrap = (q) => new Proxy({}, { get: (_, n) => n === "then" ? (ok, bad) => (async () => { s.slow = { before: async () => { reached(); await gate; } }; o = other(); await Promise.race([at, o]); return q; })().then(ok, bad) : (...a) => wrap(q[n](...a)) });
    return wrap(real);
  } });
  const r = await open(ANA, id); globalThis.__db = db; release(); return [r.status, (await o).status];
}
test("published again from another tab: neither an edit nor archiving closes it", async () => {
  await on(); assert.deepEqual(await meanwhile(CLOSED, () => change(ANA, CLOSED, { action: "edit", categoryId: "electricidad", description: "Texto nuevo" })), [200, 200]); assert.deepEqual(await inSource(CLOSED), { status: "open", a: false }); assert.equal((await many(`select description d from projects where id='${CLOSED}'`))[0].d, "Texto nuevo"); wait(); await minute(); await same(); assert.deepEqual(here(CLOSED), { status: "open", a: false });
  await start(); await on(); assert.deepEqual(await meanwhile(CLOSED, () => archive(ANA, CLOSED)), [200, 409]); assert.deepEqual(await inSource(CLOSED), { status: "open", a: false }); await same(); assert.deepEqual(here(CLOSED), { status: "open", a: false });
});

test("a refusal without a code of its own does not wait for ever: the usual answer, and nothing left in the queue", async () => {
  await on(); await sql("create or replace function no() returns trigger language plpgsql as $$begin raise exception 'no';end$$;create trigger no before update on projects for each row execute function no()"); assert.equal((await close(ANA)).status, 500); assert.deepEqual(pending(), []); assert.deepEqual(here(), { status: "open", a: false }); assert.deepEqual(tells(), []);
  // Accepted here with Supabase down, and refused when it arrives.
  await start(); await on(); s.down = true; assert.equal((await close(ANA)).status, 200); s.down = false; await sql("create or replace function no() returns trigger language plpgsql as $$begin raise exception 'no';end$$;create trigger no before update on projects for each row execute function no()"); wait(); await minute(); assert.deepEqual(pending(), []); assert.deepEqual(here(), { status: "open", a: false });
});

test("what waits longer than a day still says what it was", async () => {
  await on(); s.down = true; await close(ANA); const day = Date.now() + 25 * 3_600_000; await drain(day); globalThis.__d1.sql.exec("update pending_writes set lease=0,next_at=0"); await drain(day); s.down = false; assert.equal(globalThis.__d1.sql.prepare("select count(*) n from first_actions where owner=?").get(OPEN).n, 1); globalThis.__d1.sql.exec("update pending_writes set lease=0,next_at=0"); await drain(Date.now() + 1); assert.equal((await inSource()).status, "cancelled");
});

test("D1 or Supabase slow: archiving waits a few seconds at most, and goes on when D1 does not say", { timeout: 40_000 }, async () => {
  const { prepare } = globalThis.__d1, never = { bind: () => never, all: () => new Promise(() => {}), run: () => new Promise(() => {}), first: () => new Promise(() => {}) };
  await on({ write: false }); const d = globalThis.__d1, real = d.prepare; assert.ok(prepare); d.prepare = (q) => (/^select 1 x from pending_writes/.test(q) ? never : real.call(d, q)); let t = performance.now(); assert.equal((await archive(ANA, CLOSED)).status, 200); assert.ok(performance.now() - t < 4_000); d.prepare = real; assert.equal((await inSource(CLOSED)).a, true);
  await start(); await on(); let calls = 0; const db = { ...globalThis.__d1, prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ x: 1 }] }) }) }), batch: () => { calls++; return new Promise(() => {}); } }; t = performance.now(); assert.equal(await app.first.settle(db, () => async () => null, "solicitudes", OPEN, 300), false); assert.ok(performance.now() - t < 1_000); assert.equal(calls, 1);
  await assert.rejects(app.first.settle({ prepare: () => never }, () => async () => null, "solicitudes", OPEN, 300), /settle timeout/);
});
