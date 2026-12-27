// Run: node --test tests/direct-chat/visto-sin-saber.test.mjs
// If it is not known whether the two confirm readings, nobody is shown a "seen" and nothing is marked as one; the next reading that knows puts it right.
// The real chat routes over the real tables of _chat.mjs, in every way of answering without the object (that one is in mensajes-hilo-do and abrir-d1).
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, STUBS, asked, bundle, call, many, minute, on as copyOn, read, send } from "./_chat.mjs";

STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push(JSON.parse(JSON.stringify([k,...a])));};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje');";
const { quienesConfirman } = await bundle("export { quienesConfirman } from './src/lib/direct-chat/objeto-reglas';");

/** The answer about receipts, changed by `como`; every other question goes on as always. */
async function sinSaber(como, hace) {
  const db = globalThis.__db;
  globalThis.__db = { ...db, from: (t) => {
    const q = db.from(t); if (t !== "profiles") return q;
    const s = q.select; q.select = (c, ...x) => (/confirmaciones/.test(c) ? { in: async (_, ids) => como(ids) } : s(c, ...x)); return q;
  } };
  try { return await hace(); } finally { globalThis.__db = db; }
}
const fila = (id, v = true) => ({ id, confirmaciones_de_lectura: v });
const FALLAS = {
  "the database does not answer": () => ({ data: null, error: { message: "down" } }),
  "an error with rows": (ids) => ({ data: ids.map((id) => fila(id)), error: { message: "cut" } }),
  "nobody": () => ({ data: [], error: null }),
  "without me": (ids) => ({ data: [fila(ids[1])], error: null }),
  "without the other one": (ids) => ({ data: [fila(ids[0])], error: null }),
  "without the value": (ids) => ({ data: ids.map((id) => ({ id })), error: null }),
};
const MODOS = {
  "as always": async () => {},
  "only what is needed": async () => { process.env.CHAT_LEAN_REREAD = "1"; globalThis.__d1.sql.prepare("update chat_reread_state set v='all' where k='scope'").run(); },
  "from the copy": async () => { await copyOn(); await minute(); },
};
beforeEach(() => {
  delete process.env.CHAT_LEAN_REREAD; globalThis.__signals = [];
  globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql"));
});
const abre = (quien) => call(quien, "chat", "GET", { query: `?id=${C1}&fila=0` });
const deOtro = async (quien) => (await many("select count(*)::int n from direct_messages where conversation_id=$1 and sender_id<>$2 and read_at is null", [C1, quien]))[0].n;

for (const [modo, encender] of Object.entries(MODOS)) test(`${modo}: not known is never a "seen", for the client and for the professional`, async () => {
  await encender();
  for (const [quien, otro] of [[ANA, BETO], [BETO, ANA]]) for (const [que, falla] of Object.entries(FALLAS)) {
    // The other one has read mine, and has just written.
    await send(quien, { conversationId: C1, message: "mío" }); await abre(otro); await send(otro, { conversationId: C1, message: "nuevo" });
    if (modo === "from the copy") await minute();
    globalThis.__signals = [];
    const pendientes = await deOtro(quien), r = await sinSaber(falla, () => abre(quien)), donde = `${que}: ${quien.slice(-1)}`;
    assert.ok(pendientes > 0); assert.equal(r.status, 200, donde); assert.equal(r.vistos, false, donde);
    assert.equal(r.messages.at(-1).body, "nuevo"); assert.ok(r.messages.filter((m) => m.sender_id === quien).every((m) => m.read_at === null), donde);
    assert.equal(await deOtro(quien), pendientes, `${donde}: nothing is marked as seen`);
    assert.ok(!globalThis.__signals.some(([, , s]) => s?.que === "visto"), donde);
    // Delivered and counted, as always.
    assert.equal((await many("select count(*)::int n from direct_messages where conversation_id=$1 and sender_id<>$2 and delivered_at is null", [C1, quien]))[0].n, 0);
    // The next reading knows: shown, marked and told.
    const bien = await abre(quien); assert.equal(bien.vistos, true, donde); assert.ok(bien.messages.filter((m) => m.sender_id === quien).every((m) => m.read_at)); assert.equal(await deOtro(quien), 0, donde);
    assert.ok(globalThis.__signals.some(([, a, s]) => a === otro && s?.que === "visto"), donde);
  }
});

test("from the copy, with nothing to mark: not known is not answered from it as if it were", async () => {
  await abre(ANA); await abre(BETO); await copyOn(); await minute();
  for (const falla of Object.values(FALLAS)) for (const quien of [ANA, BETO]) { const r = await sinSaber(falla, () => call(quien, "chat", "GET", { query: `?id=${C1}&copia=1` })); assert.equal(r.vistos, false); assert.ok(r.messages.filter((m) => m.sender_id === quien).every((m) => m.read_at === null)); }
});

test("the list and the count say nothing of who read; sending again with the same key neither", async () => {
  const sendKey = "00000000-0000-4000-8000-00000000abcd";
  await send(ANA, { conversationId: C1, message: "una vez", sendKey }); await abre(BETO);
  const otra = await send(ANA, { conversationId: C1, message: "una vez", sendKey });
  assert.equal(otra.message.body, "una vez"); assert.equal(otra.message.read_at ?? null, null);
  for (const query of ["", "?conteo=1"]) for (const quien of [ANA, BETO]) assert.ok(!JSON.stringify(await call(quien, "chat", "GET", { query })).includes("read_at"));
});

test("who confirms: the two, in order, or nobody", () => {
  assert.deepEqual(quienesConfirman([fila(BETO, false), fila(ANA)], [ANA, BETO]), [true, false]);
  for (const filas of [null, undefined, [], [fila(ANA)], [fila(ANA), { id: BETO }], [fila(ANA), fila(BETO, null)]]) assert.equal(quienesConfirman(filas, [ANA, BETO]), null);
  // In the inbox: nothing until the answer of this conversation says so.
  const pantalla = read("src/components/dashboard/direct-chat-inbox.tsx");
  assert.match(pantalla, /vistosVisibles = useRef\(false\)/); assert.match(pantalla, /vistosVisibles\.current = json\.vistos === true/); assert.match(pantalla, /displayedThreadRef\.current = id;\s*vistosVisibles\.current = false;/);
  assert.ok(asked);
});
