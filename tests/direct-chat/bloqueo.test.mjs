// Run: node --test tests/direct-chat/bloqueo.test.mjs
// Who may take a block away: the real routes on an in-memory Postgres (_chat.mjs). Nothing leaves this machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { ANA, BETO, C1, C2, CARLA, bundle, call, client, count, many, pg, read, send, uid } from "./_chat.mjs";

const { quitarBloqueo } = await bundle("export * from './src/lib/direct-chat/bloqueo';"), admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
/** With the function of the database (908), and without it: step by step. */
const dosFormas = (que, prueba) => { for (const con of [true, false]) test(`${que} (${con ? "908" : "without 908"})`, async () => { if (con) await admin(read("supabase/migrations/908_unblock_in_one_step.sql")); await prueba(con); }); };

const pide = (quien, action) => call(quien, "chat", "PATCH", { body: { conversationId: C1, action, ...(action === "unblock" ? {} : { reason: "abuso" }) } });
const ficha = (quien, otra, si) => call(quien, "block", si ? "POST" : "DELETE", si ? { body: { profileId: otra } } : { query: `?profileId=${otra}` });
const estado = async () => { const [c] = await many("select status s,blocked_by b from direct_conversations where id=$1", [C1]); return [c.s, c.b]; };
const bloqueos = () => count("select count(*) n from user_blocks");
const escribe = async (quien) => (await send(quien, { conversationId: C1, message: "hola" })).status;

dosFormas("the person who was blocked cannot open the conversation again, not even by blocking too", async () => {
  assert.equal((await pide(ANA, "block_and_report")).status, 200); assert.deepEqual(await estado(), ["blocked", ANA]);
  assert.equal((await pide(BETO, "unblock")).status, 403);
  // Theirs is saved, and the conversation is still in the hands of the first one.
  assert.equal((await pide(BETO, "block_and_report")).status, 200); assert.deepEqual(await estado(), ["blocked", ANA]);
  assert.equal((await pide(BETO, "unblock")).status, 403); await ficha(BETO, ANA, true); await ficha(BETO, ANA, false); assert.deepEqual(await estado(), ["blocked", ANA]);
  assert.deepEqual([await escribe(ANA), await escribe(BETO)], [403, 403]);
});

dosFormas("when both blocked, the conversation opens only when neither of them does any more, from either place", async () => {
  for (const [uno, otro] of [[(q) => pide(q, "unblock"), (q) => pide(q, "unblock")], [() => ficha(ANA, BETO, false), () => ficha(BETO, ANA, false)]]) {
    await pide(ANA, "block_and_report"); await pide(BETO, "block_and_report"); assert.equal(await bloqueos(), 2);
    assert.equal((await uno(ANA)).status, 200); assert.deepEqual(await estado(), ["blocked", BETO]); assert.equal(await escribe(ANA), 403); assert.equal((await pide(ANA, "unblock")).status, 403);
    assert.equal((await otro(BETO)).status, 200); assert.deepEqual(await estado(), ["open", null]); assert.equal(await bloqueos(), 0); assert.equal(await escribe(ANA), 200);
  }
});

dosFormas("a row that an old unblock left does not close the conversation, and a real block after it does", async () => {
  await many("insert into user_blocks(blocker_id,blocked_id,created_at) values($1,$2,now()-interval '9 days')", [ANA, BETO]);
  for (const [bloquea, quita] of [[() => pide(BETO, "block_and_report"), () => pide(BETO, "unblock")], [() => ficha(BETO, ANA, true), () => ficha(BETO, ANA, false)]]) {
    await bloquea(); assert.equal((await quita()).status, 200); assert.deepEqual(await estado(), ["open", null]); assert.equal(await escribe(ANA), 200); assert.equal(await bloqueos(), 1, "nothing of the other person is erased");
    // The same person blocks again, over the old row: now it counts, also if the first one repeats theirs.
    for (const otra of [() => pide(ANA, "block_and_report"), () => ficha(ANA, BETO, true)]) {
      await many("update user_blocks set created_at=now()-interval '9 days'"); await bloquea(); await many("update user_blocks set created_at=now()-interval '1 day' where blocker_id=$1", [BETO]); await otra(); await bloquea(); await quita(); assert.deepEqual(await estado(), ["blocked", ANA]); assert.equal((await pide(ANA, "unblock")).status, 200); assert.deepEqual(await estado(), ["open", null]);
      await many("insert into user_blocks(blocker_id,blocked_id,created_at) values($1,$2,now()-interval '9 days')", [ANA, BETO]);
    }
  }
});

dosFormas("only the conversations of the two, and only the one that is asked for", async () => {
  await many("insert into direct_conversations(id,client_id,professional_id,professional_profile_id,status,blocked_by) values($1,$2,$3,$4,'blocked',$4)", [uid(150), BETO, uid(77), ANA]).catch(async () => { await admin(`insert into professionals values('${uid(77)}','${ANA}','ana','Ana',false,null)`); await many("insert into direct_conversations(id,client_id,professional_id,professional_profile_id,status,blocked_by) values($1,$2,$3,$4,'blocked',$4)", [uid(150), BETO, uid(77), ANA]); });
  await many("update direct_conversations set status='blocked',blocked_by=$1 where id in($2,$3)", [ANA, C1, C2]); const como = async () => (await many("select id,status s from direct_conversations where id in($1,$2,$3) order by id", [C1, C2, uid(150)])).map((c) => c.s);
  assert.equal(await quitarBloqueo(client("admin"), ANA, BETO, C1), null); assert.deepEqual(await como(), ["open", "blocked", "blocked"]);
  assert.equal(await quitarBloqueo(client("admin"), BETO, ANA), null); assert.equal(await quitarBloqueo(client("admin"), ANA, CARLA, uid(150)), null); assert.deepEqual(await como(), ["open", "blocked", "blocked"], "not the block of somebody else");
  assert.equal(await quitarBloqueo(client("admin"), ANA, BETO), null); assert.deepEqual(await como(), ["open", "blocked", "open"]);
});

test("the other one blocks while a block is taken away: it stays blocked, wherever it falls", async () => {
  // Without 908 each step can be crossed; with it the conversation is taken from the beginning to the end.
  for (const bloquea of [() => pide(BETO, "block_and_report"), () => ficha(BETO, ANA, true)]) for (let paso = 1; ; paso++) {
    await many("delete from user_blocks"); await many("update direct_conversations set status='open',blocked_by=null where id=$1", [C1]); await pide(ANA, "block_and_report");
    let n = 0, hecho = false; const r = client("admin"), db = { rpc: r.rpc, from: (t) => { const q = r.from(t), sigue = q.then; q.then = (ok, no) => (async () => { if (++n === paso) { hecho = true; await bloquea(); } return new Promise((a, b) => sigue(a, b)); })().then(ok, no); return q; } };
    assert.equal(await quitarBloqueo(db, ANA, BETO, C1), null); if (!hecho) { assert.ok(paso > 5); break; }
    assert.deepEqual(await estado(), ["blocked", BETO], `step ${paso}`); assert.equal(await escribe(ANA), 403);
  }
});

test("908: only the server calls it, its way back leaves the site working, and another error is not taken for its absence", async () => {
  const m = read("supabase/migrations/908_unblock_in_one_step.sql"), undo = read("docs/infra/rollback/908_unblock_in_one_step.sql"); await admin("alter default privileges in schema public grant execute on functions to anon,authenticated"); await admin(m);
  for (const rol of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${rol}`); await assert.rejects(() => pg.query("select remove_user_block($1,$2)", [ANA, BETO]), /permission denied/); } await pg.exec("reset role;set role service_role");
  assert.match(m, /for update;[\s\S]*delete from[\s\S]*select created_at[\s\S]*update public\.direct_conversations/); await pide(ANA, "block_and_report"); const r = client("admin"); assert.equal((await quitarBloqueo({ from: r.from, rpc: async () => ({ data: null, error: { code: "57014", message: "timeout" } }) }, ANA, BETO)).code, "57014"); assert.deepEqual(await estado(), ["blocked", ANA]);
  await admin(undo); assert.equal((await pide(ANA, "unblock")).status, 200); assert.deepEqual(await estado(), ["open", null]);
});

test("taking a block away is always told to the object of the conversation and hidden from the copy first", () => {
  const usan = execFileSync("git", ["grep", "-n", "quitarBloqueo(", "--", "src/app"], { encoding: "utf8" }).trim().split("\n");
  assert.equal(usan.length, 2); for (const linea of usan) assert.match(linea, /cambiandoHilo(sDe)?\(.*writeArea\("chat", \(\) => quitarBloqueo\(/);
});
