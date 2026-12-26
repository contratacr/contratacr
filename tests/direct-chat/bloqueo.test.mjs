// Run: node --test tests/direct-chat/bloqueo.test.mjs
// Who may take a block away: the real routes on an in-memory Postgres (_chat.mjs). Nothing leaves this machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { ANA, BETO, C1, call, count, many, send } from "./_chat.mjs";

const pide = (quien, action) => call(quien, "chat", "PATCH", { body: { conversationId: C1, action, ...(action === "unblock" ? {} : { reason: "abuso" }) } });
const ficha = (quien, otra, si) => call(quien, "block", si ? "POST" : "DELETE", si ? { body: { profileId: otra } } : { query: `?profileId=${otra}` });
const estado = async () => { const [c] = await many("select status s,blocked_by b from direct_conversations where id=$1", [C1]); return [c.s, c.b]; };
const bloqueos = () => count("select count(*) n from user_blocks");
const escribe = async (quien) => (await send(quien, { conversationId: C1, message: "hola" })).status;

test("the person who was blocked cannot open the conversation again, not even by blocking too", async () => {
  assert.equal((await pide(ANA, "block_and_report")).status, 200); assert.deepEqual(await estado(), ["blocked", ANA]);
  assert.equal((await pide(BETO, "unblock")).status, 403);
  // Theirs is saved, and the conversation is still in the hands of the first one.
  assert.equal((await pide(BETO, "block_and_report")).status, 200); assert.deepEqual(await estado(), ["blocked", ANA]);
  assert.equal((await pide(BETO, "unblock")).status, 403); await ficha(BETO, ANA, true); await ficha(BETO, ANA, false); assert.deepEqual(await estado(), ["blocked", ANA]);
  assert.deepEqual([await escribe(ANA), await escribe(BETO)], [403, 403]);
});

test("when both blocked, the conversation opens only when neither of them does any more, from either place", async () => {
  for (const [uno, otro] of [[(q) => pide(q, "unblock"), (q) => pide(q, "unblock")], [() => ficha(ANA, BETO, false), () => ficha(BETO, ANA, false)]]) {
    await pide(ANA, "block_and_report"); await pide(BETO, "block_and_report"); assert.equal(await bloqueos(), 2);
    assert.equal((await uno(ANA)).status, 200); assert.deepEqual(await estado(), ["blocked", BETO]); assert.equal(await escribe(ANA), 403); assert.equal((await pide(ANA, "unblock")).status, 403);
    assert.equal((await otro(BETO)).status, 200); assert.deepEqual(await estado(), ["open", null]); assert.equal(await bloqueos(), 0); assert.equal(await escribe(ANA), 200);
  }
});

test("taking a block away is always told to the object of the conversation and hidden from the copy first", () => {
  const usan = execFileSync("git", ["grep", "-n", "quitarBloqueo(", "--", "src/app"], { encoding: "utf8" }).trim().split("\n");
  assert.equal(usan.length, 2); for (const linea of usan) assert.match(linea, /cambiandoHilo(sDe)?\(.*writeArea\("chat", \(\) => quitarBloqueo\(/);
});
